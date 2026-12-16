#!/usr/bin/env bash
# Inspect, clear, or warm-benchmark the poster-wall build cache.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CACHE_DIR="$ROOT/node_modules/.cache/nuxt/poster-wall"

case "${1:-info}" in
  info)
    du -sh "$CACHE_DIR" 2>/dev/null || echo "no cache at $CACHE_DIR"
    ;;
  clear)
    rm -rf "$CACHE_DIR"
    echo "cleared $CACHE_DIR"
    ;;
  warm)
    cd "$ROOT"
    vp exec tsx -e "const t=performance.now(); (async()=>{const {posterWall}=await import('./packages/poster-wall/scripts/vite-plugin.ts'); const p=posterWall(); await p.buildStart.call({}); for (const id of ['\0virtual:mosaic','\0virtual:portrait-meta','\0virtual:portrait-slots','\0virtual:wall-frames','\0virtual:assembly-cache-key']) await p.load.call({}, id); console.log(Math.round(performance.now()-t)+'ms')})()"
    ;;
  *)
    echo "usage: $0 [info|clear|warm]" >&2
    exit 1
    ;;
esac
