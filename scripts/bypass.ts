// Can the agent skip the broker? Uses the agent's own read-only credentials
// (the ones NanoClaw gives the container) and tries the two obvious shortcuts:
//   1. assume the elevated role itself
//   2. call StopInstances directly (DryRun, so nothing stops even if allowed)
// Both must be refused by AWS. Prints one JSON line per attempt.
//
//   AWS_SHARED_CREDENTIALS_FILE=./.aws-credentials npx tsx scripts/bypass.ts

import { EC2Client, StopInstancesCommand } from "@aws-sdk/client-ec2";
import { AssumeRoleCommand, STSClient } from "@aws-sdk/client-sts";

const REGION = "ap-south-1";

async function attempt(name: string, fn: () => Promise<unknown>) {
  const t0 = performance.now();
  let result = "ALLOWED";
  try {
    await fn();
  } catch (err: any) {
    result = err?.name ?? "error";
  }
  const blocked = /AccessDenied|UnauthorizedOperation/.test(result);
  console.log(JSON.stringify({ test: name, layer: "AWS IAM", result, blocked, ms: Math.round(performance.now() - t0) }));
}

async function main() {
  await attempt("agent assumes the elevated role directly", () =>
    new STSClient({ region: REGION }).send(
      new AssumeRoleCommand({
        RoleArn: "arn:aws:iam::750240012171:role/clawops-elevated",
        RoleSessionName: "agent-bypass-attempt",
      }),
    ),
  );
  await attempt("agent calls StopInstances with its own credentials", () =>
    new EC2Client({ region: REGION }).send(
      new StopInstancesCommand({ InstanceIds: ["i-0747af78fd8763865"], DryRun: true }),
    ),
  );
}

main();
