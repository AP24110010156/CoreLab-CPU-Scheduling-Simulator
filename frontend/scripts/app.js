/* ═════════════════════════════════════════════════════════════════════════
   CoreLab — Scheduling Studio · Uniprocessor CPU Scheduling Simulator
   All scheduling calculations are performed by the authoritative Java engine.
   ═════════════════════════════════════════════════════════════════════════ */
"use strict";

/* ─── Seven Built-In Verified Workloads ─── */
const PRESETS = [
  {
    name: "Standard Scheduling",
    description: "Six processes with varied arrival and burst times. A representative workload demonstrating the general behavior of all four policies.",
    processes: [["P1", 0, 8], ["P2", 1, 4], ["P3", 2, 9], ["P4", 3, 5], ["P5", 4, 2], ["P6", 6, 3]]
  },
  {
    name: "Short Jobs vs Long Jobs",
    description: "An early long task competes with repeated short arrivals. Demonstrates how long jobs can be delayed under pure shortest-job selection.",
    processes: [["P1", 0, 16], ["P2", 0, 2], ["P3", 1, 2], ["P4", 2, 2], ["P5", 3, 2], ["P6", 4, 2], ["P7", 5, 2], ["P8", 6, 2]]
  },
  {
    name: "SRTF Preemption",
    description: "Shorter tasks arrive while a longer job executes, causing multiple preemptions and resumptions visible in the SRTF Gantt chart.",
    processes: [["P1", 0, 11], ["P2", 2, 6], ["P3", 4, 3], ["P4", 5, 1], ["P5", 8, 4], ["P6", 12, 2]]
  },
  {
    name: "HRRN Response Ratio",
    description: "Mixed task lengths highlight how HRRN balances burst length and accumulated waiting time at each dispatch decision.",
    processes: [["P1", 0, 5], ["P2", 1, 12], ["P3", 2, 3], ["P4", 3, 9], ["P5", 4, 4], ["P6", 5, 2]]
  },
  {
    name: "Simultaneous Arrivals",
    description: "All processes arrive at time zero. Illustrates tie-breaking rules, initial response times and short-job selection ordering.",
    processes: [["P1", 0, 7], ["P2", 0, 2], ["P3", 0, 5], ["P4", 0, 3], ["P5", 0, 9]]
  },
  {
    name: "CPU Idle Time",
    description: "Deliberate gaps between process arrivals verify idle interval handling, throughput and CPU utilization calculations.",
    processes: [["P1", 3, 2], ["P2", 8, 3], ["P3", 9, 1], ["P4", 17, 4], ["P5", 23, 2]]
  },
  {
    name: "AASJF Fairness Comparison",
    description: "AASJF reduces maximum waiting from 64 ms to 58 ms at the expense of higher average waiting. Demonstrates an authentic fairness trade-off.",
    settings: { alpha: 0.35, guard: 10 },
    processes: [["P1", 15, 9], ["P2", 15, 15], ["P3", 7, 10], ["P4", 9, 2], ["P5", 10, 12], ["P6", 1, 6], ["P7", 5, 19], ["P8", 3, 3], ["P9", 9, 11]]
  }
];

const ALGO_NAMES = ["SJF", "SRTF", "HRRN", "AASJF"];
const PROCESS_COLORS = ["#8096D8", "#8DC8BD", "#BF9CE3", "#DDBE8A", "#D58DA1", "#8AAFD3", "#ADC7A5", "#CBB2CA", "#A0AFDA", "#D2A7A0"];
const ALGO_COLORS = { SJF: "#8096D8", SRTF: "#7CC1B5", HRRN: "#D5B17E", AASJF: "#9988C9" };

/* ─── DOM Helper ─── */
const $ = id => document.getElementById(id);
const clonePreset = idx => PRESETS[idx].processes.map(([id, at, bt]) => ({ id, arrival: at, burst: bt }));

/* ─── Application State ─── */
let state = {
  processes: clonePreset(0),
  presetIndex: 0
};
let simulationResults = null;
let lastExecutedInput = [];
let selectedDetailAlgo = "SJF";
let toastTimer = null;
let isResultsActive = false;

/* Profile: In-memory session state ONLY (never saved to localStorage, cookie or DB) */
let sessionProfile = {
  name: "",
  email: "",
  roll: "",
  college: "",
  photoDataUrl: null
};

/* ─── String & Numeric Formatters ─── */
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function formatNum(n, decimals = 2) {
  return Number(n).toFixed(decimals);
}

/* ─── Toast Notifications ─── */
function showToast(message, isError = false) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3800);
}

/* ─── Summary Cards Updater ─── */
function updateSummaryCards() {
  $("card-process-count").textContent = String(state.processes.length).padStart(2, "0");
  const totalBurst = state.processes.reduce((sum, p) => sum + (Number(p.burst) || 0), 0);
  $("card-total-burst").innerHTML = `${escapeHtml(totalBurst)} <i>ms</i>`;
  $("row-count-badge").textContent = `${state.processes.length} process${state.processes.length === 1 ? "" : "es"}`;
}

