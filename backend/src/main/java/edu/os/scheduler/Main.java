package edu.os.scheduler;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.awt.Desktop;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** Local-only web UI, backed by actual Java scheduling calculations. */
public final class Main {
    private static final int PORT = 8765;
    private static final int MAX_UPLOAD = 8_000_000;

    public static void main(String[] args) throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
        server.createContext("/api/simulate", Main::simulate);
        server.createContext("/api/import", Main::importExcel);
        server.createContext("/api/health", x -> reply(x, 200, "application/json", "{\"status\":\"ok\"}"));
        server.createContext("/", Main::staticFile);
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        server.start();
        String url = "http://127.0.0.1:" + PORT;
        System.out.println("\n  SMART CPU SCHEDULING SIMULATOR");
        System.out.println("  Local dashboard ready: " + url);
        System.out.println("  Press Ctrl+C to stop.\n");
        if (Arrays.stream(args).noneMatch("--no-browser"::equals)) {
            try {
                if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE))
                    Desktop.getDesktop().browse(URI.create(url));
            } catch (Exception ignored) {
                System.out.println("Open the address above in your browser.");
            }
        }
    }

    private static void simulate(HttpExchange exchange) throws IOException {
        if (!post(exchange)) return;
        try {
            byte[] content = readLimited(exchange, 40000);
            String raw = new String(content, StandardCharsets.UTF_8);
            String[] lines = raw.split("\\R");
            List<ProcessSpec> input = new ArrayList<>();
            for (String line : lines) {
                if (line.isBlank()) continue;
                String[] fields = line.split("\\t", -1);
                if (fields.length != 3) throw new IllegalArgumentException("Each row needs Process ID, Arrival Time, Burst Time.");
                input.add(new ProcessSpec(fields[0], Integer.parseInt(fields[1]), Integer.parseInt(fields[2])));
            }
            Map<String, String> query = parameters(exchange.getRequestURI().getRawQuery());
            double alpha = Double.parseDouble(query.getOrDefault("alpha", "0.2"));
            int guard = Integer.parseInt(query.getOrDefault("guard", "12"));
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("settings", Map.of("alpha", alpha, "guard", guard, "cpu", 1));
            Map<String, Object> results = new LinkedHashMap<>();
            for (var entry : Scheduler.runAll(input, alpha, guard).entrySet()) {
                Scheduler.Result r = entry.getValue();
                List<Object> segments = new ArrayList<>();
                for (var s : r.timeline()) segments.add(Map.of("pid", s.pid(), "start", s.start(), "end", s.end()));
                List<Object> details = new ArrayList<>();
                for (var p : r.processes()) {
                    details.add(Map.of("id", p.id(), "arrival", p.arrival(), "burst", p.burst(),
                            "firstStart", p.firstStart(), "completion", p.completion(),
                            "turnaround", p.turnaround(), "waiting", p.waiting(),
                            "response", p.response(), "dispatchRatio", p.dispatchRatio()));
                }
                var m = r.metrics();
                Map<String, Object> metrics = new LinkedHashMap<>();
                metrics.put("avgWaiting", m.avgWaiting());
                metrics.put("avgTurnaround", m.avgTurnaround());
                metrics.put("avgResponse", m.avgResponse());
                metrics.put("throughput", m.throughput());
                metrics.put("utilization", m.utilization());
                metrics.put("switches", m.switches());
                metrics.put("makespan", m.makespan());
                metrics.put("maxWaiting", m.maxWaiting());
                results.put(entry.getKey(), Map.of("timeline", segments, "processes", details, "metrics", metrics));
            }
            data.put("results", results);
            reply(exchange, 200, "application/json", Json.encode(data));
        } catch (Exception e) { error(exchange, e); }
    }

    private static void importExcel(HttpExchange exchange) throws IOException {
        if (!post(exchange)) return;
        try {
            List<ProcessSpec> processes = ExcelReader.importXlsx(readLimited(exchange, MAX_UPLOAD));
            List<Object> list = new ArrayList<>();
            for (ProcessSpec p : processes) list.add(Map.of("id", p.id(), "arrival", p.arrival(), "burst", p.burst()));
            reply(exchange, 200, "application/json", Json.encode(Map.of("processes", list)));
        } catch (Exception e) { error(exchange, e); }
    }

    private static boolean post(HttpExchange x) throws IOException {
        if (x.getRequestMethod().equals("POST")) return true;
        reply(x, 405, "application/json", "{\"error\":\"POST required\"}");
        return false;
    }

    private static byte[] readLimited(HttpExchange x, int max) throws IOException {
        try (var in = x.getRequestBody(); var out = new java.io.ByteArrayOutputStream()) {
            byte[] block = new byte[8192];
            int n;
            while ((n = in.read(block)) != -1) {
                if (out.size() + n > max) throw new IllegalArgumentException("Input file or request is too large.");
                out.write(block, 0, n);
            }
            return out.toByteArray();
        }
    }

    private static Map<String, String> parameters(String raw) {
        Map<String, String> result = new HashMap<>();
        if (raw == null) return result;
        for (String p : raw.split("&")) {
            String[] pair = p.split("=", 2);
            result.put(URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
                    URLDecoder.decode(pair.length == 2 ? pair[1] : "", StandardCharsets.UTF_8));
        }
        return result;
    }

    private static void staticFile(HttpExchange x) throws IOException {
        if (!x.getRequestMethod().equals("GET")) { reply(x, 405, "text/plain", "GET required"); return; }
        String path = x.getRequestURI().getPath();
        if (path.equals("/")) path = "/index.html";
        if (!List.of("/index.html", "/app.css", "/print.css", "/app.js", "/favicon.svg").contains(path)) {
            reply(x, 404, "text/plain", "Not found"); return;
        }
        Path file = switch (path) {
            case "/index.html" -> Path.of("frontend", "index.html");
            case "/app.css" -> Path.of("frontend", "styles", "app.css");
            case "/print.css" -> Path.of("frontend", "styles", "print.css");
            case "/app.js" -> Path.of("frontend", "scripts", "app.js");
            case "/favicon.svg" -> Path.of("frontend", "assets", "favicon.svg");
            default -> throw new IllegalStateException("Unexpected static route: " + path);
        };
        if (!Files.isRegularFile(file)) {
            reply(x, 404, "text/plain", "Missing interface file: " + file); return;
        }
        String mime = path.endsWith(".svg") ? "image/svg+xml"
                : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/html";
        byte[] bytes = Files.readAllBytes(file);
        x.getResponseHeaders().set("Content-Type", mime + "; charset=utf-8");
        x.getResponseHeaders().set("Cache-Control", "no-store");
        x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        x.sendResponseHeaders(200, bytes.length);
        try (var out = x.getResponseBody()) { out.write(bytes); }
    }

    private static void error(HttpExchange x, Exception e) throws IOException {
        String message = e instanceof NumberFormatException ? "Arrival, burst, and settings must be valid numbers." : e.getMessage();
        reply(x, 400, "application/json", Json.encode(Map.of("error", message == null ? "Invalid input" : message)));
    }

    private static void reply(HttpExchange x, int status, String mime, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().set("Content-Type", mime + "; charset=utf-8");
        x.getResponseHeaders().set("Cache-Control", "no-store");
        x.sendResponseHeaders(status, bytes.length);
        try (var out = x.getResponseBody()) { out.write(bytes); }
    }
}
