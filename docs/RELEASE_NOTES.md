# Merge notes — updated Smart CPU Scheduling Simulator

**Main project source:** `Smart_CPU_Scheduling_Simulator_Java (2).zip` (latest custom favicon/UI).

**Feature reference:** `CoreLab_Scheduling_Studio_v2(1).zip` for visible Gantt boundary numbers and browser-native PDF Print Preview.

## Preserved unchanged

- Existing single-page CoreLab dashboard design, sample presets, editable process grid and performance section
- Latest custom favicon and top-left logo
- Java scheduling algorithms and metric definitions (`Scheduler.java` byte-for-byte identical)
- Excel/CSV import and CSV export; profile UI

## Changed intentionally

1. The Gantt scale now shows **every** start/end time, even if a process runs for only 1 ms. Dense charts use consecutive proportional time windows so no tiny label is silently discarded. A compact interval transcript remains below each window.
2. PDF export uses **Chrome/Edge Print Preview** (`window.print`) rather than automatic custom PDF download. Its report uses a light CoreLab-like layout and vector SVG Gantt diagrams; choose **Save as PDF**.
3. Folder organization is `frontend/`, `backend/`, `samples/`, `docs/`, with easy root Windows/Linux launcher and test scripts. Java server's static-file paths were adapted to the new structure.

## Validation

- Java scheduling/import test suite: **17,929 assertions passed**.
- Java source compiled with JDK 17 compatibility and all five frontend routes served 200 OK.
- Headless Chromium DOM checks: all four Gantt charts rendered and each displayed window had `segment count + 1` timeline boundary labels; no horizontal overflow at 1366×768 and 1920×1080.
- Native print handler was invoked; generated three-page A4 test print with all four algorithm charts, inputs, metrics, four detailed process tables and average-time graphs. Rendered PDF pages were visually inspected.

The browser GUI was tested using an embedded page and Java-generated API fixtures because direct browser navigation to localhost was blocked in the testing environment. The local Java HTTP API itself was tested independently.
