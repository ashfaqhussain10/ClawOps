#!/usr/bin/env bash
# Throughput experiment: how much request traffic the broker can handle.
#
# Starts a SEPARATE broker in load-test mode (BROKER_MOCK=1) on port 3002 with
# a throwaway database. Auth0, CloudWatch and STS are replaced by instant
# stand-ins, so no phone pushes are sent and no AWS calls are made. The real
# broker on port 3001 is not touched.
#
# Three scenarios, each at 1, 10, 50 and 100 concurrent clients:
#   reject    - a request the broker refuses at the front door (validation only)
#   idle      - the full pipeline: validate, ledger write, approval, usage
#               check, mint, ledger update (instance idle: one confirmation)
#   busy      - the full pipeline with high usage (two confirmations)
#
# Run from ~/ClawOps:   bash scripts/loadtest.sh
# Output:               ~/results/e4_load.jsonl (override with OUT=...)

set -euo pipefail
cd "$(dirname "$0")/.."

OUT="${OUT:-$HOME/results/e4_load.jsonl}"
SECONDS_PER_RUN="${SECONDS_PER_RUN:-20}"
LEVELS="${LEVELS:-1 10 50 100}"
PORT=3002
URL="http://127.0.0.1:$PORT/request-action"
DB="$(mktemp -d)/loadtest.db"
mkdir -p "$HOME/results"

GOOD='{"action":"ec2:StopInstances","instanceId":"i-0747af78fd8763865","reason":"load test","requestedBy":"nanoclaw-agent"}'
BAD='{"action":"iam:CreateUser","instanceId":"i-0747af78fd8763865","reason":"load test","requestedBy":"nanoclaw-agent"}'

BROKER_PID=""
stop_broker() {
  if [ -n "$BROKER_PID" ]; then kill "$BROKER_PID" 2>/dev/null || true; wait "$BROKER_PID" 2>/dev/null || true; fi
  BROKER_PID=""
}
trap 'stop_broker; rm -rf "$(dirname "$DB")"' EXIT

start_broker() { # $1 = simulated CPU %
  BROKER_MOCK=1 BROKER_PORT=$PORT BROKER_DB="$DB" BROKER_MOCK_CPU="$1" \
    npx tsx src/aws/broker.ts > "$(dirname "$DB")/broker.log" 2>&1 &
  BROKER_PID=$!
  for _ in $(seq 1 50); do
    curl -sf "http://127.0.0.1:$PORT/ping" >/dev/null && return 0
    sleep 0.2
  done
  echo "test broker did not start; log:"; cat "$(dirname "$DB")/broker.log"; exit 1
}

run() { # $1 = label, $2 = body
  for c in $LEVELS; do
    echo "  $1, $c concurrent, ${SECONDS_PER_RUN}s ..."
    npx tsx scripts/loadgen.ts "$URL" "$c" "$SECONDS_PER_RUN" "$1" "$2" | tee -a "$OUT"
  done
}

echo "== idle instance (one confirmation) =="
start_broker 5
grep -q "LOAD-TEST MODE" "$(dirname "$DB")/broker.log" || { echo "not in load-test mode, stopping"; exit 1; }
run reject "$BAD"
run idle "$GOOD"
stop_broker

echo "== busy instance (two confirmations) =="
start_broker 95
run busy "$GOOD"
stop_broker

echo "done: $(wc -l < "$OUT") lines in $OUT"
