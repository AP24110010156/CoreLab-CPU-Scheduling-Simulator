package edu.os.scheduler;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.*;

/** Reads simple .xlsx process sheets using the ZIP/XML APIs in the JDK. */
public final class ExcelReader {
    private ExcelReader() { }

    public static List<ProcessSpec> importXlsx(byte[] bytes) throws Exception {
        if (bytes.length > 8_000_000) throw new IllegalArgumentException("Excel file exceeds 8 MB.");
        Map<String, byte[]> entries = new HashMap<>();
        long uncompressed = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (entry.isDirectory()) continue;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = zip.read(buffer)) != -1) {
                    uncompressed += count;
                    if (uncompressed > 30_000_000) throw new IllegalArgumentException("Excel content too large.");
                    out.write(buffer, 0, count);
                }
                entries.put(entry.getName(), out.toByteArray());
            }
        }
        if (entries.isEmpty()) throw new IllegalArgumentException("Invalid .xlsx file.");
        List<String> strings = new ArrayList<>();
        if (entries.containsKey("xl/sharedStrings.xml")) {
            Document shared = xml(entries.get("xl/sharedStrings.xml"));
            NodeList si = shared.getElementsByTagNameNS("*", "si");
            for (int i = 0; i < si.getLength(); i++) {
                strings.add(si.item(i).getTextContent());
            }
        }
        // Most generated spreadsheets store their first worksheet at sheet1.xml.
        String sheet = entries.keySet().stream()
                .filter(k -> k.matches("xl/worksheets/sheet[0-9]+\\.xml"))
                .sorted(Comparator.comparingInt(ExcelReader::sheetNumber))
                .findFirst().orElseThrow(() -> new IllegalArgumentException("No worksheet found in .xlsx."));
        Document doc = xml(entries.get(sheet));
        NodeList rows = doc.getElementsByTagNameNS("*", "row");
        List<Map<Integer, String>> values = new ArrayList<>();
        for (int i = 0; i < rows.getLength() && values.size() < 103; i++) {
            Element row = (Element) rows.item(i);
            NodeList cells = row.getElementsByTagNameNS("*", "c");
            Map<Integer, String> one = new HashMap<>();
            for (int j = 0; j < cells.getLength(); j++) {
                Element cell = (Element) cells.item(j);
                int col = columnIndex(cell.getAttribute("r"));
                String type = cell.getAttribute("t");
                NodeList v = cell.getElementsByTagNameNS("*", "v");
                String raw;
                if ("inlineStr".equals(type)) raw = cell.getTextContent().trim();
                else raw = v.getLength() > 0 ? v.item(0).getTextContent().trim() : "";
                if ("s".equals(type) && !raw.isEmpty()) {
                    int idx = Integer.parseInt(raw);
                    if (idx < 0 || idx >= strings.size()) throw new IllegalArgumentException("Invalid shared string reference.");
                    raw = strings.get(idx);
                }
                one.put(col, raw.trim());
            }
            if (!one.isEmpty()) values.add(one);
        }
        if (values.isEmpty()) throw new IllegalArgumentException("Excel sheet contains no process rows.");
        Map<Integer, String> header = values.get(0);
        int idCol = -1, atCol = -1, btCol = -1;
        for (Map.Entry<Integer, String> item : header.entrySet()) {
            String h = item.getValue().toLowerCase(Locale.ROOT).replaceAll("[^a-z]", "");
            if (h.equals("process") || h.equals("processid") || h.equals("pid") || h.equals("processname")) idCol = item.getKey();
            if (h.equals("arrival") || h.equals("arrivaltime") || h.equals("at")) atCol = item.getKey();
            if (h.equals("burst") || h.equals("bursttime") || h.equals("bt") || h.equals("cputime")) btCol = item.getKey();
        }
        boolean hasHeader = idCol >= 0 && atCol >= 0 && btCol >= 0;
        if (!hasHeader) { idCol = 0; atCol = 1; btCol = 2; }
        List<ProcessSpec> processes = new ArrayList<>();
        for (int i = hasHeader ? 1 : 0; i < values.size(); i++) {
            Map<Integer, String> row = values.get(i);
            String id = row.getOrDefault(idCol, "").trim();
            String at = row.getOrDefault(atCol, "").trim();
            String bt = row.getOrDefault(btCol, "").trim();
            if (id.isEmpty() && at.isEmpty() && bt.isEmpty()) continue;
            try {
                processes.add(new ProcessSpec(id, number(at), number(bt)));
            } catch (RuntimeException e) {
                throw new IllegalArgumentException("Excel row " + (i + 1) + ": " + e.getMessage(), e);
            }
        }
        if (processes.isEmpty()) throw new IllegalArgumentException("No valid process rows found.");
        if (processes.size() > 100) throw new IllegalArgumentException("Maximum 100 processes.");
        return processes;
    }

    private static int number(String s) {
        double d = Double.parseDouble(s);
        if (!Double.isFinite(d) || d != Math.rint(d) || d > Integer.MAX_VALUE || d < Integer.MIN_VALUE)
            throw new IllegalArgumentException("Arrival and burst must be whole numbers.");
        return (int) d;
    }

    private static int sheetNumber(String file) {
        String part = file.substring("xl/worksheets/sheet".length(), file.length() - 4);
        return Integer.parseInt(part);
    }

    private static int columnIndex(String ref) {
        int result = 0;
        for (char c : ref.toUpperCase(Locale.ROOT).toCharArray()) {
            if (c < 'A' || c > 'Z') break;
            result = result * 26 + (c - 'A' + 1);
        }
        return Math.max(0, result - 1);
    }

    private static Document xml(byte[] data) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setXIncludeAware(false);
        factory.setExpandEntityReferences(false);
        return factory.newDocumentBuilder().parse(new ByteArrayInputStream(data));
    }
}