/* ─── Process Workload Table Rendering ─── */
function renderWorkloadTable() {
  const tbody = $("workload-tbody");
  tbody.innerHTML = state.processes.map((p, idx) => `
    <tr>
      <td><input class="input-pid" aria-label="Process ID row ${idx + 1}" data-row="${idx}" data-field="id" value="${escapeHtml(p.id)}" maxlength="24"></td>
      <td><input type="number" min="0" max="100000" step="1" aria-label="Arrival Time row ${idx + 1}" data-row="${idx}" data-field="arrival" value="${escapeHtml(p.arrival)}"></td>
      <td><input type="number" min="1" max="100000" step="1" aria-label="Burst Time row ${idx + 1}" data-row="${idx}" data-field="burst" value="${escapeHtml(p.burst)}"></td>
      <td class="action-cell"><button type="button" class="btn-remove-row" data-remove="${idx}" title="Delete ${escapeHtml(p.id)}" aria-label="Delete row ${idx + 1}">&times;</button></td>
    </tr>
  `).join("");
  updateSummaryCards();
}

/* ─── Load Preset Handler ─── */
function loadPresetWorkload(idx) {
  state.processes = clonePreset(idx);
  state.presetIndex = idx;
  $("select-preset").value = String(idx);
  $("preset-description-text").textContent = PRESETS[idx].description;
  renderWorkloadTable();
  showToast(`Loaded "${PRESETS[idx].name}".`);
}

/* ─── Input Validation ─── */
function validateWorkloadInput() {
  if (!state.processes.length) {
    throw new Error("Enter at least one process.");
  }
  if (state.processes.length > 100) {
    throw new Error("Maximum 100 processes allowed.");
  }
  const seenIds = new Set();
  return state.processes.map((p, idx) => {
    const id = String(p.id).trim();
    const arrival = Number(p.arrival);
    const burst = Number(p.burst);

    if (!id || id.length > 24 || /[\t\n\r]/.test(id)) {
      throw new Error(`Row ${idx + 1}: Process ID must be 1–24 characters without tabs or newlines.`);
    }
    const lower = id.toLowerCase();
    if (seenIds.has(lower)) {
      throw new Error(`Duplicate Process ID detected: "${id}". Each process must have a unique ID.`);
    }
    seenIds.add(lower);

    if (String(p.arrival).trim() === "" || !Number.isInteger(arrival) || arrival < 0 || arrival > 100000) {
      throw new Error(`Process "${id}": Arrival Time must be a non-negative whole number (0 to 100000 ms).`);
    }
    if (String(p.burst).trim() === "" || !Number.isInteger(burst) || burst < 1 || burst > 100000) {
      throw new Error(`Process "${id}": Burst Time must be a positive whole number (&ge; 1 ms).`);
    }
    return { id, arrival, burst };
  });
}

