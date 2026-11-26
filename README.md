# CoreLab — Scheduling Studio

CPU Scheduling Simulator • single-page UI • Java 17 backend • HTML/CSS/JavaScript frontend.

## Run on Windows

1. Extract the whole ZIP; do not move only `run.bat` out of the folder.
2. Install **Java 17 or newer** (JRE enough for first run; JDK needed for edits).
3. Double-click **`run.bat`** from the extracted project root.
4. Open `http://127.0.0.1:8765` if your browser doesn't open automatically.
5. Keep the terminal window open while using the app. Press `Ctrl+C` to stop.

**After changing Java source code**, run `build.bat` and then `run.bat`.
For tests use `test.bat`. In Linux/macOS use `./run.sh` and `./test.sh`.

If you see a Java `BindException: Address already in use`, another program may already be using port 8765. Close the old simulator instance, or investigate with `netstat -ano | findstr :8765`.

## Folder structure

```
CoreLab_CPU_Scheduling_Professional/
├── frontend/
│   ├── index.html            Main page: original design and favicon link
│   ├── scripts/app.js        Editable workload, Gantt, metrics, export and print preview
│   ├── styles/app.css        Original UI styling + Gantt time-label fix
│   ├── styles/print.css      CoreLab-style PDF/print report layout
│   └── assets/favicon.svg    Your latest custom website tab logo
├── backend/
│   ├── src/main/java/edu/os/scheduler/
│   │   ├── Main.java         Local HTTP server and REST API routes
│   │   ├── Scheduler.java    SJF, SRTF, HRRN, AASJF algorithms and metrics
│   │   ├── ProcessSpec.java  Input process model
│   │   ├── ExcelReader.java  Excel .xlsx import
│   │   └── Json.java         API JSON serialization
│   ├── src/test/java/edu/os/scheduler/SchedulerTest.java
│   └── build/              Precompiled Java classes (ready to run)
├── samples/                 Example CSV and Excel workloads
├── run.bat / build.bat / test.bat    Windows launch/build/test
├── run.sh / build.sh / test.sh       Linux/macOS launch/build/test
└── README.md
```

## Controls

**Before running**: edit Process ID, Arrival Time (ms), Burst Time (ms), add/random/delete rows, or import CSV/XLSX. Load any predefined sample.

**Run Simulation**: all four algorithms run on the same inputs. Four Gantt timelines, performance metrics, detail tables and graphs appear on the same page.

**Gantt correction**: charts now split dense timelines into *consecutive proportionally scaled windows* when necessary. All start and end boundary numbers remain shown, including those for tiny processes. The segment transcript gives exact intervals too. Each window retains its own accurate linear scale in milliseconds; separate windows may use different scale widths.

**PDF report**: after running, click **Download Report → Download PDF Report**. Chrome/Edge opens the native **Print Preview**. Choose **Save as PDF**, then Save. This uses the CoreLab-style white document template with real SVG Gantt charts, input processes, comparison, all four per-process tables, bar charts and optional student profile metadata. No automatic PDF download occurs until you confirm in Print Preview. Printing works offline in the local browser.

**CSV**: Download Report → Export CSV Data. CSV includes numerical data and segment intervals, not graphical charts (use PDF for the charts).

## Java engine / units

The Java backend implements *one CPU*, and exactly four algorithms: SJF, SRTF, HRRN and the project-designed AASJF. Input arrival/burst times are **simulated milliseconds**. HRRN uses `(waiting + burst) / burst` to choose ready processes. AASJF uses `1 / burst + alpha * waiting / burst` plus a non-preemptive waiting safeguard; the exact alpha/guard used is returned in results. This is a proposed heuristic, not a claim that it universally beats established scheduling algorithms.

Waiting = turnaround - burst; turnaround = completion - arrival; response time = first start - arrival. Same processes are evaluated independently with all four algorithms. CPU utilization/throughput can match across algorithms and must not be artificially modified.

## Source preservation

The **updated Smart CPU Scheduling Simulator Java (2)** was the source of truth for the UI, algorithms and custom favicon. Only the Gantt boundary labeling, PDF preview/report generation, static asset paths and project organization were changed. The standalone print generator that skipped preview was replaced by the native browser print dialog. No new scheduling algorithms or dashboard redesigns were introduced.
