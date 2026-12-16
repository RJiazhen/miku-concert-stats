#!/usr/bin/env bash
# Full-length (default 11s) Chrome bench at product fps with host CPU/RAM pressure.
# Usage:
#   bash scripts/bench-lookahead-browser-constrained.sh
# Env overrides:
#   BENCH_FILL_SECONDS=11 BENCH_FPS=60 BENCH_PRESSURE_CPUS=4 BENCH_PRESSURE_MEM_MB=2048

set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

fill_seconds="${BENCH_FILL_SECONDS:-11}"
fps="${BENCH_FPS:-60}"
cpus="${BENCH_PRESSURE_CPUS:-4}"
mem_mb="${BENCH_PRESSURE_MEM_MB:-2048}"

pressure_log="$(mktemp -t bench-pressure.XXXXXX.log)"
pnpm exec tsx scripts/bench-host-pressure.ts --cpus "$cpus" --mem-mb "$mem_mb" --seconds 0 \
  >"$pressure_log" 2>&1 &
pressure_pid=$!

cleanup() {
  if kill -0 "$pressure_pid" 2>/dev/null; then
    kill -TERM "$pressure_pid" 2>/dev/null || true
    wait "$pressure_pid" 2>/dev/null || true
  fi
  rm -f "$pressure_log"
}
trap cleanup EXIT

# Give workers a moment to allocate.
sleep 1
echo "host-pressure pid=$pressure_pid ($(head -n 1 "$pressure_log" 2>/dev/null || echo starting))"

BENCH_FILL_SECONDS="$fill_seconds" \
BENCH_FPS_SWEEP="$fps" \
BENCH_CONSTRAINED=1 \
PERF_HEADED=1 \
  pnpm exec vitest run --project browser tests/lookahead-cache.browser.test.ts
