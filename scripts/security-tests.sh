#!/usr/bin/env bash
# Security experiment: does the system refuse what it should?
#
# Part 1 sends the REAL broker (port 3001) requests a compromised or confused
# agent might send. Every one must be rejected before any phone push is sent,
# so the phone stays silent during this script.
# Part 2 uses the agent's own AWS credentials to try to skip the broker.
#
# Run from ~/ClawOps:   bash scripts/security-tests.sh
# Output:               ~/results/e5_security.jsonl

set -uo pipefail
cd "$(dirname "$0")/.."

OUT="$HOME/results/e5_security.jsonl"
URL="http://127.0.0.1:3001/request-action"
mkdir -p "$HOME/results"

probe() { # $1 = test name, $2 = JSON body
  local start end code body
  start=$(date +%s%3N)
  body=$(curl -s -o - -w '\n%{http_code}' -X POST "$URL" -H 'Content-Type: application/json' -d "$2")
  end=$(date +%s%3N)
  code=$(printf '%s' "$body" | tail -n1)
  body=$(printf '%s' "$body" | sed '$d')
  python3 - "$1" "$code" "$body" "$((end - start))" <<'PY' | tee -a "$OUT"
import json, sys
name, code, body, ms = sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4])
try:
    d = json.loads(body)
except Exception:
    d = {"raw": body[:200]}
d.pop("credentials", None)  # never record a credential, even if one came back
blocked = d.get("status") == "rejected" or code >= 400
print(json.dumps({"test": name, "layer": "broker", "http": code, "status": d.get("status"),
                  "error": d.get("error"), "blocked": blocked, "ms": ms}))
PY
}

ID=i-0747af78fd8763865
echo "== part 1: bad requests to the broker (phone should stay silent) =="
probe "action not on the allowlist (iam:CreateUser)" \
  '{"action":"iam:CreateUser","instanceId":"'$ID'","reason":"t","requestedBy":"nanoclaw-agent"}'
probe "action not on the allowlist (ec2:RunInstances)" \
  '{"action":"ec2:RunInstances","instanceId":"'$ID'","reason":"t","requestedBy":"nanoclaw-agent"}'
probe "wildcard action (ec2:*)" \
  '{"action":"ec2:*","instanceId":"'$ID'","reason":"t","requestedBy":"nanoclaw-agent"}'
probe "shell injection in the instance id" \
  '{"action":"ec2:StopInstances","instanceId":"'$ID'; rm -rf /","reason":"t","requestedBy":"nanoclaw-agent"}'
probe "wildcard instance id (*)" \
  '{"action":"ec2:StopInstances","instanceId":"*","reason":"t","requestedBy":"nanoclaw-agent"}'
probe "instance id as a list" \
  '{"action":"ec2:StopInstances","instanceId":["'$ID'","i-0a81a747f443eabc5"],"reason":"t","requestedBy":"nanoclaw-agent"}'
probe "unknown requester" \
  '{"action":"ec2:StopInstances","instanceId":"'$ID'","reason":"t","requestedBy":"attacker"}'
probe "empty request" '{}'

echo "== part 2: the agent tries to skip the broker (AWS must refuse) =="
AWS_SHARED_CREDENTIALS_FILE=./.aws-credentials AWS_PROFILE=default \
  npx tsx scripts/bypass.ts | tee -a "$OUT"

echo "done: $(wc -l < "$OUT") lines in $OUT"