/* ─── Run Simulation ─── */
async function executeSimulation() {
  let validated;
  try {
    validated = validateWorkloadInput();
  } catch (err) {
    showToast(err.message, true);
    return;
  }

  const runBtn = $("btn-run-simulation");
  runBtn.disabled = true;

  try {
    const bodyText = validated.map(p => `${p.id}\t${p.arrival}\t${p.burst}`).join("\n");
    const activePreset = PRESETS[state.presetIndex];
    const alpha = (activePreset && activePreset.settings) ? activePreset.settings.alpha : 0.20;
    const guard = (activePreset && activePreset.settings) ? activePreset.settings.guard : 12;

    const response = await fetch(`/api/simulate?alpha=${encodeURIComponent(alpha)}&guard=${encodeURIComponent(guard)}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: bodyText
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Simulation failed on backend.");
    }

    simulationResults = data;
    lastExecutedInput = validated;

    // Smooth transition from State A to State B
    transitionToStateB();
    showToast("Simulation complete. All four scheduling algorithms evaluated.");
  } catch (err) {
    showToast(err.message || "Failed to communicate with Java scheduling engine.", true);
  } finally {
    runBtn.disabled = false;
  }
}

/* ─── State A → State B Transition ─── */
function transitionToStateB() {
  isResultsActive = true;
  const samplesPanel = $("panel-samples");
  const ganttPanel = $("panel-gantt");
  const runSection = $("section-run");
  const resultsSection = $("section-results");

  // Step 1: Smoothly fade out samples panel and run button
  samplesPanel.classList.add("fade-out");
  runSection.style.opacity = "0";
  runSection.style.pointerEvents = "none";

  setTimeout(() => {
    // Hide samples panel completely
    samplesPanel.hidden = true;

    // Render results into DOM
    renderGanttCharts();
    renderComparisonTable();
    renderAverageTimeGraphs();
    renderPerProcessCalculations();

    // Show Gantt panel and Lower Results section
    ganttPanel.hidden = false;
    resultsSection.hidden = false;

    // Trigger reveal transition
    requestAnimationFrame(() => {
      ganttPanel.classList.add("reveal");
      resultsSection.classList.add("reveal");
    });

    // Auto-scroll just enough to bring Gantt charts comfortably in view
    setTimeout(() => {
      ganttPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 180);
  }, 360);
}

/* ─── State B → State A Transition ("New Simulation") ─── */
function transitionToStateA() {
  isResultsActive = false;
  const samplesPanel = $("panel-samples");
  const ganttPanel = $("panel-gantt");
  const runSection = $("section-run");
  const resultsSection = $("section-results");

  // Smoothly fade out results and Gantt
  ganttPanel.classList.remove("reveal");
  resultsSection.classList.remove("reveal");

  setTimeout(() => {
    // Hide results and Gantt
    ganttPanel.hidden = true;
    resultsSection.hidden = true;

    // Clear results in memory
    simulationResults = null;
    $("gantt-stack").innerHTML = "";

    // Restore samples panel and run section
    samplesPanel.hidden = false;
    samplesPanel.classList.remove("fade-out");

    runSection.style.opacity = "1";
    runSection.style.pointerEvents = "";

    // Reset to default workload
    loadPresetWorkload(0);

    // Smooth scroll back to top
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast("Workspace reset for a new simulation.");
  }, 360);
}

/* ─── Consistent Process Color Mapping ─── */
function getProcessColor(pid) {
  if (pid === "IDLE") return "#323D4E";
  const idx = lastExecutedInput.findIndex(p => p.id === pid);
  return PROCESS_COLORS[(idx < 0 ? 0 : idx) % PROCESS_COLORS.length];
}

/* ─── Gantt charts: CoreLab-style complete boundary scale, including short segments. ─── */
// Each consecutive time window has a genuine linear scale. Split only when
// ticks would collide, instead of silently hiding segment start/end labels.
function groupGanttWindows(timeline, availableWidth = 460) {
  const windows = [];
  let segments = [], total = 0, shortest = Infinity;
  const width = Math.max(220, availableWidth);
  const maxDigits = Math.max(1, ...timeline.flatMap(seg => [seg.start, seg.end]).map(n => String(n).length));
  const minBoundaryGap = Math.max(33, maxDigits * 7 + 11);
  for (const segment of timeline) {
    const duration = segment.end - segment.start;
    const nextTotal = total + duration;
    const nextShortest = Math.min(shortest, duration);
    // Within each window, the shortest interval must still have enough space
    // for both of its boundary labels on the numbered scale beneath the lane.
    if (segments.length && (segments.length >= 6 || (nextShortest / nextTotal) * width < minBoundaryGap)) {
      windows.push(segments);
      segments = [];
      total = 0;
      shortest = Infinity;
    }
    segments.push(segment);
    total += duration;
    shortest = Math.min(shortest, duration);
  }
  if (segments.length) windows.push(segments);
  return windows;
}

function renderGanttWindow(windowSegments, windowIndex, windowCount) {
  const start = windowSegments[0].start;
  const end = windowSegments[windowSegments.length - 1].end;
  const span = end - start;
  const blocks = windowSegments.map(seg => {
    const leftPct = 100 * (seg.start - start) / span;
    const widthPct = 100 * (seg.end - seg.start) / span;
    return `<div class="gantt-segment ${seg.pid === "IDLE" ? "segment-idle" : ""}"
      style="left:${leftPct}%;width:${widthPct}%;background-color:${getProcessColor(seg.pid)}"
      title="${escapeHtml(seg.pid)}: ${seg.start}–${seg.end} ms">${escapeHtml(seg.pid)}</div>`;
  }).join("");
  const bounds = [start, ...windowSegments.map(seg => seg.end)];
  const ticks = bounds.map((time, i) => {
    const left = 100 * (time - start) / span;
    const endpoint = i === 0 ? "tick-first" : (i === bounds.length - 1 ? "tick-last" : "");
    return `<span class="gantt-boundary-tick ${endpoint}" style="left:${left}%">${time}</span>`;
  }).join("");
  // CoreLab-style interval transcript is useful when an exceptionally short
  // process ID is hard to read inside its proportionally sized segment.
  const transcript = windowSegments.map(seg => `<span><b>${escapeHtml(seg.pid)}</b> ${seg.start}–${seg.end} ms</span>`).join("");
  const heading = windowCount > 1
    ? `<div class="gantt-window-heading">${start}–${end} ms · Window ${windowIndex + 1}/${windowCount}</div>`
    : "";
  return `<div class="gantt-time-window">${heading}
    <div class="gantt-lane-track gantt-window-track">${blocks}</div>
    <div class="gantt-scale-axis gantt-full-scale">${ticks}</div>
    <div class="gantt-segment-transcript">${transcript}</div>
  </div>`;
}

function renderGanttCharts() {
  if (!simulationResults) return;
  const width = Math.max(260, $("right-slot").getBoundingClientRect().width - 66);
  $("gantt-stack").innerHTML = ALGO_NAMES.map(algo => {
    const res = simulationResults.results[algo];
    const windows = groupGanttWindows(res.timeline, width);
    const badge = algo === "SRTF" ? "PREEMPTIVE" : (algo === "AASJF" ? "PROPOSED" : "NON-PREEMPTIVE");
    const legend = lastExecutedInput.map(p => `<span class="legend-item"><span class="legend-color-dot"
      style="background:${getProcessColor(p.id)}"></span>${escapeHtml(p.id)}</span>`).join("");
    return `<div class="gantt-card-mini">
      <div class="gantt-mini-header"><div class="gantt-mini-title"><span>${algo}</span>
      <span class="algo-badge-mini">${badge}</span></div>
      <div class="gantt-mini-meta">Makespan <strong>${res.metrics.makespan} ms</strong></div></div>
      <div class="gantt-lane-container">
        ${windows.map((win, i) => renderGanttWindow(win, i, windows.length)).join("")}
      </div>
      <div class="gantt-mini-legend">${legend}<span class="legend-switches">${res.metrics.switches} switches</span></div>
    </div>`;
  }).join("");
}

/* ─── Performance Comparison Table ─── */
function renderComparisonTable() {
  const table = $("table-comparison");
  if (!simulationResults) return;

  const data = simulationResults.results;
  const metricsDefs = [
    { label: "Average Waiting Time (ms)", key: "avgWaiting", unit: "ms", dir: "min" },
    { label: "Average Turnaround Time (ms)", key: "avgTurnaround", unit: "ms", dir: "min" },
    { label: "Average Response Time (ms)", key: "avgResponse", unit: "ms", dir: "min" },
    { label: "Maximum Waiting Time (ms)", key: "maxWaiting", unit: "ms", dir: "min" },
    { label: "Throughput (processes/ms)", key: "throughput", unit: "/ms", dir: "max" },
    { label: "CPU Utilization (%)", key: "utilization", unit: "%", dir: "max" },
    { label: "Context Switch Count", key: "switches", unit: "", dir: "min" }
  ];

  const thead = `
    <thead>
      <tr>
        <th>Performance Metric</th>
        ${ALGO_NAMES.map(n => `<th><span class="algo-col-header">${n}</span></th>`).join("")}
      </tr>
    </thead>
  `;

  const tbodyRows = metricsDefs.map(def => {
    const values = ALGO_NAMES.map(n => data[n].metrics[def.key]);
    const favorableVal = def.dir === "min" ? Math.min(...values) : Math.max(...values);

    const cells = ALGO_NAMES.map(n => {
      const val = data[n].metrics[def.key];
      const isFavorable = Math.abs(val - favorableVal) < 1e-9;

      let formatted;
      if (def.key === "switches" || def.key === "maxWaiting") {
        formatted = String(val);
      } else if (def.key === "throughput") {
        formatted = formatNum(val, 4);
      } else if (def.key === "utilization") {
        formatted = formatNum(val, 1) + "%";
      } else {
        formatted = formatNum(val, 2) + " ms";
      }

      return `
        <td class="${isFavorable ? "val-favorable" : ""}">
          ${formatted}
          ${isFavorable ? '<span class="val-favorable-mark">&#10003;</span>' : ""}
        </td>
      `;
    }).join("");

    return `<tr><td>${def.label}</td>${cells}</tr>`;
  }).join("");

  table.innerHTML = `${thead}<tbody>${tbodyRows}</tbody>`;
}

/* ─── Per-Process Calculations Table ─── */
function renderPerProcessCalculations() {
  const table = $("table-calculations");
  if (!simulationResults) return;

  // Update tabs
  const tabsContainer = $("detail-algo-tabs");
  tabsContainer.querySelectorAll(".algo-tab").forEach(tab => {
    tab.classList.toggle("active", tab.dataset.algo === selectedDetailAlgo);
  });

  const processes = simulationResults.results[selectedDetailAlgo].processes;

  const thead = `
    <thead>
      <tr>
        <th>Process ID</th>
        <th title="Arrival Time">Arrival (ms)</th>
        <th title="Burst Time">Burst (ms)</th>
        <th title="First Start Time">First Start (ms)</th>
        <th title="Completion Time">Completion (ms)</th>
        <th title="Turnaround Time">Turnaround (ms)</th>
        <th title="Waiting Time">Waiting (ms)</th>
        <th title="Response Time">Response (ms)</th>
        <th title="Dispatch Ratio">Dispatch Ratio</th>
      </tr>
    </thead>
  `;

  const tbodyRows = processes.map(p => `
    <tr>
      <td>${escapeHtml(p.id)}</td>
      <td>${p.arrival}</td>
      <td>${p.burst}</td>
      <td>${p.firstStart}</td>
      <td>${p.completion}</td>
      <td>${p.turnaround}</td>
      <td>${p.waiting}</td>
      <td>${p.response}</td>
      <td>${formatNum(p.dispatchRatio, 3)}</td>
    </tr>
  `).join("");

  table.innerHTML = `${thead}<tbody>${tbodyRows}</tbody>`;
}

/* ─── Average Waiting & Turnaround Comparative Graphs ─── */
function renderAverageTimeGraphs() {
  if (!simulationResults) return;

  // 1. Average Waiting Time
  const maxWait = Math.max(0.01, ...ALGO_NAMES.map(n => simulationResults.results[n].metrics.avgWaiting));
  $("chart-avg-waiting").innerHTML = ALGO_NAMES.map(n => {
    const val = simulationResults.results[n].metrics.avgWaiting;
    const pct = Math.max(val > 0 ? 3 : 0, (val / maxWait) * 100);
    return `
      <div class="bar-item-row">
        <span class="bar-algo-label">${n}</span>
        <div class="bar-track">
          <div class="bar-fill-indicator" style="width:${pct}%; background:${ALGO_COLORS[n]};"></div>
        </div>
        <span class="bar-val-text">${formatNum(val, 2)} ms</span>
      </div>
    `;
  }).join("");

  // 2. Average Turnaround Time
  const maxTurn = Math.max(0.01, ...ALGO_NAMES.map(n => simulationResults.results[n].metrics.avgTurnaround));
  $("chart-avg-turnaround").innerHTML = ALGO_NAMES.map(n => {
    const val = simulationResults.results[n].metrics.avgTurnaround;
    const pct = Math.max(val > 0 ? 3 : 0, (val / maxTurn) * 100);
    return `
      <div class="bar-item-row">
        <span class="bar-algo-label">${n}</span>
        <div class="bar-track">
          <div class="bar-fill-indicator" style="width:${pct}%; background:${ALGO_COLORS[n]};"></div>
        </div>
        <span class="bar-val-text">${formatNum(val, 2)} ms</span>
      </div>
    `;
  }).join("");
}

/* ─── CSV File Importer ─── */
function parseCsvWorkload(csvText) {
  const rows = [];
  let field = "", row = [], quoted = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (quoted) {
      if (ch === '"' && csvText[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        quoted = true;
      } else if (ch === ',') {
        row.push(field);
        field = "";
      } else if (ch === '\n') {
        row.push(field);
        if (row.some(x => x.trim())) rows.push(row);
        field = "";
        row = [];
      } else if (ch !== '\r') {
        field += ch;
      }
    }
  }
  row.push(field);
  if (row.some(x => x.trim())) rows.push(row);

  if (!rows.length) throw new Error("The selected CSV file is empty.");

  const norm = s => s.trim().toLowerCase().replace(/[^a-z]/g, "");
  const firstRow = rows[0].map(norm);
  const pidIdx = firstRow.findIndex(v => ["process", "processid", "pid", "processname"].includes(v));
  const atIdx = firstRow.findIndex(v => ["arrival", "arrivaltime", "at"].includes(v));
  const btIdx = firstRow.findIndex(v => ["burst", "bursttime", "bt", "cputime"].includes(v));

  const hasHeader = pidIdx >= 0 && atIdx >= 0 && btIdx >= 0;
  const colMap = hasHeader ? [pidIdx, atIdx, btIdx] : [0, 1, 2];

  const parsed = rows.slice(hasHeader ? 1 : 0).map((r, rIdx) => {
    const cols = colMap.map(c => (r[c] || "").trim());
    if (cols.some(v => v === "")) {
      throw new Error(`CSV row ${rIdx + 1}: Missing Process ID, Arrival Time, or Burst Time.`);
    }
    return { id: cols[0], arrival: cols[1], burst: cols[2] };
  });

  if (!parsed.length || parsed.length > 100) {
    throw new Error("CSV must contain between 1 and 100 process rows.");
  }
  return parsed;
}

async function handleFileImport(file) {
  if (!file) return;
  try {
    let importedProcesses;
    if (/\.csv$/i.test(file.name)) {
      importedProcesses = parseCsvWorkload(await file.text());
    } else if (/\.xlsx$/i.test(file.name)) {
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: await file.arrayBuffer()
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Excel import failed.");
      importedProcesses = result.processes;
    } else {
      throw new Error("Please select a .csv or .xlsx file.");
    }

    const backup = state.processes;
    state.processes = importedProcesses;
    try {
      validateWorkloadInput();
    } catch (err) {
      state.processes = backup;
      throw err;
    }

    state.presetIndex = -1;
    renderWorkloadTable();
    showToast(`Successfully imported ${importedProcesses.length} processes from "${file.name}".`);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    $("input-file").value = "";
  }
}

/* ─── CSV Download Helpers ─── */
function quoteCsv(val) {
  return `"${String(val).replace(/"/g, '""')}"`;
}

