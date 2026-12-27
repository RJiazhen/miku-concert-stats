#!/usr/bin/env bash
# Tail the production Worker while sending one sample chat request, then print reply messages.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BASE_URL="${1:-https://$(node -p "require(process.argv[1]).host" "$ROOT/shared/site.json")}"
MESSAGE="${2:-魔法未来2026东京场的歌单是什么？}"
OUT_FILE="$ROOT/temp/chat-prod.txt"
mkdir -p "$ROOT/temp"

pnpm exec wrangler tail miku-concert-stats --format pretty &
TAIL_PID=$!
trap 'kill "$TAIL_PID" 2>/dev/null || true' EXIT

curl -sS -N -X POST "$BASE_URL/api/chat" \
  -H 'content-type: application/json' \
  --data "$(printf '{"messages":[{"role":"user","content":"%s"}]}' "$MESSAGE")" \
  -o "$OUT_FILE" -w '%{http_code}\n'
grep -o '"message":"[^"]\{0,80\}' "$OUT_FILE" || true
