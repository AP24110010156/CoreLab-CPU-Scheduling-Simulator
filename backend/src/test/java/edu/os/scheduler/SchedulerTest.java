package edu.os.scheduler;

import java.util.*;

/** Standalone regression tests — no JUnit or network dependency required. */
public final class SchedulerTest {
    private static int assertions;

    public static void main(String[] args) throws Exception {
        referenceExample();
        idleCpuExample();
        simultaneousArrivals();
        tieRules();
        sampleInvariants();
        invalidInputs();
        excelImport();
        fairnessTradeoff();
        System.out.println("PASS — " + assertions + " scheduling and import assertions.");
    }

    private static void referenceExample() {
        List<ProcessSpec> p = List.of(new ProcessSpec("P1",0,8), new ProcessSpec("P2",1,4), new ProcessSpec("P3",2,2));
        Map<String,Scheduler.Result> all = Scheduler.runAll(p,.2,12);
        checkTimeline(all.get("SJF"), "P1:0-8 P3:8-10 P2:10-14");
        checkTimeline(all.get("SRTF"),"P1:0-1 P2:1-2 P3:2-4 P2:4-7 P1:7-14");
        checkTimeline(all.get("HRRN"),"P1:0-8 P3:8-10 P2:10-14");
        checkTimeline(all.get("AASJF"),"P1:0-8 P3:8-10 P2:10-14");
        near(5, all.get("SJF").metrics().avgWaiting());
        near(8.0/3.0, all.get("SRTF").metrics().avgWaiting());
        equal(4, all.get("SRTF").metrics().switches());
        Scheduler.Result guard = Scheduler.run(p,"AASJF",.2,6);
        checkTimeline(guard,"P1:0-8 P2:8-12 P3:12-14");
        near(1.0 + 10.0/2.0, find(guard,"P3").dispatchRatio());
        // SRTF waiting differs from first response time when it resumes later.
        equal(6, find(all.get("SRTF"),"P1").waiting());
        equal(0, find(all.get("SRTF"),"P1").response());
        equal(14, find(all.get("SRTF"),"P1").completion());
    }

    private static void idleCpuExample() {
        List<ProcessSpec> input = List.of(new ProcessSpec("A",5,2),new ProcessSpec("B",10,1));
        for (var r : Scheduler.runAll(input,.2,12).values()) {
            checkTimeline(r,"IDLE:0-5 A:5-7 IDLE:7-10 B:10-11");
            near(100.0 * 3/11,r.metrics().utilization());
            near(2.0/11,r.metrics().throughput());
            equal(0,r.metrics().switches());
        }
    }

    private static void simultaneousArrivals() {
        List<ProcessSpec> input=List.of(new ProcessSpec("P1",0,5),new ProcessSpec("P2",0,1),new ProcessSpec("P3",0,3));
        checkTimeline(Scheduler.run(input,"SJF",.2,12),"P2:0-1 P3:1-4 P1:4-9");
        checkTimeline(Scheduler.run(input,"SRTF",.2,12),"P2:0-1 P3:1-4 P1:4-9");
        // HRRN initially ties at ratio 1.0, so deterministic ID order selects P1.
        checkTimeline(Scheduler.run(input,"HRRN",.2,12),"P1:0-5 P2:5-6 P3:6-9");
    }

    private static void tieRules() {
        List<ProcessSpec> input=List.of(new ProcessSpec("B",0,3),new ProcessSpec("A",0,3));
        for (var r: Scheduler.runAll(input,0,20).values()) {
            checkTimeline(r,"A:0-3 B:3-6");
        }
    }

    private static void sampleInvariants() {
        Random random = new Random(31285);
        for (int k=0;k<100;k++) {
            List<ProcessSpec> p = new ArrayList<>();
            for (int i=0;i<5;i++) p.add(new ProcessSpec("P"+i,random.nextInt(16),1+random.nextInt(12)));
            for (var r: Scheduler.runAll(p,.4,8).values()) {
                int time=0,busy=0;
                Map<String,Integer> execution=new HashMap<>();
                for (Scheduler.Segment s:r.timeline()) {
                    equal(time,s.start());
                    yes(s.end()>s.start());
                    time=s.end();
                    if (!s.pid().equals("IDLE")) {
                        busy+=s.end()-s.start();
                        execution.merge(s.pid(),s.end()-s.start(),Integer::sum);
                        ProcessSpec original=p.stream().filter(x->x.id().equals(s.pid())).findFirst().orElseThrow();
                        yes(s.start()>=original.arrival());
                    }
                }
                equal(r.metrics().makespan(),time);
                equal(p.stream().mapToInt(ProcessSpec::burst).sum(),busy);
                for (ProcessSpec original:p) equal(original.burst(),execution.get(original.id()));
                for (var d:r.processes()) {
                    equal(d.completion()-d.arrival(),d.turnaround());
                    equal(d.turnaround()-d.burst(),d.waiting());
                    equal(d.firstStart()-d.arrival(),d.response());
                    yes(d.waiting()>=d.response());
                }
            }
        }
    }