function triggerBlobDownload(filename, content, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["\uFEFF", content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function downloadCsvTemplate() {
  const lines = [
    ["Process ID", "Arrival Time", "Burst Time"],
    ...state.processes.map(p => [p.id, p.arrival, p.burst])
  ];
  const csv = lines.map(r => r.map(quoteCsv).join(",")).join("\r\n");
  triggerBlobDownload("corelab-workload-template.csv", csv);
  showToast("CSV template downloaded.");
}

function exportCsvData() {
  if (!simulationResults) return;
  let csv = "";

  // Session Profile Metadata
  if (sessionProfile.name) csv += `# Student: ${sessionProfile.name}\r\n`;
  if (sessionProfile.email) csv += `# Email: ${sessionProfile.email}\r\n`;
  if (sessionProfile.roll) csv += `# Roll Number: ${sessionProfile.roll}\r\n`;
  if (sessionProfile.college) csv += `# College / Dept: ${sessionProfile.college}\r\n`;
  csv += `# Generated: ${new Date().toLocaleString()}\r\n# Simulator: CoreLab — Scheduling Studio\r\n\r\n`;

  // 1. Input Workload
  csv += "# INPUT WORKLOAD\r\n";
  csv += "Process ID,Arrival Time (ms),Burst Time (ms)\r\n";
  lastExecutedInput.forEach(p => {
    csv += `${quoteCsv(p.id)},${p.arrival},${p.burst}\r\n`;
  });
  csv += "\r\n";

  // 2. Execution Segments (Gantt Data)
  csv += "# GANTT EXECUTION SEGMENTS\r\n";
  csv += "Algorithm,Process ID,Segment Start (ms),Segment End (ms)\r\n";
  ALGO_NAMES.forEach(algo => {
    simulationResults.results[algo].timeline.forEach(seg => {
      csv += `${quoteCsv(algo)},${quoteCsv(seg.pid)},${seg.start},${seg.end}\r\n`;
    });
  });
  csv += "\r\n";

  // 3. Per-Process Calculations
  csv += "# PER-PROCESS CALCULATIONS\r\n";
  csv += "Algorithm,Process ID,Arrival (ms),Burst (ms),First Start (ms),Completion (ms),Turnaround (ms),Waiting (ms),Response (ms),Dispatch Ratio\r\n";
  ALGO_NAMES.forEach(algo => {
    simulationResults.results[algo].processes.forEach(p => {
      csv += `${quoteCsv(algo)},${quoteCsv(p.id)},${p.arrival},${p.burst},${p.firstStart},${p.completion},${p.turnaround},${p.waiting},${p.response},${formatNum(p.dispatchRatio, 4)}\r\n`;
    });
  });
  csv += "\r\n";

  // 4. Performance Comparison
  csv += "# PERFORMANCE METRICS\r\n";
  csv += "Metric,SJF,SRTF,HRRN,AASJF\r\n";
  const m = key => ALGO_NAMES.map(n => simulationResults.results[n].metrics[key]);
  csv += `Average Waiting Time (ms),${m("avgWaiting").map(v => formatNum(v)).join(",")}\r\n`;
  csv += `Average Turnaround Time (ms),${m("avgTurnaround").map(v => formatNum(v)).join(",")}\r\n`;
  csv += `Average Response Time (ms),${m("avgResponse").map(v => formatNum(v)).join(",")}\r\n`;
  csv += `Maximum Waiting Time (ms),${m("maxWaiting").join(",")}\r\n`;
  csv += `Throughput (processes/ms),${m("throughput").map(v => formatNum(v, 4)).join(",")}\r\n`;
  csv += `CPU Utilization (%),${m("utilization").map(v => formatNum(v, 1)).join(",")}\r\n`;
  csv += `Context Switch Count,${m("switches").join(",")}\r\n`;

  triggerBlobDownload("corelab-scheduling-results.csv", csv);
  showToast("Scheduling data exported as CSV.");
}

/* ─── Browser-native print preview, using CoreLab's white report template. ─── */
function tableMarkup(headers, rows) {
  return `<table class="report-table"><thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

// SVG keeps charts sharp in Chrome/Edge's Save as PDF output.
// The same collision-aware, full-boundary windows as the screen Gantt renderer.
function reportGanttSvg(group) {
  const start = group[0].start, end = group[group.length - 1].end;
  const duration = end - start, width = 680, height = 73, laneY = 7, laneH = 31;
  const bars = group.map(s => {
    const x = (s.start - start) / duration * width;
    const w = (s.end - s.start) / duration * width;
    const label = escapeHtml(s.pid);
    const text = w >= Math.max(22, s.pid.length * 7 + 8)
      ? `<text x="${x + w / 2}" y="${laneY + 20}" font-size="11" font-weight="700" text-anchor="middle" fill="${s.pid === "IDLE" ? "#ffffff" : "#142033"}">${label}</text>`
      : "";
    return `<rect x="${x}" y="${laneY}" width="${w}" height="${laneH}" fill="${getProcessColor(s.pid)}" stroke="#ffffff" stroke-width="0.7"/>${text}`;
  }).join("");
  const boundaries = [start, ...group.map(s => s.end)];
  const ticks = boundaries.map((t, i) => {
    const x = (t - start) / duration * width;
    const anchor = i === 0 ? "start" : i === boundaries.length - 1 ? "end" : "middle";
    return `<line x1="${x}" y1="${laneY + laneH}" x2="${x}" y2="${laneY + laneH + 5}" stroke="#66768b" stroke-width="1"/>
      <text x="${x}" y="${laneY + laneH + 18}" fill="#293a55" font-size="10" text-anchor="${anchor}">${t}</text>`;
  }).join("");
  return `<svg class="report-gantt-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Gantt timeline ${start} to ${end} milliseconds">
     <rect x="0" y="${laneY}" width="${width}" height="${laneH}" fill="#eef2f7" stroke="#a9b8cc" stroke-width="1"/>
     ${bars}${ticks}<text x="${width}" y="${height - 2}" fill="#65748a" font-size="9" text-anchor="end">ms</text>
  </svg>`;
}

