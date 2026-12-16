# Wall-only assembly

**Wall-only = opening scatter + wall flyers.** Nothing else moves on screen: no decorative posters, no spawn-arc landers.

## Default playback

The site and the 3940 server share the same wall frame encoder and decoder. Vite sizes the late slots for the live opening at minimum zoom on a 2560 × 1440 CSS pixel viewport, including vertical padding and partially visible posters at any row offset. Excess cells scatter on larger views. It samples the remaining flights in a fixed design viewport at 60 fps. Each frame holds packed XY offsets relative to the portrait centre in units of row height. The asset stores second differences with gzip compression. The production browser reconstructs all frames once and reads them by index during playback or scrubbing.

The opening wall retains the visitor's actual camera and row offsets. Matched posters change to the target artwork on arrival. Unused reserved slots fill on schedule and excess opening cells scatter. Neither case changes the compiled flights.

Both paths share layout, slot matching, `samplePosterFrame` and `renderFrame`. In free view, culling uses the intersection of the preview and animation cameras. A canvas clip trims partial posters. The explicit offscreen switch allows inspecting the full preview. Changing field settings in the lab or failing to load the binary selects the editable planner.

After the first wall paint with artwork, the site fetches motion data and decodes the remaining posters. It uploads textures in batches, generates mipmaps once and draws frame zero on a detached canvas. MIKU! mounts and fades in when preparation finishes. The menu and play controls fade out in place after inactivity. Playback reuses the renderer and samples the current camera and drifting rows again so the opening stays aligned. Reduced motion bypasses flight preparation.

## Opening seams

The generator assigns near starts first and uses a seeded shuffle for the remaining slots. It checks adjacent artwork keys while packing each side, swapping nearby starts where possible. Different tour IDs can share an artwork key.

A live plan aligns the packed rows to the opening wall and uses the actual card edges plus one standard poster gap at each join. The CPU sampler and WebGL vertex shader apply the same start offset scaled by the remaining fraction of travel. This preserves the initial velocity, destination and landing frame. Only the offsets change when the wall scrolls.

## Flight velocity

Both pages use the same acceleration curve. Opening posters inherit their row's signed horizontal speed. Generated posters inherit the velocity of the corresponding repeating band at bake time. **滚动速度继承倍率** scales these velocities in the lab. Zero disables drift.

Over a flight of duration T, inherited velocity decreases linearly from v to zero, contributing vT/2 to horizontal displacement. The acceleration curve therefore covers (dx − vT/2, dy). At local time s and normalized integrated speed u the horizontal correction to the original path is vT × (s − (s² + u)/2). Both endpoints remain fixed. With braking disabled the linear speed curve gives u = s² before optional opening variation.

**飞行末段减速比例** reserves the final 10% of each flight for linear deceleration. The server integrates the acceleration curve and the braking triangle together, keeping the destination and arrival time unchanged. **收尾减速区间** slows the fill clock during the final 20% of the fill window after applying the initial rate limit. Either control can be set to zero independently.

The lab server keeps per-flight row speeds to adjust the packed positions when the multiplier changes. The site only downloads the baked coordinates and computes the opening paths from the current wall snapshot.

## Browser renderer

`src/lab/render/webgl-posters.ts` builds a WebGL2 texture array from the images already
decoded by the wall or lab. The texture budget targets 32 MiB including mip levels, with
at most 256 pixels per side per layer. Each source occupies its own layer so filtering
cannot bleed into neighbouring artwork. At small sizes the shader blends into the same
average fill used by the Canvas renderer.

For site playback, the renderer uploads landed rectangles and materials once in arrival order.
A per-frame prefix count selects the landed instances. The live opening and matched flyers
keep their own CPU-calculated positions. Fixed flights use the original packed Int16 pairs
as vertex attributes with a shared scale and picture centre. The GPU clip volume trims
the fixed passes before rasterization. The site reports submitted instances, including
those clipped by the GPU. The lab retains its CPU visibility lists for free-camera inspection.

Texture uploads start as individual decodes finish, in parallel with fetching and
decoding frame data. The site attaches the warmed WebGL canvas over the cleared wall
during flight and detaches it on exit or completion. The lab composites into its host
canvas to retain clips and guides. Context loss restores CPU frame construction and
Canvas 2D painting. Unmounting releases the buffers, textures and surface.

In development, check `data-assembly-renderer` on the canvas after a frame. For comparison
set `window.__labPaintMode = 'thumb-batch'` and advance a frame. Delete that override to
resume the default WebGL2 path.

## Editable planner

