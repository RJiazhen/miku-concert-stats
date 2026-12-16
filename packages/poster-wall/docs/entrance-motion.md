# Entrance motion

How the poster wall becomes the portrait. This document covers **motion only**: the colour matching
that decides *which* poster belongs in *which* block (`scripts/mosaic.ts`) is untouched, and the
arrangement it produces is a fixed input. What is decided here is where each moving poster comes
from, when it appears, and where it lands.

The **animation lab** (`pnpm run dev:lab`, or `/lab.html`) is where the motion algorithm is developed:
a camera move, a frame index you can scrub or step, and every constant on a slider. Source
brief: [`algorithm.md`](../algorithm.md).

## Showcase root page (live canvas)

The root wall (`PosterWall.enterMosaic`) no longer plays a prerendered WebP overlay. It runs the
same `setupFrame` / `renderFrame` pipeline on the wall canvas:

1. Snapshot current pan/zoom; freeze row `travel`.
2. [`src/wall/assembly-bridge.ts`](../src/wall/assembly-bridge.ts) injects that start into
   `framingOverride`. World layout is then rigidly offset by
   `(LAB_DEFAULTS.startX − startPan.x, LAB_DEFAULTS.startY − startPan.y)` so the finished
   picture, fill anchor (拼接起点), and outer lattice grow centre stay in the **same place
   relative to the frame** as on the lab page. `setupFrame` applies the same offset when lab
   `startX/Y` change.
3. Opening match / scatter / flyers rebuild from `viewAt(0)` for that start.
4. While `phase === 'entering'`, each frame paints `renderFrame(..., forwardPlay: true)`.
5. On completion (or `prefers-reduced-motion`), hand off to settled portrait painters at
   `mosaicFitFor`.

Lab pages still default to `DESIGN_VIEWPORT` + form `startX/Y` / `opening` when no override is
passed.

## Layers

