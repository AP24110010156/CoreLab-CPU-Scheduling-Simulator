package edu.os.scheduler;

import java.util.*;

/**
 * Single-CPU, CPU-only simulation. Zero dispatch overhead, integer time units.
 * All tie-breaking is deterministic; input process objects are never modified.
 */
public final class Scheduler {
    private Scheduler() { }

    public record Segment(String pid, int start, int end) { }
    public record ProcessResult(String id, int arrival, int burst, int firstStart,
                                int completion, int turnaround, int waiting, int response,
                                double dispatchRatio) { }
    public record Metrics(double avgWaiting, double avgTurnaround, double avgResponse,
                          double throughput, double utilization, int switches, int makespan,
                          int maxWaiting) { }
    public record Result(String name, List<Segment> timeline,
                         List<ProcessResult> processes, Metrics metrics) { }

    private static final List<String> ALGORITHMS = List.of("SJF", "SRTF", "HRRN", "AASJF");

    public static Map<String, Result> runAll(List<ProcessSpec> processes, double alpha, int waitGuard) {
        validate(processes, alpha, waitGuard);
        Map<String, Result> results = new LinkedHashMap<>();
        for (String algorithm : ALGORITHMS) {
            results.put(algorithm, run(processes, algorithm, alpha, waitGuard));
        }
        return results;
    }

    public static Result run(List<ProcessSpec> processes, String algorithm, double alpha, int waitGuard) {
        validate(processes, alpha, waitGuard);
        if (!ALGORITHMS.contains(algorithm)) {
            throw new IllegalArgumentException("Unknown algorithm: " + algorithm);
        }
        return algorithm.equals("SRTF")
                ? srtf(processes)
                : nonpreemptive(processes, algorithm, alpha, waitGuard);
    }

    private static void validate(List<ProcessSpec> p, double alpha, int waitGuard) {
        if (p == null || p.isEmpty() || p.size() > 100) {
            throw new IllegalArgumentException("Enter between 1 and 100 processes.");
        }
        if (!Double.isFinite(alpha) || alpha < 0 || alpha > 10) {
            throw new IllegalArgumentException("Aging factor must be between 0 and 10.");
        }
        if (waitGuard < 1 || waitGuard > 100000) {
            throw new IllegalArgumentException("Wait guard must be between 1 and 100000.");
        }
        Set<String> names = new HashSet<>();
        long totalBurst = 0;
        for (ProcessSpec each : p) {
            if (each == null || !names.add(each.id().toLowerCase(Locale.ROOT))) {
                throw new IllegalArgumentException("Process IDs must be unique (case-insensitive).");
            }
            totalBurst += each.burst();
        }
        if (totalBurst + p.stream().mapToInt(ProcessSpec::arrival).max().orElse(0) > 2000000) {
            throw new IllegalArgumentException("Workload is too large; reduce arrival/burst times.");
        }
    }

    private static Result nonpreemptive(List<ProcessSpec> input, String algorithm,
                                        double alpha, int waitGuard) {
        Map<String, Integer> starts = new HashMap<>();
        Map<String, Integer> finishes = new HashMap<>();
        List<Segment> segments = new ArrayList<>();
        Set<String> done = new HashSet<>();
        int time = 0;
        while (done.size() < input.size()) {
            List<ProcessSpec> ready = new ArrayList<>();
            for (ProcessSpec p : input) {
                if (p.arrival() <= time && !done.contains(p.id())) ready.add(p);
            }
            if (ready.isEmpty()) {
                int next = input.stream().filter(p -> !done.contains(p.id()))
                        .mapToInt(ProcessSpec::arrival).min().orElseThrow();
                append(segments, "IDLE", time, next);
                time = next;
                continue;
            }
            final int now = time;
            ProcessSpec chosen;
            if (algorithm.equals("SJF")) {
                chosen = ready.stream().min(Comparator.comparingInt(ProcessSpec::burst)
                        .thenComparingInt(ProcessSpec::arrival).thenComparing(ProcessSpec::id)).orElseThrow();
            } else if (algorithm.equals("HRRN")) {
                chosen = ready.stream().min(Comparator
                        .<ProcessSpec>comparingDouble(p -> -ratio(p, now))
                        .thenComparingInt(ProcessSpec::arrival).thenComparing(ProcessSpec::id)).orElseThrow();
            } else {
                // AASJF wait safeguard: when any job waits >= guard, serve the
                // oldest such job. Otherwise use the aging-aware short-job score.
                List<ProcessSpec> overdue = ready.stream()
                        .filter(p -> now - p.arrival() >= waitGuard).toList();
                if (!overdue.isEmpty()) {
                    chosen = overdue.stream().min(Comparator.comparingInt(ProcessSpec::arrival)
                            .thenComparing(ProcessSpec::id)).orElseThrow();
                } else {
                    chosen = ready.stream().min(Comparator
                            .<ProcessSpec>comparingDouble(p -> -((1 + alpha * (now - p.arrival())) / p.burst()))
                            .thenComparingInt(ProcessSpec::burst)
                            .thenComparingInt(ProcessSpec::arrival)
                            .thenComparing(ProcessSpec::id)).orElseThrow();
                }
            }
            starts.put(chosen.id(), time);
            int end = time + chosen.burst();
            append(segments, chosen.id(), time, end);
            finishes.put(chosen.id(), end);
            done.add(chosen.id());
            time = end;
        }
        return collect(algorithm, input, segments, starts, finishes);
    }

