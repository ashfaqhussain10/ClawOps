// Closed-loop load generator for the broker (no dependencies).
//
// N workers each send a request, wait for the answer, and send the next one,
// for a fixed duration. Prints one JSON line with throughput and latency
// percentiles. Used by scripts/loadtest.sh.
//
//   npx tsx scripts/loadgen.ts <url> <concurrency> <seconds> <label> '<json body>'

import http from "node:http";

const [url, concArg, secArg, label, body] = process.argv.slice(2);
if (!url || !concArg || !secArg || !label || !body) {
  console.error("usage: loadgen.ts <url> <concurrency> <seconds> <label> '<json body>'");
  process.exit(1);
}
const concurrency = Number(concArg);
const seconds = Number(secArg);
const payload = Buffer.from(body, "utf8");
const target = new URL(url);
const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });

const latencies: number[] = [];
const statuses: Record<string, number> = {};
let errors = 0;

function once(): Promise<void> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const req = http.request(
      target,
      {
        method: "POST",
        agent,
        headers: { "Content-Type": "application/json", "Content-Length": payload.length },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          latencies.push(performance.now() - t0);
          let status = `http${res.statusCode}`;
          try {
            status = JSON.parse(Buffer.concat(chunks).toString("utf8")).status ?? status;
          } catch {
            /* keep the HTTP code */
          }
          statuses[status] = (statuses[status] ?? 0) + 1;
          resolve();
        });
      },
    );
    req.on("error", () => {
      errors++;
      resolve();
    });
    req.end(payload);
  });
}

async function worker(deadline: number) {
  while (performance.now() < deadline) await once();
}

async function main() {
  const start = performance.now();
  const deadline = start + seconds * 1000;
  await Promise.all(Array.from({ length: concurrency }, () => worker(deadline)));
  const elapsed = (performance.now() - start) / 1000;
  agent.destroy();

  const sorted = [...latencies].sort((a, b) => a - b);
  const pct = (p: number) =>
    sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] * 10) / 10 : null;

  console.log(
    JSON.stringify({
      label,
      concurrency,
      duration_s: Math.round(elapsed * 10) / 10,
      requests: latencies.length,
      errors,
      statuses,
      rps: Math.round((latencies.length / elapsed) * 10) / 10,
      p50_ms: pct(0.5),
      p90_ms: pct(0.9),
      p99_ms: pct(0.99),
      max_ms: sorted.length ? Math.round(sorted[sorted.length - 1] * 10) / 10 : null,
    }),
  );
}

main();
