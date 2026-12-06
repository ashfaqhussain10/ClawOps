// Exports each block of results/report.html as a PNG in results/charts/,
// for the README and the slides. Uses headless Microsoft Edge or Chrome
// (no extra packages): first measures the block's height, then screenshots
// it at exactly that size, at 2x for sharp images.
//
//   npx tsx scripts/charts.ts && npx tsx scripts/screenshots.ts

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BROWSERS = [
  process.env.BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean) as string[];
const browser = BROWSERS.find((b) => existsSync(b));
if (!browser) throw new Error("no Edge or Chrome found; set BROWSER=/path/to/browser");

const report = path.resolve(__dirname, "../results/report.html");
const outDir = path.resolve(__dirname, "../results/charts");
mkdirSync(outDir, { recursive: true });

const WIDTH = 800;
const NAMES = [
  "0-headline-numbers",
  "1-machine-time-breakdown",
  "2-clawops-vs-baseline",
  "3-approval-times",
  "4-high-usage-warning",
  "5-throughput",
  "6-security",
];

// A throwaway profile so the run never touches the user's browser profile.
const profile = mkdtempSync(path.join(os.tmpdir(), "clawops-shots-"));
const base = ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${profile}`, "--run-all-compositor-stages-before-draw", "--virtual-time-budget=2000"];

try {
  NAMES.forEach((name, i) => {
    const url = (extra: string) => `${pathToFileURL(report).href}?only=${i}&theme=light${extra}`;
    const dom = execFileSync(browser, [...base, `--window-size=${WIDTH},2000`, "--dump-dom", url("&measure=1")], { encoding: "utf8" });
    const height = Number(/<pre id="measured">(\d+)<\/pre>/.exec(dom)?.[1]);
    if (!height) throw new Error(`could not measure block ${i}`);
    const file = path.join(outDir, `${name}.png`);
    execFileSync(browser, [...base, `--window-size=${WIDTH},${height}`, "--force-device-scale-factor=2", `--screenshot=${file}`, url("")], { stdio: "ignore" });
    console.log(`${file}  (${WIDTH}x${height})`);
  });
} finally {
  rmSync(profile, { recursive: true, force: true });
}