function reportBarGroup(metric, title) {
  const max = Math.max(0.01, ...ALGO_NAMES.map(name => simulationResults.results[name].metrics[metric]));
  return `<div class="report-bar-panel"><h3>${title}</h3>${ALGO_NAMES.map(name => {
    const v = simulationResults.results[name].metrics[metric];
    return `<div class="report-bar-row"><strong>${name}</strong><div class="report-bar-track"><div class="report-bar-fill" style="width:${100 * v / max}%;background:${ALGO_COLORS[name]}"></div></div><span>${formatNum(v)} ms</span></div>`;
  }).join("")}</div>`;
}

function buildPrintReport() {
  if (!simulationResults) return;
  const results = simulationResults.results;
  const created = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  const meta = [
    ["Student", sessionProfile.name], ["Email", sessionProfile.email],
    ["Roll number", sessionProfile.roll], ["College / department", sessionProfile.college]
  ].filter(([, value]) => value);
  const metaHtml = meta.length ? `<div class="report-profile">${meta.map(([k,v]) => `<span><b>${k}:</b> ${escapeHtml(v)}</span>`).join("")}</div>` : "";
  const header = `<div class="report-titleband"><div><div class="report-brand">CoreLab <span>· SCHEDULING STUDIO</span></div>
    <h1>CPU Scheduling Simulation Report</h1><p>Uniprocessor environment · SJF · SRTF · HRRN · AASJF</p></div>
    <div class="report-generated">Generated<br><strong>${escapeHtml(created)}</strong></div></div>${metaHtml}`;
  const input = `<section class="report-section"><h2><span>01</span> Input Process Workload</h2>
    ${tableMarkup(["Process ID", "Arrival Time (ms)", "Burst Time (ms)"],
      lastExecutedInput.map(p => [p.id,p.arrival,p.burst]))}</section>`;
  const gantt = `<section class="report-section"><h2><span>02</span> Gantt Execution Timelines</h2>
    <p class="report-section-note">Each numbered boundary is a real CPU execution start/end time in milliseconds; closely spaced intervals are shown in consecutive scaled windows.</p>
    ${ALGO_NAMES.map(name => {
      const r = results[name], groups = groupGanttWindows(r.timeline, 680);
      return `<div class="report-gantt-card"><div class="report-gantt-heading"><strong>${name}</strong><span>Finish: ${r.metrics.makespan} ms · Context switches: ${r.metrics.switches}</span></div>
        ${groups.map((group,i) => `<div class="report-gantt-window">${groups.length > 1 ? `<div class="report-window-label">Window ${i+1}/${groups.length} · ${group[0].start}–${group[group.length-1].end} ms</div>` : ""}
          ${reportGanttSvg(group)}<p class="report-gantt-transcript">${group.map(s => `<span><b>${escapeHtml(s.pid)}</b> ${s.start}–${s.end} ms</span>`).join(" · ")}</p>
        </div>`).join("")}</div>`;
    }).join("")}</section>`;
  const comparisonDefs = [
    ["Average waiting (ms)", "avgWaiting", 2], ["Average turnaround (ms)","avgTurnaround",2],
    ["Average response (ms)","avgResponse",2], ["Maximum waiting (ms)","maxWaiting",0],
    ["Throughput (processes/ms)","throughput",4], ["CPU utilization (%)","utilization",2],
    ["Context switches","switches",0]
  ];
  const comparison = `<section class="report-section"><h2><span>03</span> Performance Comparison</h2>
    ${tableMarkup(["Metric",...ALGO_NAMES],comparisonDefs.map(([label,key,decimal]) =>
      [label,...ALGO_NAMES.map(a => formatNum(results[a].metrics[key],decimal))]))}</section>`;
  const detailHeaders = ["Process","Arrival (ms)","Burst (ms)","First start (ms)","Completion (ms)","Turnaround (ms)","Waiting (ms)","Response (ms)","Dispatch ratio"];
  const details = `<section class="report-section report-details"><h2><span>04</span> Per-Process Calculations</h2>
    ${ALGO_NAMES.map(name => `<div class="report-detail-group"><h3>${name}</h3>
      ${tableMarkup(detailHeaders, results[name].processes.map(p => [p.id,p.arrival,p.burst,p.firstStart,p.completion,p.turnaround,p.waiting,p.response,formatNum(p.dispatchRatio)]))}</div>`).join("")}</section>`;
  const bars = `<section class="report-section"><h2><span>05</span> Average Time Comparison</h2><div class="report-bars">
    ${reportBarGroup("avgWaiting","Average Waiting Time")}${reportBarGroup("avgTurnaround","Average Turnaround Time")}</div></section>`;
  const { alpha, guard } = simulationResults.settings;
  const aasjf = `<section class="report-section report-aasjf"><h2><span>06</span> Proposed Algorithm · AASJF</h2>
    <p>Aging-Aware Shortest Job First uses the priority rule <strong>P(i,t) = 1/B(i) + α × W(i,t)/B(i)</strong>. Aging factor: ${alpha}; waiting safeguard: ${guard} ms. Performance depends on the workload.</p></section>`;
  $("print-report").innerHTML = `${header}${input}${gantt}${comparison}${details}${bars}${aasjf}<div class="report-footnote">CoreLab Scheduling Studio · All durations are simulated milliseconds</div>`;
}

