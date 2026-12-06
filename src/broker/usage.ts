// Resource-usage guard: decides whether a destructive action needs a second,
// explicit confirmation because the instance looks busy.
//
// An instance can be on the allowlist and still be running something that
// matters right now. If CPU, memory or network usage is above a threshold,
// the approver is warned ("potentially critical workload may be running")
// and asked to confirm a second time before any credential is minted.
//
// This file holds only the decision logic, with no AWS calls, so it can be unit
// tested. Reading the numbers from CloudWatch lives in ./metrics.ts.

/** Actions that interrupt whatever is running on the instance. */
export const GUARDED_ACTIONS: ReadonlySet<string> = new Set([
  "ec2:StopInstances",
  "ec2:TerminateInstances",
  "ec2:RebootInstances",
]);

/** Peak readings over the look-back window. `null` means no data. */
export interface Usage {
  cpuPct: number | null;
  memPct: number | null;
  netMbps: number | null;
  windowMinutes: number;
  /** Set when CloudWatch could not be read at all. */
  readError?: string;
}

export interface Thresholds {
  cpuPct: number;
  memPct: number;
  netMbps: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = { cpuPct: 70, memPct: 80, netMbps: 50 };

export interface Assessment {
  /** True means: warn the approver and require a second confirmation. */
  high: boolean;
  /** Human-readable reasons, e.g. "CPU 92% (limit 70%)". */
  reasons: string[];
  /** Metrics with no data. Reported, but on their own they do not trigger. */
  unknown: string[];
}

/** USAGE_CPU_PCT, USAGE_MEM_PCT, USAGE_NET_MBPS override the defaults. */
export function thresholdsFromEnv(env: NodeJS.ProcessEnv = process.env): Thresholds {
  return {
    cpuPct: positiveNumber(env.USAGE_CPU_PCT, DEFAULT_THRESHOLDS.cpuPct),
    memPct: positiveNumber(env.USAGE_MEM_PCT, DEFAULT_THRESHOLDS.memPct),
    netMbps: positiveNumber(env.USAGE_NET_MBPS, DEFAULT_THRESHOLDS.netMbps),
  };
}

export function assessUsage(usage: Usage, t: Thresholds): Assessment {
  // Fail safe: if we could not look, we cannot say it is idle.
  if (usage.readError) {
    return {
      high: true,
      reasons: [`resource usage could not be verified (${usage.readError})`],
      unknown: ["cpu", "memory", "network"],
    };
  }

  const reasons: string[] = [];
  const unknown: string[] = [];

  check(usage.cpuPct, t.cpuPct, "cpu", (v) => `CPU ${round(v)}% (limit ${t.cpuPct}%)`);
  check(usage.memPct, t.memPct, "memory", (v) => `memory ${round(v)}% (limit ${t.memPct}%)`);
  check(usage.netMbps, t.netMbps, "network", (v) => `network ${round(v)} Mbit/s (limit ${t.netMbps} Mbit/s)`);

  return { high: reasons.length > 0, reasons, unknown };

  function check(value: number | null, limit: number, name: string, describe: (v: number) => string) {
    if (value === null) unknown.push(name);
    else if (value >= limit) reasons.push(describe(value));
  }
}

/**
 * The warning, as worded in the requirement. Auth0 cannot show it on the phone
 * (see highUsageBindingMessage), so the broker returns it in its response and
 * the CLI and agent relay it.
 */
export const HIGH_USAGE_WARNING =
  "Resource usage of node high - potentially critical workload may be running";

/**
 * Text shown on the phone for the second confirmation.
 *
 * Auth0 caps binding_message at 64 characters and accepts only letters, digits,
 * whitespace and + - _ . , : #. So the requirement's sentence is shortened to
 * the closest form that still fits with the action and the instance id. The
 * longest variant, "Usage high, critical job may run: Terminate i-<17 hex>",
 * is 63 characters. The measured values that triggered it are returned in the
 * broker's response (warnings[]), not squeezed onto the phone.
 */
export function highUsageBindingMessage(action: string, instanceId: string, usage: Usage): string {
  const verb = action.replace(/^ec2:/, "").replace(/Instances$/, "");
  const tail = `${verb} ${instanceId}`;
  const candidates = usage.readError
    ? [`Usage unverified, confirm again: ${tail}`, `Usage unverified: ${tail}`]
    : [
        `Usage high, critical workload may run: ${tail}`,
        `Usage high, critical job may run: ${tail}`,
        `Usage high: ${tail}`,
      ];
  const fits = candidates.find((m) => m.length <= 64) ?? candidates[candidates.length - 1];
  return fits.replace(/[^A-Za-z0-9\s+\-_.,:#]/g, "").slice(0, 64);
}

function positiveNumber(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(n) && n > 0 ? n : fallback;
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}
