# Assembly frame performance (pan-free stream + zoom mips)

Showcase enter animation targets **60fps** (`LAB_ANIMATION_FPS`) with stream-flight-layer
prebake compositing. Product floor remains 30fps.

## Click latency (idle plan prewarm)

Enter skips sync `buildPlan` when idle prewarm matches **pan/zoom/viewport/rows**. Prewarm runs
once per framing change (not on a travel timer — that hitch jammed the wall). Enter always
re-pins `setupFrame(live)` so module `currentPlan()` matches wall framing (idle stream bake must
not leave the canonical bake plan bound).

## Stream IDB cache (refresh)

Canonical stream mips persist in IndexedDB under `virtual:assembly-cache-key`. Idle stream bake is
**paused** while enter uses live-only paint — baking was overwriting `currentPlan` and drawing the
picture off-screen. Hydrate/persist helpers remain for when safe composite returns.

Filled slots use the world-space **tier cache** with **incremental** stamps during play (do not
idle-warm future `fillAt` samples — that made fills pop in a few batches). Opening stays live.

## Commands

```bash
# Chrome headed (primary): product fps (60), short fill (3s) by default
pnpm run bench:lookahead:browser

# Full showcase length (11s) @ 60fps under host CPU+RAM pressure
pnpm run bench:lookahead:browser:constrained
# Env: BENCH_FILL_SECONDS=11 BENCH_FPS=60 BENCH_PRESSURE_CPUS=4 BENCH_PRESSURE_MEM_MB=2048

# Node smoke (secondary, CPU canvas)
pnpm run bench:lookahead -- --fps 30,60 --quick
```

Reports: `temp/lookahead-bench-chrome.json` (`byFps[]` + product aliases), `temp/lookahead-bench-node-*.json`.

## Metrics

Chrome bench **fully prebakes** every planned stream frame×mip first (when cache budget allows),
records **`prebakeMs` / `prebakeItems`**, then runs the play path.

- **prebakeMs** — wall time to finish the stream prebake (before play).  
- **onTimePct** (play) — frame *i* stream-ready before deadline `i/fps`.  
Constrained runs: host pressure script + tighter stream byte budget (96MB); live baseline skipped.  
Always compare across fps budgets when sweeping; do not judge from a single rate.

## Modules

- `src/lab/render/stream-flight-layer.ts` — world bounds × zoom mips, byte budget, `importReady`
- `src/lab/render/stream-flight-bake.ts` — `showOffscreen` world paint + bounds sampling
- `src/lab/render/stream-prebake-idb.ts` — IndexedDB get/put/evict
- `src/lab/render/frame.ts` — world blit of `streamLayer`; `clearFilledTierCache`
- `src/wall/wall.ts` — idle plan prewarm + stream IDB hydrate/persist
- `scripts/vite-plugin.ts` — `virtual:assembly-cache-key`
- `src/lab/shared/timeline.ts` — `LAB_ANIMATION_FPS = 60`
- `scripts/bench-host-pressure.ts` / `bench-lookahead-browser-constrained.sh` — limited-host runs