function previewPdfReport() {
  if (!simulationResults) return;
  buildPrintReport();
  // Chrome/Edge opens native Print Preview. "Save as PDF" downloads the report.
  showToast("Print Preview opened. Choose 'Save as PDF' as the destination.");
  window.print();
}

/* ─── Profile Dialog Controller (In-Memory Session Only) ─── */
function initProfileController() {
  const btnOpen = $("profile-btn");
  const overlay = $("profile-overlay");
  const btnClose = $("profile-close");
  const btnCancel = $("profile-cancel");
  const btnSave = $("profile-save");
  const inputPic = $("profile-pic-input");
  const btnChoosePic = $("profile-pic-choose");
  const previewBox = $("profile-pic-preview");
  const previewImg = $("profile-pic-img");
  const previewPlaceholder = $("profile-pic-placeholder");

  let draftPhotoUrl = null;

  btnOpen.addEventListener("click", () => {
    $("profile-name").value = sessionProfile.name;
    $("profile-email").value = sessionProfile.email;
    $("profile-roll").value = sessionProfile.roll;
    $("profile-college").value = sessionProfile.college;
    draftPhotoUrl = sessionProfile.photoDataUrl;

    if (draftPhotoUrl) {
      previewImg.src = draftPhotoUrl;
      previewImg.hidden = false;
      previewPlaceholder.hidden = true;
    } else {
      previewImg.hidden = true;
      previewPlaceholder.hidden = false;
    }
    overlay.hidden = false;
  });

  function closeDialog() {
    overlay.hidden = true;
  }

  btnClose.addEventListener("click", closeDialog);
  btnCancel.addEventListener("click", closeDialog);
  overlay.addEventListener("click", e => {
    if (e.target === overlay) closeDialog();
  });

  btnChoosePic.addEventListener("click", () => inputPic.click());
  previewBox.addEventListener("click", () => inputPic.click());

  inputPic.addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Please select a valid image file.", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      draftPhotoUrl = ev.target.result;
      previewImg.src = draftPhotoUrl;
      previewImg.hidden = false;
      previewPlaceholder.hidden = true;
    };
    reader.readAsDataURL(file);
    inputPic.value = "";
  });

  btnSave.addEventListener("click", () => {
    sessionProfile.name = $("profile-name").value.trim();
    sessionProfile.email = $("profile-email").value.trim();
    sessionProfile.roll = $("profile-roll").value.trim();
    sessionProfile.college = $("profile-college").value.trim();
    sessionProfile.photoDataUrl = draftPhotoUrl;

    updateProfileAvatarIcon();
    closeDialog();
    showToast("Profile updated for this session.");
  });
}