    private static Result srtf(List<ProcessSpec> input) {
        Map<String, Integer> remaining = new HashMap<>();
        Map<String, Integer> starts = new HashMap<>();
        Map<String, Integer> finishes = new HashMap<>();
        for (ProcessSpec p : input) remaining.put(p.id(), p.burst());
        List<Segment> segments = new ArrayList<>();
        int time = 0;
        String running = null;
        while (finishes.size() < input.size()) {
            final int now = time;
            final String current = running;
            ProcessSpec choice = input.stream()
                    .filter(p -> p.arrival() <= now && remaining.get(p.id()) > 0)
                    .min(Comparator.comparingInt((ProcessSpec p) -> remaining.get(p.id()))
                            // On equal remaining time, keep running instead of preempting.
                            .thenComparingInt(p -> p.id().equals(current) ? 0 : 1)
                            .thenComparingInt(ProcessSpec::arrival).thenComparing(ProcessSpec::id))
                    .orElse(null);
            if (choice == null) {
                int next = input.stream().filter(p -> remaining.get(p.id()) > 0)
                        .mapToInt(ProcessSpec::arrival).min().orElseThrow();
                append(segments, "IDLE", time, next);
                time = next;
                running = null;
                continue;
            }
            starts.putIfAbsent(choice.id(), time);
            append(segments, choice.id(), time, time + 1);
            int left = remaining.get(choice.id()) - 1;
            remaining.put(choice.id(), left);
            time++;
            if (left == 0) finishes.put(choice.id(), time);
            running = choice.id();
        }
        return collect("SRTF", input, segments, starts, finishes);
    }

    private static double ratio(ProcessSpec p, int time) {
        return 1.0 + (double) (time - p.arrival()) / p.burst();
    }

    private static void append(List<Segment> segments, String pid, int start, int end) {
        if (end <= start) return;
        if (!segments.isEmpty()) {
            Segment last = segments.get(segments.size() - 1);
            if (last.pid().equals(pid) && last.end() == start) {
                segments.set(segments.size() - 1, new Segment(pid, last.start(), end));
                return;
            }
        }
        segments.add(new Segment(pid, start, end));
    }

    private static Result collect(String name, List<ProcessSpec> input,
                                  List<Segment> timeline, Map<String, Integer> starts,
                                  Map<String, Integer> finishes) {
        List<ProcessResult> details = new ArrayList<>();
        int busy = 0, maxWait = 0;
        double waitingSum = 0, turnaroundSum = 0, responseSum = 0;
        for (ProcessSpec p : input) {
            int completion = finishes.get(p.id());
            int first = starts.get(p.id());
            int turnaround = completion - p.arrival();
            int waiting = turnaround - p.burst();
            int response = first - p.arrival();
            details.add(new ProcessResult(p.id(), p.arrival(), p.burst(), first,
                    completion, turnaround, waiting, response,
                    1.0 + (double) response / p.burst()));
            waitingSum += waiting;
            turnaroundSum += turnaround;
            responseSum += response;
            busy += p.burst();
            maxWait = Math.max(maxWait, waiting);
        }
        int makespan = timeline.get(timeline.size() - 1).end();
        int switches = 0;
        for (int i = 1; i < timeline.size(); i++) {
            Segment prev = timeline.get(i - 1), next = timeline.get(i);
            if (!prev.pid().equals("IDLE") && !next.pid().equals("IDLE")
                    && !prev.pid().equals(next.pid())) switches++;
        }
        int n = input.size();
        Metrics metrics = new Metrics(waitingSum / n, turnaroundSum / n,
                responseSum / n, (double) n / makespan,
                100.0 * busy / makespan, switches, makespan, maxWait);
        return new Result(name, List.copyOf(timeline), List.copyOf(details), metrics);
    }
}