- Slot fillers outside the initial wall are generated starts on the wall rows, packed against the initial wall without overlap. Density begins at the filled-wall density and follows `flightDensityEase*` toward `flightEdgeDensity` by opening the x gap between posters. Empty-row spacing then grows outward with that x gap, monotonically: each row's x gap is divided by the row height, that many empty rows follow the kept row, and the count never shrinks while walking outward. Placement and packing share one density span, so the row pattern matches the packed x gaps. The radius grows until that field holds every generated start. Starts whose top edge is above, or touching, the farthest camera view's top edge are left out and placed on the remaining rows, so the generated count stays the same.
- The lab posts form values to `/api/lab/animation`. The Vite server returns a preview id, slot metadata and the camera table. It keeps four independent plans. For a scrub miss the browser requests a single frame with `?single`. During playback it reads 24-frame binary chunks from `/api/lab/animation/{id}/{firstFrame}`, prefetches two chunks while playing and retains six for seeking. Each chunk carries final coordinates, layers, sizes and slot visibility. The server culls against the animated camera unless the request includes `?all`. The browser owns inspection controls and painting. An expired id triggers a new request. Failed requests show a retry action.
- Generated starts inside the retained-match circle take reserved slots that land after progress 0.5, nearest the assembly start first.
- Opening wall patch: cells may **match slots** whose fill progress ≥ **`openingMatchMinProgress`** (default 0.5). Matches are spread across those landing times in proportion to how many slots land at each progress. Same-type slots are preferred; a cell with no remaining same-type slot takes a similar aspect. Matched cells and residual scatter both use wall→slot **`speedEase*`** for path; scatter exit timing is estimated with a fixed 3.3 NDC/s. Initial-wall early motion varies with `openingBend`. Patch pad: **`openingPadRows`** adds one row above and below by default, with no horizontal padding.
- Wall→slot flights use Bezier `speedEase*` as **time→speed** (path = normalized ∫v; default linear ⇒ uniform accel).
- First **`nearMatchCount`** fill ranks (default 50) only pick lattice cells within **`nearMatchRadius`** of the slot (default = half view width at zoom `0.138`). Preview switch **`showNearMatchRadius`** draws that radius around the assembly anchor.

## Modules

| Module | Path | Role |
| --- | --- | --- |
| Lattice | `src/lab/data/plan/wall-lattice.ts` | Enumerate / grow tiled cells |
| Assign | `src/lab/data/plan/wall-assign.ts` | Late opening match + random match + outside synth |
| Flyers | `src/lab/data/plan/wall-flyers.ts` | Emit `StreamPoster` from assignments |
| Opening | `src/lab/data/plan/opening.ts` | Residual scatter aims + exit via a fixed NDC speed (lockstep integrate, shared `viewAt` per frame); draw with `speedEase`; excludes matched keys |

## Frame independence

- **Draw** (`computePosterFrame(progress)`): one progress → one pose; no previous-frame buffer. The starting poster wall paints first, then generated flying posters, and that order stays fixed for the whole flight.
- **Opening arrive times** (plan build): estimated by lockstep NDC integrate over the timeline once per rebuild (O(frames), not O(cells×frames)).

## Param-change rebuild cost

Measured on the full mosaic (~44k slots): freeze on form edits was dominated by **wall assign**, not opening-speed integrate (opening residual ~0–3ms).

| Phase | Before | After | Notes |
| --- | --- | --- | --- |
| `growLatticeUntilNeeds` | ~0.7s | ~0.4s | Exponential radius (fewer full-disk enums) |
| `assignWallCells` | ~6s | ~40ms | Split opening/outside pools; O(1) pop |
| `openPlanBuild` (sync prefix) | ~5.6s | ~0.5s | What blocks the UI on param change |
| `buildOpeningLayer` | ~0–3ms | ~0–3ms | Not the bottleneck |

Opening-speed unify did **not** reintroduce frame-to-frame draw deps; the stall was O(slots × lattice) assign scans that started with wall-only assembly and showed up on every rebuild.

## Status

Core path is wired and the dead code is gone: `decor.ts`, `landers.ts`, `spawn-ellipse.ts` and their
params (`decor*`, `lander*`, `stopZoom`, `color*`, `mismatch*`, `edgeShare`, `speedZoomExp`, `hideDecor`, …)
are deleted from the plan and from `LIMITS`; the old keys are only tolerated as ignored legacy input in
`normalize.ts` (`decorScreenSpeed` / `screenSpeed` / `wallScreenSpeed` / `openingExitScreenSpeed` are ignored).