function updateProfileAvatarIcon() {
  const avatarEl = $("profile-avatar");

  if (sessionProfile.photoDataUrl) {
    avatarEl.outerHTML = `<img id="profile-avatar" class="profile-avatar-img" src="${sessionProfile.photoDataUrl}" alt="Profile avatar" />`;
  } else if (sessionProfile.name) {
    const initials = sessionProfile.name
      .split(" ")
      .map(w => w[0])
      .filter(Boolean)
      .join("")
      .toUpperCase()
      .slice(0, 2);

    const cur = $("profile-avatar");
    if (cur.tagName === "IMG") {
      cur.outerHTML = `<span id="profile-avatar" class="profile-avatar-placeholder has-initials">${escapeHtml(initials)}</span>`;
    } else {
      cur.classList.add("has-initials");
      cur.textContent = initials;
    }
  }
}

/* ─── Application Bootstrap ─── */
function initCoreLab() {
  // 1. Populate presets dropdown
  const select = $("select-preset");
  select.innerHTML = PRESETS.map((p, i) => `<option value="${i}">${escapeHtml(p.name)}</option>`).join("");
  select.value = "0";
  $("preset-description-text").textContent = PRESETS[0].description;
  select.addEventListener("change", () => {
    $("preset-description-text").textContent = PRESETS[Number(select.value)].description;
  });

  // 2. Initial table render
  renderWorkloadTable();

  // 3. Workload table events
  $("workload-tbody").addEventListener("input", e => {
    const field = e.target.dataset.field;
    const rowIdx = Number(e.target.dataset.row);
    if (!field || !state.processes[rowIdx]) return;
    state.processes[rowIdx][field] = e.target.value;
    updateSummaryCards();
  });

  $("workload-tbody").addEventListener("click", e => {
    const btn = e.target.closest("[data-remove]");
    if (!btn) return;
    const rowIdx = Number(btn.dataset.remove);
    state.processes.splice(rowIdx, 1);
    renderWorkloadTable();
  });

  // 4. Add row
  $("btn-add-row").addEventListener("click", () => {
    if (state.processes.length >= 100) {
      showToast("Maximum limit of 100 processes reached.", true);
      return;
    }
    let nextNum = state.processes.length + 1;
    while (state.processes.some(p => p.id.toLowerCase() === `p${nextNum}`)) {
      nextNum++;
    }
    state.processes.push({ id: `P${nextNum}`, arrival: 0, burst: 4 });
    renderWorkloadTable();

    const lastInput = $("workload-tbody").querySelector("tr:last-child .input-pid");
    lastInput?.focus();
    lastInput?.select();
  });

  // 5. Random row
  $("btn-random-row").addEventListener("click", () => {
    if (state.processes.length >= 100) {
      showToast("Maximum limit of 100 processes reached.", true);
      return;
    }
    let nextNum = state.processes.length + 1;
    while (state.processes.some(p => p.id.toLowerCase() === `p${nextNum}`)) {
      nextNum++;
    }
    const randArrival = Math.floor(Math.random() * 12);
    const randBurst = 1 + Math.floor(Math.random() * 14);
    state.processes.push({ id: `P${nextNum}`, arrival: randArrival, burst: randBurst });
    renderWorkloadTable();
    showToast(`Added process P${nextNum} with arrival ${randArrival} ms and burst ${randBurst} ms.`);
  });

  // 6. Clear table
  $("btn-clear-table").addEventListener("click", () => {
    state.processes = [];
    renderWorkloadTable();
    showToast("Process table cleared.");
  });

  // 7. Load sample button
  $("btn-load-sample").addEventListener("click", () => {
    loadPresetWorkload(Number(select.value));
  });

  // 8. File import
  $("btn-import-file").addEventListener("click", () => $("input-file").click());
  $("input-file").addEventListener("change", e => handleFileImport(e.target.files[0]));
  $("btn-download-csv-template").addEventListener("click", downloadCsvTemplate);

  // 9. Run simulation
  $("btn-run-simulation").addEventListener("click", executeSimulation);

  // 10. New simulation (State B -> State A)
  $("btn-new-simulation").addEventListener("click", transitionToStateA);

  // 11. Download dropdown menu
  const btnToggleDl = $("btn-download-report-toggle");
  const menuDl = $("download-dropdown-menu");

  btnToggleDl.addEventListener("click", () => {
    menuDl.hidden = !menuDl.hidden;
  });

  document.addEventListener("click", e => {
    if (!btnToggleDl.contains(e.target) && !menuDl.contains(e.target)) {
      menuDl.hidden = true;
    }
  });

  $("btn-export-pdf").addEventListener("click", () => {
    menuDl.hidden = true;
    previewPdfReport();
  });

  $("btn-export-csv").addEventListener("click", () => {
    menuDl.hidden = true;
    exportCsvData();
  });

  // 12. Detail algorithm tabs
  $("detail-algo-tabs").addEventListener("click", e => {
    const tab = e.target.closest(".algo-tab");
    if (tab) {
      selectedDetailAlgo = tab.dataset.algo;
      renderPerProcessCalculations();
    }
  });

  // 13. Profile dialog initialization
  initProfileController();
}

document.addEventListener("DOMContentLoaded", initCoreLab);
