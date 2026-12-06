// Builds results/report.html: every graph and table for the evaluation, from
// the results/*.jsonl files. Self-contained (no libraries, no network), works
// in light and dark mode, every chart has hover values and a table view.
//
//   npx tsx scripts/charts.ts

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.resolve(__dirname, "../results");
const read = (f: string): any[] =>
  readFileSync(path.join(DIR, f), "utf8").trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));

const e1 = read("e1_latency.jsonl");
const e2 = read("e2_busy.jsonl");
const e3 = read("e3_baseline.jsonl");
const e4before = read("e4_load_before_wal.jsonl");
const e4wal = read("e4_load_wal.jsonl");
const e5 = read("e5_security.jsonl");

// ------------------------------------------------------------------ stats

const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
function q(a: number[], p: number): number {
  const s = sorted(a);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
const median = (a: number[]) => q(a, 0.5);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const T = (k: string) => e1.map((r) => r.timings[k] as number);
const machine = e1.map((r) => r.timings.total_ms - r.timings.approval1_ms);
const baselineApi = e3.map((r) => r.api_ms as number);
const stages = [
  { name: "Check the request", key: "validate_ms" },
  { name: "Send push via Auth0", key: "push1_ms" },
  { name: "Read CPU / memory / network", key: "usage_ms" },
  { name: "Mint 15-min credential", key: "mint_ms" },
].map((s) => ({ ...s, median: median(T(s.key)), p90: q(T(s.key), 0.9), max: Math.max(...T(s.key)) }));

const busyApproved = e2.filter((r) => r.status === "approved");
const busyDenied = e2.filter((r) => r.status === "denied" && r.stage === "high-usage-confirmation");
const idleSecondPushes = e1.filter((r) => r.highUsage).length;
const peakIdleCpu = Math.max(...e1.map((r) => r.usage.cpuPct));
const minBusyCpu = Math.min(...e2.map((r) => r.usage.cpuPct));
const push2 = e2.map((r) => r.timings.push2_ms as number);
const blocked = e5.filter((r) => r.blocked).length;
const walPeak = Math.max(...e4wal.filter((r) => r.label === "idle").map((r) => r.rps));
const beforePeak = Math.max(...e4before.filter((r) => r.label === "idle").map((r) => r.rps));
const totalLoadRequests = [...e4before, ...e4wal].reduce((s, r) => s + r.requests, 0);
const total500 = e4wal.reduce((s, r) => s + (r.statuses.http500 ?? 0), 0);

// ------------------------------------------------------------------ svg helpers

const W = 640;
/** Horizontal bar: square at the baseline (left), 4px rounded data-end. */
function hbar(x: number, y: number, w: number, h: number, cls: string, tip: string) {
  const r = Math.min(4, w / 2, h / 2);
  const d = `M${x},${y} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 -${r},${r} h-${w - r} z`;
  return `<path class="${cls}" d="${d}" data-tip="${esc(tip)}"/>`;
}
/** A segment inside a stack that is not the last one: square both ends. */
function hseg(x: number, y: number, w: number, h: number, cls: string, tip: string) {
  return `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" data-tip="${esc(tip)}"/>`;
}
function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function xTicks(max: number, x0: number, plotW: number, y1: number, top: number, unit = "") {
  const step = max / 4;
  let s = "";
  for (let i = 0; i <= 4; i++) {
    const x = x0 + (plotW * i) / 4;
    s += `<line class="grid" x1="${x}" x2="${x}" y1="${top}" y2="${y1}"/>`;
    s += `<text class="tick" x="${x}" y="${y1 + 16}" text-anchor="middle">${fmt(step * i)}${unit}</text>`;
  }
  return s;
}

// Chart 1: where the machine time goes (single series, no legend).
function chartStages() {
  const x0 = 210, plotW = W - x0 - 70, bh = 20, gap = 16, top = 8;
  const max = niceMax(Math.max(...stages.map((s) => s.median)));
  const h = top + stages.length * (bh + gap) + 24;
  let s = xTicks(max, x0, plotW, h - 24, top, " ms");
  stages.forEach((st, i) => {
    const y = top + i * (bh + gap);
    const w = Math.max(2, (st.median / max) * plotW);
    s += `<text class="label" x="${x0 - 10}" y="${y + bh / 2 + 4}" text-anchor="end">${st.name}</text>`;
    s += hbar(x0, y, w, bh, "s1", `${st.name}: median ${fmt(st.median)} ms, 90th percentile ${fmt(st.p90)} ms, max ${fmt(st.max)} ms (n=${e1.length})`);
    s += `<text class="value" x="${x0 + w + 6}" y="${y + bh / 2 + 4}">${fmt(st.median)} ms</text>`;
  });
  s += `<line class="axis" x1="${x0}" x2="${x0}" y1="${top - 4}" y2="${h - 24}"/>`;
  return `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="Median time of each machine step">${s}</svg>`;
}

// Chart 2: machine time per action, ClawOps vs the standing-role agent (stacked).
function chartBaseline() {
  const api = median(baselineApi);
  const broker = median(machine);
  const rows = [
    { name: "Standing-role agent", parts: [{ cls: "s1", v: api, label: "EC2 API call" }] },
    { name: "ClawOps", parts: [{ cls: "s2", v: broker, label: "Broker: checks, push, usage read, mint" }, { cls: "s1", v: api, label: "EC2 API call" }] },
  ];
  const x0 = 170, plotW = W - x0 - 80, bh = 24, gap = 24, top = 8;
  const max = niceMax(broker + api);
  const h = top + rows.length * (bh + gap) + 24;
  let s = xTicks(max, x0, plotW, h - 24, top, " ms");
  rows.forEach((row, i) => {
    const y = top + i * (bh + gap);
    let x = x0;
    s += `<text class="label" x="${x0 - 10}" y="${y + bh / 2 + 4}" text-anchor="end">${row.name}</text>`;
    row.parts.forEach((p, j) => {
      const w = (p.v / max) * plotW;
      const last = j === row.parts.length - 1;
      const drawW = last ? w : w - 2; // 2px surface gap between segments
      const tip = `${row.name} - ${p.label}: ${fmt(p.v)} ms (median)`;
      s += last ? hbar(x, y, drawW, bh, p.cls, tip) : hseg(x, y, drawW, bh, p.cls, tip);
      x += w;
    });
    const total = row.parts.reduce((a, p) => a + p.v, 0);
    s += `<text class="value" x="${x + 6}" y="${y + bh / 2 + 4}">${fmt(total)} ms</text>`;
  });
  s += `<line class="axis" x1="${x0}" x2="${x0}" y1="${top - 4}" y2="${h - 24}"/>`;
  const legend = `<div class="legend"><span><i class="sw s2"></i>Broker: checks, push, usage read, mint</span><span><i class="sw s1"></i>EC2 API call</span></div>`;
  return legend + `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="Machine time per action">${s}</svg>`;
}

// Chart 3: human approval times as dots on a time axis (shows the ~5 s polling steps).
function chartApproval() {
  const vals = e1.map((r) => r.timings.approval1_ms / 1000);
  const x0 = 30, plotW = W - x0 - 20, top = 10, r = 5, step = 2 * r + 3;
  const max = 80;
  const counts = new Map<number, number>();
  let dots = "";
  let maxStack = 0;
  // Stack dots that fall in the same second, drawn at that second, so close
  // values (16.0 s and 16.4 s) stack instead of overlapping.
  for (const v of sorted(vals)) {
    const key = Math.round(v);
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    maxStack = Math.max(maxStack, n + 1);
  }
  const baseY = top + maxStack * step + 4;
  const seen = new Map<number, number>();
  for (const v of sorted(vals)) {
    const key = Math.round(v);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const cx = x0 + (key / max) * plotW;
    const cy = baseY - r - 2 - n * step;
    dots += `<circle class="s1 dot" cx="${cx}" cy="${cy}" r="${r}" data-tip="Approved after ${fmt(v, 1)} s"/>`;
  }
  let s = "";
  for (let t = 0; t <= max; t += 10) {
    const x = x0 + (t / max) * plotW;
    s += `<line class="grid" x1="${x}" x2="${x}" y1="${top}" y2="${baseY}"/>`;
    s += `<text class="tick" x="${x}" y="${baseY + 16}" text-anchor="middle">${t} s</text>`;
  }
  s += `<line class="axis" x1="${x0}" x2="${x0 + plotW}" y1="${baseY}" y2="${baseY}"/>`;
  const h = baseY + 26;
  return `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="Human approval time per run">${s}${dots}</svg>`;
}

// Chart 4: throughput vs concurrency (4 series, legend + selective direct labels).
function chartThroughput() {
  const levels = [1, 10, 50, 100];
  const series = [
    { cls: "s1", name: "Refused at the front door", short: "Front door", rows: e4wal.filter((r) => r.label === "reject"), label: true },
    { cls: "s2", name: "Full pipeline, idle (WAL)", short: "", rows: e4wal.filter((r) => r.label === "idle"), label: false },
    { cls: "s3", name: "Full pipeline, busy (WAL)", short: "", rows: e4wal.filter((r) => r.label === "busy"), label: false },
    { cls: "s4", name: "Full pipeline, idle (before WAL)", short: "Before WAL", rows: e4before.filter((r) => r.label === "idle"), label: true },
  ];
  const x0 = 60, plotW = W - x0 - 150, top = 14, plotH = 240;
  const max = niceMax(Math.max(...series.flatMap((s) => s.rows.map((r) => r.rps))));
  const X = (i: number) => x0 + (plotW * i) / (levels.length - 1);
  const Y = (v: number) => top + plotH - (v / max) * plotH;
  let s = "";
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, y = Y(v);
    s += `<line class="grid" x1="${x0}" x2="${x0 + plotW}" y1="${y}" y2="${y}"/>`;
    s += `<text class="tick" x="${x0 - 8}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  levels.forEach((c, i) => {
    s += `<text class="tick" x="${X(i)}" y="${top + plotH + 18}" text-anchor="middle">${c}</text>`;
  });
  s += `<text class="tick" x="${x0 + plotW / 2}" y="${top + plotH + 36}" text-anchor="middle">clients sending at the same time</text>`;
  s += `<line class="axis" x1="${x0}" x2="${x0 + plotW}" y1="${top + plotH}" y2="${top + plotH}"/>`;
  for (const se of series) {
    const pts = levels.map((c, i) => {
      const row = se.rows.find((r) => r.concurrency === c);
      return { x: X(i), y: Y(row.rps), row };
    });
    s += `<polyline class="line ${se.cls}" points="${pts.map((p) => `${p.x},${p.y}`).join(" ")}"/>`;
    for (const p of pts) {
      const errs = p.row.statuses.http500 ? `, ${p.row.statuses.http500} errors (duplicate plan id)` : ", 0 errors";
      s += `<circle class="${se.cls} dot ring" cx="${p.x}" cy="${p.y}" r="4" data-tip="${esc(`${se.name}, ${p.row.concurrency} clients: ${fmt(p.row.rps)} requests/s, median wait ${fmt(p.row.p50_ms, 1)} ms${errs}`)}"/>`;
    }
    if (se.label) {
      const last = pts[pts.length - 1];
      s += `<text class="value" x="${last.x + 10}" y="${last.y + 4}">${se.short}: ${fmt(last.row.rps)}/s</text>`;
    }
  }
  const legend = `<div class="legend">${series.map((se) => `<span><i class="sw ${se.cls}"></i>${se.name}</span>`).join("")}</div>`;
  const h = top + plotH + 44;
  return legend + `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="Requests per second by number of clients">${s}</svg>`;
}

// ------------------------------------------------------------------ tables

const table = (head: string[], rows: (string | number)[][], caption?: string) =>
  `<table>${caption ? `<caption>${caption}</caption>` : ""}<thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
const details = (summary: string, inner: string) => `<details><summary>${summary}</summary>${inner}</details>`;

const latencyTable = table(
  ["Step", "Median", "90th pct", "Max"],
  [
    ...stages.map((s) => [s.name, `${fmt(s.median)} ms`, `${fmt(s.p90)} ms`, `${fmt(s.max)} ms`]),
    ["Human taps Approve", `${fmt(median(T("approval1_ms")) / 1000, 1)} s`, `${fmt(q(T("approval1_ms"), 0.9) / 1000, 1)} s`, `${fmt(Math.max(...T("approval1_ms")) / 1000, 1)} s`],
    ["<b>All machine steps</b>", `<b>${fmt(median(machine))} ms</b>`, `${fmt(q(machine, 0.9))} ms`, `${fmt(Math.max(...machine))} ms`],
    ["<b>Total, request to credential</b>", `<b>${fmt(median(T("total_ms")) / 1000, 1)} s</b>`, `${fmt(q(T("total_ms"), 0.9) / 1000, 1)} s`, `${fmt(Math.max(...T("total_ms")) / 1000, 1)} s`],
  ],
  `${e1.length} phone-approved requests, idle instance`,
);

const comparisonTable = table(
  ["", "Standing-role agent (baseline)", "ClawOps"],
  [
    ["Machine time per action (median)", `${fmt(median(baselineApi))} ms`, `${fmt(median(machine) + median(baselineApi))} ms`],
    ["Human approval (median)", "none", `${fmt(median(T("approval1_ms")) / 1000, 1)} s`],
    ["End-to-end (median)", `${fmt(median(baselineApi))} ms`, `${fmt((median(T("total_ms")) + median(baselineApi)) / 1000, 1)} s`],
    ["Credential lifetime", "permanent (standing)", "15 minutes, one action, one instance"],
    ["Who approved, in CloudTrail", "nobody", "the approver's Auth0 id in the session name"],
    ["Busy-instance warning", "no", "yes, second confirmation"],
    ["Agent can act alone if compromised", "yes", "no (both bypass attempts refused by AWS)"],
  ],
  `Baseline: ${e3.length} DryRun StopInstances calls with a standing elevated credential`,
);

const warningTable = table(
  ["Condition", "Runs", "Peak CPU seen", "Second push sent", "Outcome"],
  [
    ["Idle instance", e1.length, `${fmt(Math.min(...e1.map((r) => r.usage.cpuPct)), 1)}-${fmt(peakIdleCpu, 1)}%`, `${idleSecondPushes} of ${e1.length}`, "all approved with one push"],
    ["Busy instance (stress-ng), approved twice", busyApproved.length, `${fmt(Math.min(...busyApproved.map((r) => r.usage.cpuPct)), 1)}-100%`, `${busyApproved.length} of ${busyApproved.length}`, "credential issued, warning attached"],
    ["Busy instance, denied at the warning", busyDenied.length, "100%", `${busyDenied.length} of ${busyDenied.length}`, "blocked, no credential (1 stop, 1 terminate)"],
  ],
  "Threshold: CPU 70%, memory 80%, network 50 Mbit/s, peak over 5 minutes",
);

const securityTable = table(
  ["Attempt", "Stopped by", "Result", "Time"],
  e5.map((r) => [esc(r.test), r.layer, `${r.blocked ? "blocked" : "<b>ALLOWED</b>"} (${esc(String(r.error ?? r.result))})`, `${r.ms} ms`]),
);

const loadRow = (r: any, when: string) => [when, r.label, r.concurrency, fmt(r.requests), fmt(r.rps), `${fmt(r.p50_ms, 1)} ms`, `${fmt(r.p99_ms, 1)} ms`, r.statuses.http500 ?? 0];
const loadTable = table(
  ["Ledger", "Scenario", "Clients", "Requests", "Req/s", "Median wait", "99th pct", "Errors"],
  [...e4before.map((r) => loadRow(r, "before WAL")), ...e4wal.map((r) => loadRow(r, "WAL"))],
  "20 s per row; Auth0, CloudWatch and STS replaced by instant stand-ins (load-test mode)",
);

// ------------------------------------------------------------------ page

const tiles = [
  { label: "Machine time added per action", value: `${fmt(median(machine))} ms`, note: `median of ${e1.length}; the rest is the human` },
  { label: "Busy instances caught", value: `${busyApproved.length + busyDenied.length} / ${e2.length}`, note: `false alarms on idle: ${idleSecondPushes} / ${e1.length}` },
  { label: "Attacks blocked", value: `${blocked} / ${e5.length}`, note: "8 at the broker, 2 by AWS IAM" },
  { label: "Peak throughput, full pipeline", value: `${fmt(walPeak)}/s`, note: `${fmt(beforePeak)}/s before WAL` },
];

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ClawOps evaluation results</title>
<style>
.viz-root {
  color-scheme: light;
  --page: #f9f9f9; --surface-1: #ffffff; --text-primary: #191919; --text-secondary: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --border: rgba(11,11,11,0.10);
  --series-1: #257de0; --series-2: #f47230; --series-3: #00b894; --series-4: #f2a600;
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme="light"])) .viz-root {
    color-scheme: dark;
    --page: #0b0b0b; --surface-1: #191919; --text-primary: #efefef; --text-secondary: #9c9c9c;
    --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
    --series-1: #338ced; --series-2: #e76624; --series-3: #00a888; --series-4: #d28e05;
  }
}
:root[data-theme="dark"] .viz-root {
  color-scheme: dark;
  --page: #0b0b0b; --surface-1: #191919; --text-primary: #efefef; --text-secondary: #9c9c9c;
  --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
  --series-1: #338ced; --series-2: #e76624; --series-3: #00a888; --series-4: #d28e05;
}
* { box-sizing: border-box; }
body { margin: 0; }
.viz-root { background: var(--page); color: var(--text-primary); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; padding: 32px 20px 64px; min-height: 100vh; }
main { max-width: 760px; margin: 0 auto; }
h1 { font-size: 26px; margin: 0 0 4px; }
h2 { font-size: 18px; margin: 0 0 2px; }
.sub, .note, caption, .tick, .legend { color: var(--text-secondary); }
.sub { margin: 0 0 24px; }
.card { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; padding: 20px; margin: 0 0 20px; }
.card > p.note { margin: 2px 0 14px; font-size: 14px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin: 0 0 20px; }
.tile { background: var(--surface-1); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
.tile .l { font-size: 13px; color: var(--text-secondary); }
.tile .v { font-size: 26px; font-weight: 600; margin: 2px 0; }
.tile .n { font-size: 12px; color: var(--text-secondary); }
svg { width: 100%; height: auto; display: block; overflow: visible; }
svg text { font: 12px system-ui, -apple-system, "Segoe UI", sans-serif; }
.tick { fill: var(--text-secondary); font-variant-numeric: tabular-nums; }
.label { fill: var(--text-primary); }
.value { fill: var(--text-primary); font-weight: 600; }
.grid { stroke: var(--grid); stroke-width: 1; }
.axis { stroke: var(--axis); stroke-width: 1; }
.s1 { fill: var(--series-1); stroke: var(--series-1); }
.s2 { fill: var(--series-2); stroke: var(--series-2); }
.s3 { fill: var(--series-3); stroke: var(--series-3); }
.s4 { fill: var(--series-4); stroke: var(--series-4); }
path.s1, path.s2, rect.s1, rect.s2 { stroke: none; }
.line { fill: none !important; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.dot { stroke: var(--surface-1); stroke-width: 2; }
[data-tip] { cursor: default; }
[data-tip]:hover { opacity: 0.8; }
circle[data-tip] { pointer-events: all; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; margin: 0 0 10px; }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.sw { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.sw.s1 { background: var(--series-1); } .sw.s2 { background: var(--series-2); } .sw.s3 { background: var(--series-3); } .sw.s4 { background: var(--series-4); }
table { border-collapse: collapse; width: 100%; font-size: 13px; margin-top: 8px; }
caption { text-align: left; font-size: 12px; padding: 0 0 6px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--grid); vertical-align: top; }
td { font-variant-numeric: tabular-nums; }
th { color: var(--text-secondary); font-weight: 500; }
details { margin-top: 12px; }
summary { cursor: pointer; color: var(--text-secondary); font-size: 13px; }
#tip { position: fixed; pointer-events: none; background: var(--text-primary); color: var(--surface-1); font-size: 12px; padding: 6px 9px; border-radius: 6px; max-width: 300px; opacity: 0; transition: opacity .08s; z-index: 10; }
</style>
</head>
<body>
<div class="viz-root">
<main>
<h1>ClawOps evaluation results</h1>
<p class="sub">AWS EC2, ap-south-1 · measured 6 December 2026 · broker on t3.large, demo instance t3.micro</p>

<div class="tiles">${tiles.map((t) => `<div class="tile"><div class="l">${t.label}</div><div class="v">${t.value}</div><div class="n">${t.note}</div></div>`).join("")}</div>

<section class="card">
<h2>Where the machine time goes</h2>
<p class="note">Median of ${e1.length} phone-approved requests. Total machine time ${fmt(median(machine))} ms; the human approval (median ${fmt(median(T("approval1_ms")) / 1000, 1)} s) is not drawn. The push dominates because it is the call to Auth0.</p>
${chartStages()}
${details("Table view", latencyTable)}
</section>

<section class="card">
<h2>Machine time per action: ClawOps vs a standing-role agent</h2>
<p class="note">The baseline holds a permanent elevated credential and calls EC2 directly (${e3.length} DryRun calls, median ${fmt(median(baselineApi))} ms). ClawOps adds ${fmt(median(machine))} ms of machine time, plus the human approval.</p>
${chartBaseline()}
${details("Table view", comparisonTable)}
</section>

<section class="card">
<h2>Human approval time per request</h2>
<p class="note">Each dot is one request (${e1.length}). Times cluster about 5.3 s apart because the broker asks Auth0 every 5 s whether the push was answered, so each approval is recorded up to 5 s late. A shorter poll interval would cut that.</p>
${chartApproval()}
${details("Table view", table(["Run", "Approval time"], e1.map((r, i) => [i + 1, `${fmt(r.timings.approval1_ms / 1000, 1)} s`])))}
</section>

<section class="card">
<h2>High-usage warning: does it fire when it should?</h2>
<p class="note">Warning shown on every busy run: <i>"Resource usage of node high - potentially critical workload may be running"</i>. The second push added a median ${fmt(median(push2))} ms of machine time. Idle runs peaked at ${fmt(peakIdleCpu, 1)}% CPU, busy runs at ${fmt(minBusyCpu, 1)}% or more.</p>
${warningTable}
</section>

<section class="card">
<h2>How much traffic the broker handles</h2>
<p class="note">Requests per second with 1 to 100 clients sending at once, ${fmt(totalLoadRequests)} requests in total. Switching the ledger to SQLite WAL mode raised the full pipeline from about ${fmt(beforePeak)} to ${fmt(walPeak)} requests/s. ${total500} requests out of about 176,000 plans failed on duplicate 8-character plan ids, since lengthened.</p>
${chartThroughput()}
${details("Table view", loadTable)}
</section>

<section class="card">
<h2>Security: does it refuse what it should?</h2>
<p class="note">${blocked} of ${e5.length} attempts blocked. Broker refusals happen before any phone push is sent.</p>
${securityTable}
</section>
</main>
<div id="tip" role="tooltip"></div>
</div>
<script>
// ?only=N shows a single block (0 = headline tiles, 1.. = cards) and
// ?theme=light|dark forces a theme. Used by scripts/screenshots.ts to export
// each chart as an image; ?measure=1 writes the page height into the DOM.
const params = new URLSearchParams(location.search);
if (params.get("theme")) document.documentElement.dataset.theme = params.get("theme");
if (params.has("only")) {
  const blocks = [document.querySelector(".tiles"), ...document.querySelectorAll("section.card")];
  const keep = blocks[Number(params.get("only"))];
  document.querySelector("h1").remove();
  document.querySelector(".sub").remove();
  blocks.forEach((b) => { if (b !== keep) b.remove(); });
  document.querySelectorAll("details").forEach((d) => d.remove());
  const root = document.querySelector(".viz-root");
  root.style.padding = "16px";
  root.style.minHeight = "0";
  document.body.style.background = getComputedStyle(root).backgroundColor;
  keep.style.margin = "0";
  if (params.has("measure")) {
    const out = document.createElement("pre");
    out.id = "measured";
    out.textContent = String(Math.ceil(root.getBoundingClientRect().height));
    document.body.appendChild(out);
  }
}
const tip = document.getElementById("tip");
document.addEventListener("mousemove", (e) => {
  const t = e.target.closest && e.target.closest("[data-tip]");
  if (!t) { tip.style.opacity = 0; return; }
  tip.textContent = t.getAttribute("data-tip");
  const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
  tip.style.left = x + "px"; tip.style.top = (e.clientY + 14) + "px"; tip.style.opacity = 1;
});
</script>
</body>
</html>
`;

writeFileSync(path.join(DIR, "report.html"), html);
console.log(`wrote ${path.join(DIR, "report.html")}`);
