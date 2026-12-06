// Baseline: the "existing system" ClawOps is compared against.
//
// A conventional automation agent holds a standing IAM role and calls EC2
// directly, with no human in the loop. This script plays that agent: it
// takes the elevated role's credentials once (as a standing credential) and
// then times RUNS StopInstances calls on the demo instance.
//
// Every call uses DryRun=true: AWS evaluates the request and the permissions
// and answers "DryRunOperation" (would have succeeded), but nothing is stopped.
//
// Runs on clawops-host as ubuntu, with the broker's own AWS credentials
// (~/.aws/credentials), which are allowed to assume clawops-elevated.
//   cd ~/ClawOps && npx tsx scripts/baseline.ts
// Output: ~/results/e3_baseline.jsonl

import { appendFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { EC2Client, StopInstancesCommand } from "@aws-sdk/client-ec2";
import { AssumeRoleCommand, STSClient } from "@aws-sdk/client-sts";

const REGION = "ap-south-1";
const ROLE_ARN = "arn:aws:iam::750240012171:role/clawops-elevated";
const INSTANCE = process.env.BASELINE_INSTANCE ?? "i-0747af78fd8763865";
const RUNS = Number(process.env.RUNS ?? 30);
const OUT = path.join(os.homedir(), "results", "e3_baseline.jsonl");

async function main() {
  mkdirSync(path.dirname(OUT), { recursive: true });

  // The standing credential. Timed too: it is the same call ClawOps makes per
  // approved action (its "mint" step), here made once and reused.
  const sts = new STSClient({ region: REGION });
  const t0 = performance.now();
  const { Credentials: c } = await sts.send(
    new AssumeRoleCommand({ RoleArn: ROLE_ARN, RoleSessionName: "baseline-standing-agent", DurationSeconds: 3600 }),
  );
  const assumeMs = Math.round(performance.now() - t0);
  if (!c) throw new Error("AssumeRole returned no credentials");
  console.log(`standing credential obtained in ${assumeMs} ms`);

  const ec2 = new EC2Client({
    region: REGION,
    credentials: { accessKeyId: c.AccessKeyId!, secretAccessKey: c.SecretAccessKey!, sessionToken: c.SessionToken! },
  });

  for (let run = 1; run <= RUNS; run++) {
    const start = performance.now();
    let outcome = "unexpected-success";
    try {
      await ec2.send(new StopInstancesCommand({ InstanceIds: [INSTANCE], DryRun: true }));
    } catch (err: any) {
      outcome = err?.name ?? err?.Code ?? "error";
    }
    const ms = Math.round(performance.now() - start);
    const row = { system: "standing-role-agent", run, action: "ec2:StopInstances (DryRun)", outcome, api_ms: ms, human_in_loop: false, assume_role_ms: run === 1 ? assumeMs : undefined };
    appendFileSync(OUT, JSON.stringify(row) + "\n");
    console.log(`run ${run}: ${outcome} in ${ms} ms`);
    await new Promise((r) => setTimeout(r, 300));
  }
  console.log(`done: ${OUT}`);
}

main().catch((err) => {
  console.error(err?.name ?? "", err?.message ?? err);
  process.exit(1);
});