    private static void invalidInputs() {
        throwsError(() -> Scheduler.runAll(List.of(),.2,12));
        throwsError(() -> Scheduler.runAll(List.of(new ProcessSpec("P1",0,2),new ProcessSpec("p1",3,2)),.2,12));
        throwsError(() -> new ProcessSpec("P1",1,0));
        throwsError(() -> new ProcessSpec("P1",-1,1));
        throwsError(() -> Scheduler.runAll(List.of(new ProcessSpec("A",0,1)),Double.NaN,12));
    }

    private static void excelImport() throws Exception {
        // Minimal valid XLSX worksheet using inline strings and numeric cells.
        String xml="""
            <?xml version="1.0" encoding="UTF-8"?>
            <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
            <row r="1"><c r="A1" t="inlineStr"><is><t>Process ID</t></is></c><c r="B1" t="inlineStr"><is><t>Arrival Time</t></is></c><c r="C1" t="inlineStr"><is><t>Burst Time</t></is></c></row>
            <row r="2"><c r="A2" t="inlineStr"><is><t>X1</t></is></c><c r="B2"><v>0</v></c><c r="C2"><v>8</v></c></row>
            <row r="3"><c r="A3" t="inlineStr"><is><t>X2</t></is></c><c r="B3"><v>2</v></c><c r="C3"><v>3</v></c></row>
            </sheetData></worksheet>
            """;
        java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
        try(var zip=new java.util.zip.ZipOutputStream(out)) {
            zip.putNextEntry(new java.util.zip.ZipEntry("xl/worksheets/sheet1.xml"));
            zip.write(xml.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        List<ProcessSpec> result=ExcelReader.importXlsx(out.toByteArray());
        equal(2,result.size());
        equal(8,result.get(0).burst());
        equal(2,result.get(1).arrival());
        yes(result.get(1).id().equals("X2"));
        try {
            var exported=java.nio.file.Path.of("examples/standard.xlsx");
            if (java.nio.file.Files.isRegularFile(exported)) {
                var standard=ExcelReader.importXlsx(java.nio.file.Files.readAllBytes(exported));
                equal(6,standard.size());
                equal(8,standard.get(0).burst());
            }
        } catch (java.io.IOException e) { throw new RuntimeException(e); }
    }

    private static void fairnessTradeoff() {
        List<ProcessSpec> ps=List.of(
                new ProcessSpec("P1",15,9),new ProcessSpec("P2",15,15),
                new ProcessSpec("P3",7,10),new ProcessSpec("P4",9,2),
                new ProcessSpec("P5",10,12),new ProcessSpec("P6",1,6),
                new ProcessSpec("P7",5,19),new ProcessSpec("P8",3,3),
                new ProcessSpec("P9",9,11));
        var results=Scheduler.runAll(ps,.35,10);
        equal(64,results.get("SJF").metrics().maxWaiting());
        equal(64,results.get("SRTF").metrics().maxWaiting());
        equal(64,results.get("HRRN").metrics().maxWaiting());
        equal(58,results.get("AASJF").metrics().maxWaiting());
        yes(results.get("AASJF").metrics().avgWaiting()>results.get("SJF").metrics().avgWaiting());
    }

    private static Scheduler.ProcessResult find(Scheduler.Result r,String id) {
        return r.processes().stream().filter(x->x.id().equals(id)).findFirst().orElseThrow();
    }
    private static void checkTimeline(Scheduler.Result r,String wanted) {
        StringJoiner join=new StringJoiner(" ");
        for(Scheduler.Segment s:r.timeline()) join.add(s.pid()+":"+s.start()+"-"+s.end());
        yes(wanted.equals(join.toString()),r.name()+" expected "+wanted+" but got "+join);
    }
    private static void yes(boolean ok){yes(ok,"Assertion failed");}
    private static void yes(boolean ok,String message){assertions++;if(!ok)throw new AssertionError(message);}
    private static void equal(int expected,int actual){yes(expected==actual,"Expected "+expected+", got "+actual);}
    private static void near(double expected,double actual){yes(Math.abs(expected-actual)<1e-8,"Expected "+expected+", got "+actual);}
    private static void throwsError(Runnable action){boolean caught=false;try{action.run();}catch(IllegalArgumentException expected){caught=true;}yes(caught);}
}