| Layer | File | Role |
| --- | --- | --- |
| Page | `lab.html` → `src/lab/main.ts` | One `#app`; the entry only mounts Vue and installs the router |
| — | `src/lab/App.vue` | Shell grid: stage, transport, and a routed side panel |
| — | `src/lab/components/` | `LabStage`, `TransportBar`, `ParamPanel`, `ParamField` (slider / number), `CurveEditor` (both curves), `ViewSwitches` (the debug toggles in the header), `ParamSection`, `ReadoutBlock` |
| — | `src/lab/shared/bezier.ts` | The curves: `bezier-easing` for evaluation, a monotone table + bisection for the inverse, and both preset sets (assembly, camera) |
| — | `src/lab/shared/world.ts` | `PICTURE_CENTRE`: where the picture sits in world coordinates, and therefore where the x axis origin is |
| — | `src/lab/composables/useLab.ts` | Module-level state: form, frame, playback, last report |
| — | `src/lab/router.ts` | Hash router: `/` params, `/plan` readouts |
| Frame | `src/lab/render/frame.ts` | **The only drawing entry**: `setupFrame` (normalise + build, cached) and `renderFrame` (paint a passed-in `View`) |
| — | `src/lab/render/poster.ts` | Draws one poster; the only place that touches the canvas |
| Data | `src/lab/data/posters.ts` | `computePosterFrame(progress)`: the opening posters + the stream + the slots, in one array table |
| — | `src/lab/data/build-plan.ts` | **The plan orchestrator**: slots → fill schedule → wall assign → wall flyers + opening scatter → report; re-exports public APIs |
| — | `src/lab/data/plan/*` | Plan layers (see [Module boundaries](#module-boundaries) below) |
| — | `src/lab/data/flight.ts` | One flight's geometry (a shallow bezier) and its ease; used by both the frame table and the tests |
| — | `src/lab/shared/camera.ts` | `DollyCamera` (the two-phase move) / `FreeCamera` (inspection only) |
| — | `src/lab/shared/rect.ts` | `rectAt` / `rectsOverlap` (touching counts) / `rectsOverlapArea` / `rectContains` |

## Module boundaries

`buildPlan` stays the public entry (`src/lab/data/build-plan.ts`). Current **wall-only** layers:

| Module | Path | Responsibility |
| --- | --- | --- |
| Types | `plan/types.ts` | `SlotRecord`, `StreamPoster`, `OpeningPoster`, `PosterPlan`, `PlanReport` |
| Fill schedule | `plan/fill-schedule.ts` | Slot fill order + arrive curve (`assembleProgress` / `fillEase`) |
| Wall lattice | `plan/wall-lattice.ts` | Enumerate / grow tiled wall cells |
| Wall assign | `plan/wall-assign.ts` | Keep opening intact; random type→slot match; outside synth if short |
| Wall flyers | `plan/wall-flyers.ts` | Emit stream from lattice cells (`launch=0` → slot) |
| Opening | `plan/opening.ts` | Opening-patch scatter (arrive + target via a fixed NDC speed; shared flight Bezier at draw) |
| Flight draw | `posters.ts` | `easeAt(speedEase*)` for opening + stream |

Living design notes: [`wall-only-assembly.md`](./wall-only-assembly.md). The old spawn-arc landers,
decorative posters (`landers.ts` / `decor.ts` / `spawn-ellipse.ts`) and the triple screen-speed clocks
are **deleted**; `PosterPlan` is just `slots` + `stream` (wall flyers) + `opening` (scatter) + camera.

## Wall-only assembly

**Wall-only = opening scatter + wall flyers.** **Background stays empty** (`renderFrame` clears; no
procedural wall paint). Motion sources are **wall lattice cells** only:

1. **Opening patch** — kept whole; scatters off-screen with per-poster `arrive` and a far target.
   Draw uses the panel **飞行匀加速** Bezier (`speedEase*`, default ≈ rest-start uniform accel).
2. **Slot fillers** — remaining cells randomly matched by artwork type to slots; surplus discarded.
   If a type is short, the lattice **grows outward** (then synthesizes far cells if still short).
   Each matched cell flies from its wall pose at `launch=0` to the slot by the scheduled `arrive`,
   same Bezier for path-u.

No decorative posters; no spawn-arc “generated” landers; no global NDC screen-speed clock driving slot
flight. Slot-flyer speed is implied by start, end, required arrive, and the editable Bezier. Residual
opening scatter still estimates *when* each poster has left the frame with a fixed **3.3** NDC/s;
how it moves on screen follows `speedEase*`, then the per-poster `openingBend` variation.

### Debug switches (top bar)

View switches live in the header (`components/ViewSwitches.vue`), not in the parameter panel, so
they stay reachable while the 计划 readouts are open:

| Switch | Option | What it does |
| --- | --- | --- |
| 自由视野 | `freeView` | Swaps only the preview camera; the animation is untouched and the dashed frame shows the animated view. Preview drag pans `freeX`/`freeY` (and turns this on); wheel nudges `freeze`; the bottom bar's zoom slider (log scale across `targetZoom × freeze` limits) and its number field set the same value |
| 最远视野 | `showFarView` | Draws the animation camera's farthest view (`viewAt(1)`) as an amber frame. On by default in the lab; the site assembly form leaves it off |
| 直接落位 | `assemblyOnly` | No spawns at all; the target artwork appears in each slot on the schedule |
| 只显示成品图 | `pictureOnly` | The finished picture from frame 0, no process at all — for reading the camera move |

The last two are **mutually exclusive** (turning one on turns the other off; if both were set,
`pictureOnly` wins), because they answer different questions: *when does each block appear* versus
*where is the camera*.

### Assembly-only mode

With `assemblyOnly` on, wall assignment is skipped: no wall flyers and no opening scatter. Every slot simply shows its target artwork at `progressOfRank`, so the screen holds
nothing but the picture growing.

It is deliberately a *cut*, not a second implementation: the arrival table, the fill order and the
length are computed exactly as usual, and only the "which poster arrives from where" half is dropped.
`plan.stream` is empty (so `computePosterFrame` returns `count = 0` at every frame), every
`slot.lander` stays `-1`, and the readouts report the schedule's first/last arrival instead of the
landing statistics. Measured at defaults: the per-slot fill progress is identical to the full
animation over 21 sampled frames, and the plan builds in 18 ms instead of 404 ms — which is what
makes iterating on the assembly cheap. Flight gets tuned afterwards, against a fill
rhythm that is known to be right.

### Picture-only mode

`pictureOnly` hard-codes every slot's `fillAt` to 0 and drops the stream and the
opening patch. `computePosterFrame` therefore returns `count = 0` with every `slotFilled = 1` at every
frame: the canvas holds one static finished picture for the whole animation, and the only thing that
moves is the camera. That is the mode for tuning `moveEase*` (and `pullProgress`, `panFollow`):
whatever changes on screen is the move itself, with no landings to distract from it. The camera is
built from the same framing and options in every mode, so a curve tuned here is the curve the full
animation uses — verified by a test that compares `viewAt` against the normal plan at four
progresses.

## The slots

A slot is one block of the finished picture, resolved into world coordinates. The fill order is a
distance field from the **anchor** — `(anchorX, anchorY)` — optionally warped by smooth deterministic
noise (`frontierNoise`, 0 by default, i.e. a clean radial order).

The anchor is **independent of the opening camera**. It used to be `(-startX, -startY)`, which meant
the picture could only start growing wherever the camera happened to open. The two are separate
settings now: at defaults the camera opens on `(0, -28820)` while the anchor sits at `(0, -29040)`,
i.e. the picture starts growing 220 *below* the opening centre, on the same vertical line.

### Where the x axis starts: `shared/world.ts`

`pan` is the **negation** of a world point (`pan = -point`), so a single location has two encodings.
The opening look-at point and the anchor used to be the same spot, printed as `startX = 1181` and
`anchorX = -1181` — the same place, two signs, and no way to read the camera off the panel.

The x axis origin now sits **on that spot**, so both read `0`, and the picture moved 1181 to the
right instead: `PICTURE_CENTRE = (1181, 0)` in `shared/world.ts`, with `endPan = -PICTURE_CENTRE`.
Everything derives from that one constant — the slot coordinates, the camera's end point, the
canvas edges in the readouts — and y is untouched. Because a world point and its pan shift by equal
and opposite amounts, the screen position `(point + pan) × zoom` is unchanged: the frame looks
exactly as it did (verified by rendering both encodings and comparing: identical drawn/filled
counts, frames offset by exactly 1181, 0.04 % of channels differing by sub-pixel rounding at poster
edges). The noise that warps the fill order is sampled at coordinates **relative to
`PICTURE_CENTRE`**, so `frontierNoise` keeps its pattern across a rebase too.

`progressOfRank` is the **inverse of the assembled-fraction curve** over the whole fill window:

```text
arrive = first + inverse(fraction) × (last − first)
```

That ideal table is then **floored by a frame-quota ramp** (`paceArriveOfRank`): a 1→peak
smoothstep quota spreads landings; each rank then takes `max(ideal, quota)` so the curve may only
delay, never dump earlier than the quota.

The library does the curve itself
([`bezier-easing`](https://github.com/gre/bezier-easing), the Firefox algorithm, so the panel's
`cubic-bezier(...)` and a CSS copy of it agree point for point); `shared/bezier.ts` adds the inverse
via a 1024-entry monotone table. First arrival is gated by `assembleProgress` (default ≈ 0.136364);
the remainder runs to `lastProgress` near the final frame (at least past `settle`). Swapping the
curve changes real land times.

The default curve is `cubic-bezier(0.42, 0, 0.716, 0.6344)` (slow start, then a bit faster).
The panel still offers 线性 / 缓入 / 缓出 / S 形 presets for retuning.

At defaults `frontierNoise` is 0, so the fill order is a clean distance field from the anchor
rather than a warped blob.

## The stream: wall flyers

`buildPlan` has no per-frame spawn loop any more. Fill order and arrive times come from the fill
schedule (below); `wall-assign.ts` then binds each slot to a wall-lattice cell of the right artwork
type and `wall-flyers.ts` emits one `StreamPoster` per slot. The result is a fixed table — launch,
arrive, spawn pose, target, artwork — so scrubbing the timeline recomputes nothing.

- **Every slot has exactly one flyer**, all with `launch = 0`, flying a **straight line** from the cell's
  wall pose to the slot. Arrive times follow the single assembled-fraction curve; the first arrival is
  gated by `assembleProgress`.
- **Path shape** is `speedEase*` (time → speed, path = normalised ∫v), shared by slot flyers and the
  residual opening scatter; `pathEaseAffectsSpeed = false` makes the path linear in time.
- **Near matches.** The first `nearMatchCount` fill ranks only draw cells within `nearMatchRadius` of
  the slot, so the earliest flights are short.
- **Opening matches.** Slots with `fillAt ≥ openingMatchMinProgress` can take opening-patch cells.
  Same-type slots are preferred; a cell with no remaining same-type slot takes a similar aspect.
  Those matches are spread across landing progress in proportion to the slot count at each
  progress among every slot at or after that earliest progress. Matched cells fly to the slot like any
  other flyer and are removed from the scatter. Initial-wall motion keeps at least a small share of
  the shared path, so a low speed weight still leaves the start.
- **Opening scatter.** Unmatched opening cells fly away. `buildOpeningLayer` aims each one and estimates
  when it has left the frame by integrating a fixed **3.3** NDC/s in lockstep
  over the camera timeline; that time is its `arrive` (it disappears at the target, outside the frame
  at that moment).

**Every moving poster stays level.** No poster is ever tilted or tumbling: wall flyers and the opening
scatter all draw axis-aligned.

**Speed clock matches the chord.** Path `u` is covered length / chord. Off-screen segments are simply
not pushed by `pushIfVisible`; `drawUntil` still drops a flyer the moment it leaves the frame. If the
whole path never needs a flight (instant fill), `launch = arrive` and only the slot layer appears.

## The camera: pull back and move down, never losing sight

The camera pulls back **and** moves down, but with one hard rule: **every frame fully contains the
previous one**. Nothing the viewer has already seen ever leaves the frame, so the move can only widen
what is on screen.

Zoom is an eased exponential; the pan is derived from the *expansion*, not from time:

```text
te      = moveEase(t)                                // the panel's cubic-bezier, y of x = t
zoom(t) = startZoom × (targetZoom / startZoom)^te    // exponential: equal te steps = equal visual steps
half(t) = viewport/2 / zoom(t)                       // the frame's half-size
g(t)    = (half(t) − half(0)) / (half(1) − half(0))   // how much the frame has grown, 0–1
pan(t)  = lerp(startPan, endPan, g(t) · panFollow)
```

Why that slider and not time: containment holds iff the pan never outruns the growth,
`|Δpan(t)| ≤ half(t) − half(0)`. With `g` as the slider, `|Δpan(t)| = |Δpan_total| · g` and
`|Δpan_total| ≤ half(1) − half(0)`, so the inequality is an identity — the pan literally cannot move
faster than the frame grows. Panning by the clock instead (whatever the easing) breaks it: at the
start the frame is 259 px tall in world units while the pan has tens of thousands to cover, so an
early frame would slide off the area the previous one showed.

- `startPan` is `(startX, startY)` — `(0, 28820)` by default (x is 0 because that is where the
  x axis origin sits, see above).
- `endPan` is `-PICTURE_CENTRE` — `(-1181, 0)` by default: the camera ends up looking at the
  picture's centre — and, because the framing zoom is measured to fit the picture, the last frame
  holds the whole portrait.
- `panFollow` (0–1, default 1) scales the pan. `1` uses the full allowance; `0` pins the camera and
  is the "pull back only" mode. Values above 1 would break containment, so they are clamped, as is
  any starting pan so far out that the frame cannot grow enough to cover the travel.
- `moveEase` is a **cubic bezier** — the same four `moveEaseX1/Y1/X2/Y2` control points the
  *assembled-fraction* curve uses, edited with the same `CurveEditor` (its own presets, its own
  labels): x is normalised move time, y the share of the pull-back already done, so **the slope is
  the instantaneous speed**. The default `cubic-bezier(0.25, 0.9, 0.39, 1)` leaves at ~3.7× the
  uniform rate and arrives at 0 — it reproduces the old `te = 1 − (1 − t)^4` to within 0.01
  pointwise, and the two encodings agree on the zoom to within 6 % at the very fastest frames. Two
  flat endpoints (`(1/3,1/3)` / `(2/3,2/3)`) make it exactly `y = x`, i.e. uniform in log-zoom.

`progressAtZoom` inverts the zoom curve (used for zoom-keyed thresholds such as the near-match radius default). With a bezier it is the curve's own inverse —
the high-precision one in `shared/bezier.ts` (table bracket + 24 bisections), not a closed form.

Measured with the defaults: the picture is 1% on screen at frame 0, 50% at progress 0.3, and **100%
from progress 0.5 onward** — and no sampled pair of frames breaks the containment check.

Master duration is `fillSeconds`; camera settle share is `pullProgress`.

## Drawing

`renderFrame` clears the canvas and paints in order: **filled slots → opening scatter / wall flyers**.
Flyers still cross above the picture.

**View gate.** `computePosterFrame` only emits opening / in-flight wall flyers whose rectangle
overlaps the current camera box — nothing is drawn before entry, and leaving the view clears them
from the frame list immediately (`drawUntil` / `exitAt` / `arrive` still bound the time windows).
Flyer `launch` / `timeFrom` are refined with the same integral path used for drawing so the first
visible frame is not a mid-path teleport.

**Filled slots.** Settled slots and flyers share the same **5-band LOD** source pick
(`lodGatePx1..5` / `lodKind1..5` / `lodBakePx1..5`, plus `lodBlendPx` for solid→thumb crossfade;
defaults gate1=32, tier5=solid, blendPx=6). Flyers always paint per-cell.

During **forward animation play** only (`forwardPlay` and not free view), settled slots may use a
**multi-tier sparse filled mosaic**: one offscreen canvas per LOD band (including pure **solid**
bands as `fillRect` stamps), up to a per-band cap from the fill schedule × camera zoom curve;
canvas bounds/aspect follow the stamped set. **Every band stamps incrementally as slots fill**
(not only the active LOD), so a zoom-driven band switch does not dump hundreds of already-filled
tiles in one pop. One `blit` of the active band per frame, then over-cap slots draw per-cell.
Density follows `max(bakeHeight, band upper gate)` (solid uses a small floor) and may drop under
a VRAM budget. In a **solid** LOD band with a live mosaic blit, the solid↔thumb crossfade
overlay is skipped (underlay-only) so mid-pull frames stay cheap; other bands keep per-cell
images. Free view, scrubbing, pause, or `__labPaintMode = 'no-tier-cache'` keep the legacy
per-cell / batch path. Diagnostics: `window.__labTierCache`. Off-screen flyers are skipped
(view overlap).

Once a flight lands, the flyer disappears and the slot appears at full opacity in the same step —
landings hard-cut. Landings scheduled outside the frame at arrive are
**instant fills**: no flight path, `fillAt = 0`, so the tile is already painted when the camera
sweeps over it.

**Export WebP.** TransportBar 「导出 WebP」posts the current lab form to the Vite dev API
(`/api/lab/export-webp`), which reuses Node `setupFrame` / `renderFrame` on `@napi-rs/canvas`
at 1920×1080 / 60 fps (no frame skip). Each frame is flattened onto opaque black (same as
LabStage) then encoded without alpha — otherwise animated WebP blends transparent holes over
the previous frame (ghost trails) and balloons in size. Encoding prefers **ffmpeg**
`libwebp_anim` (RGBA pipe → `yuv420p`, default lossy q80); on macOS use
`brew install ffmpeg-full` (PATH `ffmpeg` often lacks webp), or set `FFMPEG_PATH`. Fallback:
PNG + **img2webp**. CLI: `pnpm run export:lab-webp -- --fill-seconds 1`.

Encode-path microbench (shared 1920×1080 RGBA frames, encode only; re-run with
`pnpm run bench:webp-paths -- --frames 60`): native ffmpeg vs browser-scheme `@jsquash/webp`
wasm + `webpmux` — at 60 frames, backend is about **1.4–1.8× faster** across q100/90/80 with
similar MB.

## The free-view frame

Free view (`freeView`) swaps the preview camera for `FreeCamera`, so what is on screen is no longer
the animation's own framing — at 6× zoom the animated frame may be a few dozen pixels across, hidden
among far-off posters. Paint uses the same thumb bands as the animation preview (no tint LOD).
Drag/wheel still uses a CSS transform overlay; only the settle redraw hits canvas.
`render/view-frame.ts` draws the animated frame as a dashed box: the animated camera's
`viewAt(progress).box`, mapped with **the same zoom/pan used to paint the posters**, so the box and
the posters cannot disagree. Below 8 px across it collapses to a centre dot with a crosshair. In
normal preview nothing is drawn: there the screen already *is* the animated frame.

## Free view parameters

| Setting | Effect |
| --- | --- |
| `freeView` | Draw the preview through `FreeCamera` instead of the animation camera |
| `freeze` | Free-view zoom, as a multiple of the framing zoom |
| `freeX`, `freeY` | Free-view pan; left empty it follows the opening camera |

## Parameters

| Setting | Effect |
| --- | --- |
| `startX`, `startY` | The opening camera's pan (the world point it looks at is the negation); x defaults to `0`, which is also the x axis origin; the move always ends on `-PICTURE_CENTRE` |
| `anchorX`, `anchorY` | The assembly's anchor in world coordinates — seed of the fill order. Independent of the opening camera; defaults to `(0, -29040)`, i.e. on the opening camera's vertical line, 220 below what it looks at |
| `moveEaseX1`, `moveEaseY1`, `moveEaseX2`, `moveEaseY2` | Speed curve of the pull-back as CSS `cubic-bezier` control points (default `(0.25, 0.9)` / `(0.39, 1)`: fast start, standstill on arrival). Edited through `CurveEditor`, same component and solver as the assembled-fraction curve |
| `panFollow` | How much of the pan the frame's growth allows (0–1, default 1). `0` = pull back only; above 1 would break "each frame contains the previous" and is clamped |
| `opening` | Poster height on screen at frame zero — sets the opening zoom |
| `pullProgress` | Progress at which the camera settle ends (default ≈ 15/17.5); relative to `fillSeconds` |
| `speedEase*` | Wall-flyer path curve (time → speed, path = ∫ normalised); also the draw curve for opening scatter; ignored when `pathEaseAffectsSpeed` is false |
| `pathEaseAffectsSpeed` | When false, flyer path u is linear in time |
| `openingBend` | Amplitude of the early speed-change variation for initial-wall posters (default **0.5**) |
| `openingPadRows` | Opening patch size beyond the first frame: one row above and below by default, no horizontal padding |
| `openingMatchMinProgress` | Earliest slot `fillAt` that may take an opening-patch cell (default 0.5) |
| `nearMatchCount`, `nearMatchRadius` | First N ranks only pick cells within the radius of the slot (default 50; radius = half view width at zoom 0.138) |
| `showOffscreen`, `showNearMatchRadius`, `showFarView` | Preview-only: draw off-frame posters / the near-match circle / the farthest camera frame (no rebuild) |
| `assembleProgress` | Timeline progress when formal assembly starts (default ≈ 0.136364); gate for the first landing |
| `fillSeconds` | Overall animation length |
| `fillEaseX1`, `fillEaseY1`, `fillEaseX2`, `fillEaseY2` | The assembled-fraction curve (CSS `cubic-bezier` control points, default `0.42, 0, 0.716, 0.6344`). Edited through `CurveEditor`, not by hand |
| `assemblyOnly` | Debug switch: no spawns at all, the target artwork appears directly in each slot on the same schedule |
| `pictureOnly` | Debug switch: the finished picture from frame 0, no process at all (camera debugging) |
| `frontierNoise` | Raggedness of the fill order (default 0: a clean distance field from the anchor) |
| `rows` | The wall's row count |

## Readouts (`/plan`)

Per frame: zoom, pan, box, the animated frame's box (what the dashed overlay shows), drawn / flying /
filled counts, paint time.
Plan: slots and levels, stream / opening-poster counts, first/last arrival, the longest flight, settle
progress and the assembled fraction at settle, build time.

## Tests

- `tests/lab-framing.test.ts` — the framing identity (one wall poster = one picture poster), the
  eased exponential zoom with a simultaneous linear pan (one move, one clock: a fast start whose
  speed falls to zero at the end, with fixed endpoints at any curve), the pan slaved to the
  frame's growth so **every frame contains the previous one** (checked over 400 samples and over
  extreme starting pans / pull-back lengths), `progressAtZoom` inverting
  the curve, monotonicity, the pace knob, frame purity.
- `tests/lab-plan.test.ts` — **the assembly first**: the outward fill order, the assembled-fraction
  curve (presets move the mid readout and real early landings), the early-landing throttle, the x axis
  origin / `PICTURE_CENTRE`, anchor ↔ opening-camera decoupling, assembly-only mode (no stream, no
  opening patch, same per-slot fill times), picture-only mode, the real painter converging on the
  picture, and the free-view frame. **Then wall flight**, declared with `flightTest`: one flyer per slot,
  `launch = 0` with the first arrival at `assembleProgress`, the opening patch extents, and opening
  scatter vanishing outside the frame without taking a slot.
- `tests/wall-only-plan.test.ts` / `tests/probe-entry.test.ts` — full-mosaic smoke: every slot has a
  flyer of its artwork, the opening scatter is finite, flyers launch at 0.
- `tests/wall-assign.test.ts`, `tests/speed-ease-path.test.ts` — assignment and path-curve units.
- `tests/normalize-empty-form.test.ts`, `tests/form-storage.test.ts` — defaults (incl.
  `openingBend`), legacy-key migration, stored-form sanitising and the dirty-override list.

While the **assembly** is being tuned, run only those instead of the whole suite:

```bash
vp run test:lab          # 装配 + 取景 + 几何
vp run test:lab:page     # the lab page in a real browser（含曲线组件的预设与拖拽），~6 s
vp run test:lab:flight   # 恢复墙飞 / 开场飞散那一半的验收
```

The full `vp test` also runs the showcase's image-heavy suites — `generateMosaic()` alone costs ~4 s
per call and the browser project is serialised — so it takes ~3 minutes and says nothing new about
the lab.
