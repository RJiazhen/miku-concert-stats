# Infinite poster wall

A standalone Vue 3 + Vite study of alternating, endlessly moving poster queues. Two layers keep it readable: the canvas engine is framework-free TypeScript under `src/wall/`, and the interface is a handful of small Vue components under `src/components/` with their own scoped styles. See [Code map](#code-map). This repository lives beside `main` in the workspace root. It uses 34 poster files copied from the parent project and keeps their source and artist-credit notes in [`POSTER-SOURCES.json`](./POSTER-SOURCES.json).

The same wall also composes a portrait: one button pulls the camera back to a fixed framing while every poster flies to a block chosen by a build-time colour analysis. It can be shown as whole posters or cropped tiles, panned only within the artwork, and saved as a transparent PNG.

## Run it

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Vite. The control panel can tune row count, speed, tilt, zoom, and motion. Drag to pan, pinch on touch screens, use `⌘/Ctrl + wheel` to zoom, and click a poster to lift it into a dialog.

**Build the portrait** in the top bar flies the wall into a fixed portrait of Hatsune Miku. The camera opens close on the figure's chest and pulls back at a steady rate to a fixed framing, then holds. The wall's posters then fill the picture slot by slot, growing outward from the chest: a slot is exactly one wall poster — the same row height and the same width — so a poster never changes size on the way in, and on arrival it simply *is* that part of the picture. Posters whose artwork the picture needs more of take their own slots; over-supplied ones may take a slot of a nearby colour or leave the frame. Every slot is filled, so the last frame is the finished picture. See [`docs/entrance-motion.md`](./docs/entrance-motion.md) for the rules and the parameter map. The settings panel makes way for a compact bar: `−` / `+` zoom, **Save PNG**, and **Back to wall** (also `Esc`). Every block is a complete, uncropped poster; blocks abut with no gaps and no corner radii; panning is free on both axes and **Reset camera** restores the fitted view; and clicking a block opens its poster's card (there is no hover title, so moving across the portrait paints nothing). The saved PNG is 3 072 px wide with a transparent background — the prerendered portrait itself, not a screenshot.

## Tests

One runner, two projects:

```sh
pnpm install
pnpm exec playwright install chromium   # the browser vitest drives
pnpm test                               # everything
pnpm test:browser                       # interactions only
pnpm test:watch                         # watch mode
```

| Project | Environment | Covers | Time |
| --- | --- | --- | --- |
| `unit` | Node | Row construction, the encode pipeline, the portrait plan (colour distance, geometry, determinism), and the prerendered image, tiles and flight, checked against the real files | ~95 s |
| `browser` | Chromium via Playwright | Hover, dialog layout, zoom density, network tiers, frame rate, and the portrait (entrance, the three painters and their switches, idle hover, camera reset, block identification, PNG export) | ~80 s |

`tests/global-setup.ts` encodes the artwork when `src/generated/` is empty, so a fresh clone can
run either project without starting a server first.

### What the browser project can and cannot do

ViTest's browser mode runs the test body **inside the page**, which is both the point and the
constraint:

| Works directly | Needs a Node-side command |
| --- | --- |
| `getByRole`, `userEvent.*` (click, hover, keyboard, wheel, drag) | `page.goto` — navigating the runner's iframe disconnects it |
| `page.viewport(w, h)` per test | `page.route` — response interception |
| Reading the DOM, `getBoundingClientRect`, `requestAnimationFrame` sampling | `page.on('request')` — network observation |
| `vi.waitFor`, `expect.poll`-style retries | a **second context** — own cache, own `deviceScaleFactor` |

So `tests/harness/app.ts` mounts `App.vue` into a container the test owns instead of navigating,
and `vitest.config.ts` defines commands for the rest. Those commands run in Node, where
`@vitest/browser-playwright` hands over the real Playwright `Page` and `BrowserContext` — so
`page.route`, `page.on` and extra contexts keep working exactly as they do in a Playwright spec.

The two measurement tests go further and let a command own a whole session: it opens its own
context, `goto('/index.html')` (the real entry point), sets the camera, and drags. That is what
gives each variant a cold HTTP cache and a per-test `deviceScaleFactor`, which the shared page
cannot offer.

### Isolation

Vitest gives every test **file** a fresh browser context and page; a new context has its own
`localStorage`, globals and HTTP cache. Tests *within* one file share the page, so the harness
unmounts the app and the commands clear storage between them. Two consequences shaped the layout:

- `source-tier` and `canvas-density` are separate files, because the second needs images that are
  not already cached.
- anything needing a different screen density opens its own context through a command, since
  `deviceScaleFactor` cannot change inside one.

### Performance recording

`tests/performance.browser.test.ts` walks the camera through zoom-out, zoom-in, maximum tilt and
several drags, and writes frame rate, frame interval p50/p95/p99, the slowest 1% average FPS,
worst frame, main-thread canvas paint time, slow frame counts, long tasks, backing pixel ratio, the
poster encode in use, and visible draw counts to `test-results/performance.json`.

`tests/resolution-impact.browser.test.ts` holds the camera fixed and swaps only the decoded images
for 72 px blurred copies (generated into `test-results/`, never part of the app build), writing
`test-results/resolution-impact.json`.

No hardware-specific threshold is imposed by default. Set `PERF_MIN_FPS=45` to fail below 45 FPS,
`PERF_VIEWPORT_WIDTH` / `PERF_VIEWPORT_HEIGHT` for another viewport, and
`PERF_DEVICE_SCALE_FACTOR` for another density.

## How the tests get their numbers

The engine ships **no test code**: a production build contains zero measurement
machinery (`grep` the bundle for `performance` attributes to confirm). The one
exception is a four-value dev readout, `src/wall/dev-readout.ts`, called behind
`if (import.meta.env.DEV)` so the branch and the module are dropped from the
bundle:

| Attribute | Why it must come from inside the page |
| --- | --- |
| `data-performance-frame` | Timer for "did a paint happen"; a test cannot see the canvas loop otherwise |
| `data-performance-paint-ms` | Main-thread cost of one `paintWall` call |
| `data-performance-posters` | Copies drawn this frame, used as a liveness signal |
| `data-performance-pixel-ratio` | Backing ratio, cross-checked against `canvas.width / clientWidth` |

Every other signal is derived in the test from real behaviour, so the app never
reports on itself:

| Question | How the test answers it |
| --- | --- |
| Which encode is drawn? | Tracks **image** requests for `*-wall.webp` vs `*-detail.webp` (module requests excluded) |
| Is a poster under the pointer? | Reads the viewport cursor (`pointer` / `grab`) |
| Did the flight keep its artwork? | Samples the `<img src>` through the animation and asserts one value |
| Are row sequences distinct? | Imports `buildRows` from `src/wall/layout.ts` with the real artwork |
| Did the dialog move? | Measures boxes with `getBoundingClientRect`, checks `scrollHeight`/`scrollWidth` |
| Did the driver reach the top zoom tier? | Records the poster-image requests the session made |

There are no vision models, no OCR, and no screenshot snapshots in the suite:
every assertion is a number, a string, a request, or a box. Pixel comparison
would be added with `toHaveScreenshot` only if the design stopped changing.

## What the demo exercises

- Posters are grouped by the build-time width/height ratio (`< 1` portrait, `>= 1` landscape), sorted within each family, and distributed into alternating row families. Each row of a family takes its own contiguous run; when the row count outgrows the family the run wraps around and skips a start another row already owns, so raising the row count never paints the same sequence on several rows.
- A single canvas paints the repeated rows. Each frame computes only the poster copies whose rotated bounds overlap the viewport, so zoom changes never add or remove poster DOM nodes and every repeat shares one motion clock.
- Every row repeats its ordered sequence by whole row periods; the vertical stack repeats by its whole stack period. Rows move in alternating directions, while every row uses the same tilt sign. The wall zooms out to 60%. The finished portrait uses its own fit scale.
- The canvas lazy-loads two optimized WebP encodes per poster — a `-wall` file at 900 px, plus a `-detail` file as wide as the source allows (up to 1800 px) when that is meaningfully wider — and reuses each decoded image across all repeated copies. The performance suite compares the wall with test-only 72 px responses under identical interactions; the test images are generated in `test-results/` and are not part of the app build. Each copy is clipped to an 8 px radius — or painted square once that radius falls under two device pixels — and draw records are reused for click hit-testing.
- One button flies the wall into a fixed portrait. Each block is a rectangle of the target holding one poster — the whole artwork or a square window of it — and the block's poster, source window and silhouette alpha were decided at build time from the artwork's own pixels (see [the portrait plan](#the-portrait-plan--scriptsmosaic-ts)). No colour is blended over the artwork. The camera eases both zoom and pan to the framing, so the view *shrinks* into the portrait instead of cutting to it, and the framing is fixed: the finished image is the same size on screen whatever zoom the visitor pressed it at.
- The entrance is one recorded camera move over one field of posters, all at the same size. It opens on the wall, each poster lifts up and inward once the widening camera has reached it, and the camera pulls back until the portrait fills the frame — assembled patch by patch from the posters that fly in and land on it, every one of them visible as a flight first. The live wall is only held under it for its first 280 ms, so the recording's own wall is what the eye follows.
- The settled portrait is baked once into an offscreen canvas at the current zoom and screen density, then blitted. Painting every block from scratch measured 12–23 ms per frame; the bake makes a frame a single blit. While the camera moves the bake is scaled (momentarily soft, which reads as motion blur) and re-rendered the instant it settles.
- The portrait has no hover title. It is a still image, and the wall's titles are painted into the canvas, so a title would mean repainting the whole surface on every pointer move. The cursor still changes over a block, resolved from the records of the last paint, so the click affordance survives without a single extra paint: 60 pointer moves over the settled portrait measured 0 repaints.
- Every block is a complete artwork at its natural aspect, packed into 200 abutting bands. Where a band's remainder is narrower than the narrowest poster it is left empty (2–3 % of the figure) rather than spread into gutters, which measured better. Nothing is cropped and nothing is tinted, so a zoomed-in block is exactly the poster.
- Drag or scroll to pan the finished portrait freely, even at fit zoom. **Reset camera** centres the full portrait at the current viewport size.
- Blocks abut with no gap and no corner radius, so a zoomed-in view shows the artwork rather than a grid of cards, and the export has no seams to fill.
- The settled portrait is still an interactive surface: clicking a block opens the poster card, which is how a visitor zooms in and finds out which artwork built a part of the image.
- **Save PNG** renders the plan a second time into a 3 072 px-wide offscreen canvas with a transparent background. It is not a canvas screenshot, so the file does not depend on the window size, the device density, or which blocks happened to be on screen.
- Every cell is painted straight from its decoded source, at the size the camera asks for. There is no second (pre-baked strip) path: a strip is baked at one density, so it must be stretched as the zoom changes, and switching between the two paths cost a cold raster pass in the middle of a gesture. Direct drawing is cheap at both ends — the browser caches a scaled copy per image and scale, so a settled wall costs ~1 ms per frame at normal zoom and ~3 ms with 1600 tiny posters at `0.18×`.
- The wall stays on the 900 px file until the widest visible cell needs more device pixels than it has (which on a 2× screen happens around 1.5× zoom), then swaps to the detail file with a small hysteresis band so a slow zoom does not reload twice. While a detail file downloads, its cell keeps drawing the wall decode, so the swap never flashes an empty placeholder. Measured on a 1440×900 2× window at maximum zoom, the drawn source went from 1.67× stretched to 1.25×, and where the artwork has no larger original that residual stretch is the source's own ceiling.
- Decoding is started with `HTMLImageElement.decode()` as soon as a file arrives, not inside `drawImage`. Decoding a 1800 px image during a draw blocked that frame for ~150 ms, so the first zoom into the detail tier stuttered; decoding ahead cut the worst paint to ~13 ms (one frame per image still lands outside the frame budget, which is the remaining cost of the sharper encode).
- Hovering a poster paints its title into the canvas. Leaving the wall or the window clears that hover, so posters scrolling under a parked cursor no longer keep revealing titles.
- Clicking a poster records its screen position and angle, then flies an HTML image copy into the modal. It follows the existing dialog timing: a 600 ms poster flight, scrim/card fades after 300 ms, and text after a further 220 ms. Closing reverses the sequence: text out for 190 ms, surfaces out over 230 ms, then the poster returns in 540 ms.
- The flight copy is laid out at the dialog's poster box and starts underneath the canvas cell: one uniform scale plus a centre-to-centre offset carries it in, so the artwork's aspect ratio never changes and the end state is the dialog image's own box at identity transform. The handoff therefore cannot resize, shift, or re-rasterize the art. Closing animates the same transform in reverse, and both ends keep the 8 px corner radius.
- The dialog's height comes from its content: the card hugs the artwork plus its own padding, so a landscape poster no longer leaves empty bands above and below it. Only `max-height` (90 % of the viewport, with `overflow-y`) constrains it on short screens. The text column stretches to the poster's height so its actions can sit on its own bottom edge.
- The dialog's poster column is derived from the artwork ratio: portrait and square art keep the original 36% share, and landscape art grows it up to 64% with a matching width cap, so wide posters use the horizontal room instead of sitting in a fixed narrow column. The poster is still height-capped by `60dvh * aspect` and never overflows its column.
- The dialog's secondary actions (open the tour page, switch the interface language) close the text column rather than the card: a hairline divider, muted mono type, and no filled accent button. The column stretches to the row height and its content is centred with `margin-block: auto`, so the facts stay optically centred while the actions sit on the column's bottom edge — they do not span the whole card and do not sit beside the facts.
- Every row uses the same tilt sign, independent of its travel direction; parallel rows stay parallel and do not open alternating wedges.
- The canvas adapts its backing pixel ratio to zoom, scaled by the device's own density: at normal zoom it always matches `devicePixelRatio` (capped at 3×), so a 3× phone is never shown a 1.5× upscaled backing store, which is what made the wall look soft next to the dialog image. At low zoom it drops to half the device density (0.5×…1× tiers), where posters are only a few pixels tall and extra backing pixels cost fill rate without visible gain. One cached decoded source per poster feeds every copy, so the wall never re-encodes artwork.
- The wall uses one canvas and does not allocate one compositing layer or event target per repeated poster.

## Code map

Two layers, deliberately kept apart:

- **Engine** — `src/wall/`: framework-free TypeScript. No Vue import anywhere, so it can be
  read, tested, or lifted into another project on its own.
- **UI** — `src/components/` + `src/App.vue`: Vue components with their own scoped styles. The
  page composes them and holds the few values they share.

| Path | Responsibility |
| --- | --- |
| `src/wall/types.ts` | The records the engine passes around: `Poster`, `Row`, `DrawnPoster`, `SourceBox`. |
| `src/wall/config.ts` | Every tunable number with the reason it has that value (zoom tiers, source widths, motion timing). |
| `src/wall/geometry.ts` | Repeating-offset wrap, rotated hit-testing, nearest-poster fallback, viewport culling, record snapshots. |
| `src/wall/layout.ts` | Family split, per-row sequences, cell placement, row periods — the "what does the wall contain" half. |
| `src/wall/camera.ts` | Target vs eased zoom, pan, and the per-frame easing step. |
| `src/wall/images.ts` | Lazy decode cache for the two encodes, with per-cell fallback while a sharper file loads. |
| `src/wall/renderer.ts` | `paintWall(scene)`: one pure function that paints a frame and returns what a click can hit. |
| `src/wall/paint.ts` | Painting primitives shared by both surfaces: the corner-radius threshold, the smoothing filter choice, a poster crop, and the hover title. |
| `src/wall/mosaic.ts` | The portrait in world space: block rectangles, the fixed framing, the pan limit, the still-image and per-block painters, and geometric hit testing. |
| `src/wall/mosaic-export.ts` | Re-encodes the prerendered portrait as a transparent PNG. |
| `src/wall/assembly-bridge.ts` | Maps the live wall camera into lab `framingOverride` for mosaic enter. |
| `src/wall/input.ts` | Drag, pinch, wheel, hover, keyboard — reports intent, never paints. |
| `src/wall/wall.ts` | `PosterWall`: owns the canvas, the settings, the source tier and the single `requestAnimationFrame` loop. |
| `src/wall/dev-readout.ts` | Four frame numbers the test suite cannot observe from outside; dev-only, dropped from production builds. |
| `scripts/posters.ts` | Encodes both WebP variants and builds the `virtual:posters` module text; also reads the encodes back for tooling. |
| `scripts/mosaic.ts` | Analyses the target portrait and every poster, packs the blocks into bands, and builds the `virtual:mosaic` module text. |
| `scripts/portrait-flight.ts` | The entrance animation: `FLIGHT_OPTIONS` (every knob), the poster field, the landing pairing and the camera, plus the frame renderer. Edit here to tune. |
| `src/lab/` | The animation lab: a still wall, the framing maths, and a Vue page (with a router) you can step frame by frame (`/lab.html`). |
| `scripts/portrait-assets.ts` | Renders the portrait, its detail tiles and the recorded flight at build time and encodes them as WebP. |
| `mosaic-source/hatsune-miku.png` | The portrait the mosaic has to read as. A build input only: the browser never downloads it, it receives the plan derived from it. |
| `src/posters.d.ts` | Hand-written type contract for `virtual:posters`; committed so a fresh clone type-checks before any asset exists. |
| `src/mosaic.d.ts` | Hand-written type contract for `virtual:mosaic`, for the same reason. |
| `src/portrait-meta.d.ts` | Type contract for `virtual:portrait-meta`, the plan's geometry without its rendered assets. |
| `scripts/vite-plugin.ts` | The `poster-wall` plugin: serves the virtual module, re-encodes on a source change. Shared by `vite.config.ts` and `vitest.config.ts`. |
| `scripts/cache-keys.ts` | Granular content keys for the plan, portrait assets, wall frames, slots, module text and assembly cache. |
| `scripts/assembly-queue.ts` | Measures the site poster queue's colours/aspects for slot matching, kept separate so its code hash is part of only the slot key. |
| `vite.config.ts` | Two plugins: `posterWall()` and Vue. |
| `tests/` | `unit` tests (`*.test.ts`) and `browser` tests (`*.browser.test.ts`), plus the harness and the Node-side measurement sessions. |
| `vitest.config.ts` | The two projects, the custom browser commands, and the shared browser options. |
| `src/components/WallStage.vue` | Creates the wall, forwards the panel's settings as props, re-emits `open` / `zoom`. |
| `src/components/ControlPanel.vue` | Rows, speed, tilt, zoom and the language buttons. Fully controlled via `v-model`, no state of its own. |
| `src/components/PosterDialog.vue` | The tour card. Mounts on open, plays the flight, shows series/dates/shows/cities, and keeps the tour link + language switch at the bottom of the text column. |
| `src/components/LanguageMenu.vue` | The dialog's language dropdown: Reka UI trigger + portaled menu, plus the real `Languages` icon. |
| `src/composables/usePosterFlight.ts` | The FLIP choreography (fly in, fade the card, fly home) in one place. |
| `src/i18n.ts` | Copy for five languages plus the active-locale ref. |
| `src/tour-info.ts` | Dialog facts (dates, shows, cities, tour link) joined to posters from a committed snapshot. |
| `src/App.vue` | Composition only (~110 lines): the shared values, the open/close handoff, the top bar. |

Libraries: [`reka-ui`](https://reka-ui.com) for accessible primitives (the dropdown) and
[`@lucide/vue`](https://lucide.dev) for icons. Both are headless: the dark visual design stays
in each component's scoped CSS instead of fighting a themed kit.

Rough call graph for one frame:

```text
WallStage (props) → PosterWall.frameTick → Camera.advance → paintWall(scene)
                                                          ├─ RowTiles.tileFor (only when stale)
                                                          │    └─ PosterImages.imageFor
                                                          └─ hit-test records → emit('open')
```

Interaction path for a click:

```text
WallInput.click → WallHost.onOpen(snapshotPoster(record))
                → WallStage emit('open') → App.openPoster
                → PosterWall.beginLift(cell)  +  PosterDialog mounts
                → usePosterFlight.playIn(sourceBox)
```


## How the core algorithms work

Short explanations of the parts that are not obvious from reading a single function. Each
heading names the file to open; the greppable symbol is in the text.

Suggested reading order if you only want the interesting parts:

1. `wall/types.ts` (the records) → `wall/renderer.ts` (one frame) → `wall/wall.ts` (the loop).
2. Then §1–§3 below, which are all inside `paintWall`.
3. `wall/layout.ts` (§4) shows where the rows come from; `composables/usePosterFlight.ts`
   (§9) is the only DOM-heavy algorithm in the project.

### 1. An infinite wall from a finite poster list — `renderer.ts` (`paintWall`)

A row is a sequence that repeats forever. Its repeat length is `row.period` (sum of cell widths
plus gaps), so every painted copy is addressed by one integer:

```text
copyStart = copyIndex * row.period + rowOffset     // row-local x of this copy
rowOffset = wrap(pan.x + rowTravel[row], row.period)
```

Rows stack in the same way, one full stack every `stackPeriod`:

```text
rowCenterY = tileIndex * stackPeriod + rowBaseY
```

The painter therefore never walks a growing list: it *chooses* which `tileIndex` and `copyIndex`
range to visit (`renderer.ts:131-141`). `wrap()` (`geometry.ts:15`) keeps the offsets inside one
period, which is what stops the numbers from drifting into float imprecision after hours.

### 2. Culling: which copies can the user even see? — `renderer.ts` (`paintWall`)

The viewport is a rotated rectangle in world space. For each row the painter solves for the
smallest range of copies whose rotated bounds still touch it, then paints only those:

```text
centerXLimit  = halfWorldWidth + maxHalfX / |cos θ|     // widest reach of a tilted row
firstTile     = ceil ((-reach - panY - rowBaseY) / stackPeriod)
lastTile      = floor(( reach - panY - rowBaseY) / stackPeriod)
firstCopy     = ceil ((-centerXLimit - rowOffset - row.maxCellCenter) / row.period)
lastCopy      = floor(( centerXLimit - rowOffset - row.minCellCenter) / row.period)
```

Two narrow bounds keep it tight: `maxHalfX/maxHalfY` (per row, from the widest cell) and
`minCellCenter/maxCellCenter` (row-local first/last cell centre). This is why zooming out costs
proportionally more work but never allocates DOM: the cost is "artwork on screen", not "artwork
in the catalog".

### 3. One paint path, sized by the camera — `renderer.ts` (`paintCell`)

Every visible copy is one `drawImage` of the decoded bitmap into the poster's cell. The cost,
measured on a 1440×900 2× window, is ~1 ms per frame at normal zoom and ~2–3 ms with 1600 tiny
copies at the minimum zoom — the browser keeps a scaled copy per (image, scale), so a settled
frame is a cache hit.

The cell has two shapes, decided by the corner's size in *device* pixels:

```text
rounded = POSTER_RADIUS * deviceScale >= SQUARE_CORNER_BELOW_DEVICE_PX   // 2 device px
```

A rounded cell needs a path and a clip, so artwork cannot spill past the corner. The cell's fill
(`#30343e`) is painted **only when the artwork has not decoded yet**: it exists so a loading wall
shows cards rather than holes, and once the image is there it covers the very same rounded rect,
so filling first would only composite the antialiased edge twice.

Far out, the corner is under two device pixels — a notch, not a curve — and there are ~1600 of
them: measuring the same wall rounded against square gave 15.7 ms versus 5.9 ms per frame, the
largest single cost in that zoom range. So the square path is one `drawImage` (plus a `fillRect`
placeholder while a file decodes) with no path and no clip, and the click record reports
`radius: 0` so the shared-element flight starts from the shape that was actually on screen. A
3× screen keeps its corners at a zoom where a 1× screen drops them, because device pixels are
what decide whether the curve survives rasterisation.

Smoothing quality is chosen per draw, from the ratio between the source pixels and the pixels
being painted:

```text
ratio = image.naturalWidth / (cellWidth * deviceScale)
quality = ratio > 1.5 ? 'high' : 'low'
```

`high` is a windowed filter that pays off only on a large downscale; using it for upscales (high
zoom) or mild downscales cost a filtered rescale of every poster every frame — 18 fps instead of
60 fps on a 3× screen at maximum zoom.

### 4. Giving every row its own sequence — `layout.ts` (`familyRows`)

Posters are split into portrait/landscape families and rows alternate between them. Within a
family each row owns `slots = ceil(family.length / rows)` consecutive posters, advancing and
wrapping around the family:

```text
slots = min(family.length, ceil(family.length / rowTotal))
start = (rowIndex * slots) mod family.length
while (start is owned && a fresh start exists) start = (start + 1) mod family.length
```

Without the "already owned" walk, a row count that outgrows the family would wrap onto row 0's
start and paint the same sequence three times on one screen (the old bug). Contiguous slices are
kept whenever they fit, so a normal row count reads as an ordered run, not a shuffle.

### 5. Camera easing — `camera.ts` (`Camera.advance`)

`targetZoom` is what the slider/gesture asked for; `zoom` is what is painted. Each frame moves
the painted value a fraction of the way, using a frame-rate independent exponential step:

```text
zoom += (targetZoom - zoom) * (1 - exp(-deltaMs / 100))
```

Snapping below `0.001` lets the loop stop when nothing is left to animate. The frame delta is
clamped to 64 ms so returning from a background tab does not lurch.

### 6. Backing-store resolution — `config.ts` (`fullCanvasPixelRatio`)

The canvas is drawn at the screen's own density, or the browser upscales it and the whole
wall looks soft (this was the 3×-phone bug: a hard cap of 2 halved the density).

```text
ratio = min(3, max(1, devicePixelRatio))
```

Idle wall and mosaic both keep that density at every zoom. Dropping the backing store at
0.60× / 0.35× used to save fill rate, but each step reallocates the canvas and re-rasterises
the wall, which hitchs after a zoom settles. Canvas painting stays within budget without that
drop.

### 7. Source-tier switching — `wall.ts` (`refreshSourceTier`), `images.ts`

The wall stays on the 900 px encode until the widest visible cell needs more device pixels:

```text
required = rowHeight * widestAspect * zoom * deviceDensity
required > 900        → switch to the detail encode
required < 780        → switch back to the wall encode   // hysteresis, avoids a double reload
```

The switch never flashes an empty cell: `PosterImages.imageFor` returns the *other* tier's
decode while the new file downloads, so the swap never flashes an empty cell. The switch is also
deferred to the settled zoom, so a gesture does not change artwork mid-flight.

### 8. Hit-testing a tilted poster — `geometry.ts` (`hitTest`)

Painted copies are rotated by the tilt, so the point is rotated back into the poster's own frame
and compared against its half extents — one `cos`/`sin` per copy, no matrix allocation:

```text
localX =  dx * cos θ + dy * sin θ
localY = -dx * sin θ + dy * cos θ
hit    = |localX| ≤ width/2 && |localY| ≤ height/2
```

Iterating backwards matches what is on top, because the painter draws later copies last.

### 9. The shared-element flight — `composables/usePosterFlight.ts` (`playIn`, `playOut`)

The flying `<img>` is laid out at the **dialog's** poster box from the first frame. Only a
transform carries it to the wall cell, so the layout box never changes and the aspect ratio
cannot shift:

```text
scale = cell.width / dialogBox.width
dx    = cell.centerX - dialogCenter.x
dy    = cell.centerY - dialogCenter.y
transform: translate(dx, dy) scale(scale) rotate(cell.angle)  →  rotate(0) scale(1)
```

The end state is the identity transform on the dialog's own box, so the handoff to the dialog
image is pixel-identical — no resize, no re-rasterisation, no jump. Closing plays the same
transform backwards. Corner radii are interpolated in the same units (`cell.radius / scale → 8px`)
so corners keep their on-screen size.

### 10. Hover titles — `renderer.ts` (`paintTitle`), `input.ts`

The hovered poster's title is painted *into the canvas* after the wall, in the poster's rotated
frame, so no DOM node or tooltip is allocated per artwork. Because the title is not DOM text,
clearing the hover and switching language both have to trigger a repaint: `WallInput.clearHover`
→ `setHover(null)` → `schedule()`, and `App.vue` watches `activeLocale` → `wall.repaint()`.

### 11. Keeping the dialog card still — `components/LanguageMenu.vue`

The dialog is a scroll container (`overflow-y: auto`). A dropdown rendered *inside* it counts as
scrollable overflow the moment it overhangs the padding box, which added a scrollbar and shifted
a landscape card — the card is shorter than its content there, so the scrollbar appearing moved
the poster and the copy.

The fix is structural rather than numeric: Reka UI's `DropdownMenuContent` is portaled to
`<body>` and positioned with `floating-ui` (collision-aware, `align="end"`, opens upwards when
the trigger is near the bottom). It never enters the card's box model, so opening it cannot move
anything. `tests/dialog-language.browser.test.ts` asserts both halves of that: the menu is not a
descendant of `.dialog`, and every measured box is identical before and after opening it.

### 12. Deciding which poster goes where — `scripts/mosaic.ts` (`planMosaic`)

Every block of the portrait is one **complete poster** at its natural aspect, packed into 400
horizontal bands that abut with no gaps and no overlaps — ~43 800 blocks. The plan is stored
band-major, which is what makes shipping that many blocks practical:

```ts
{ size: [661, 1024], posters: [{ id, aspect, fill }], bands: [{ top, height, blocks: [[poster, left]] }] }
```

A band carries its own top and height, and a block only carries which poster and where it starts:
the width follows from the poster's aspect. That is **506 KiB** for the shipped plan, against
~3.5 MB for the same arrangement written per block and 820 KiB for the previous 200-band density —
higher density and a smaller download at the same time.

Coordinates are target pixels, not fractions, so the plan is still resolution-independent (the
runtime scales by one factor) and reads exactly as the packer laid it out.

The cost of this choice is measured and accepted. Mean OKLab distance against the target, lightness
weighted (1.0 is black against white):

| Approach | Mean ΔE | p95 |
| --- | --- | --- |
| Whole posters, no overlay, 400 bands (shipped) | **0.067** | 0.142 |
| Whole posters, no overlay, 200 bands | 0.065 | 0.142 |
| Whole posters with a 30 % colour overlay | 0.043 | 0.098 |
| A tiling of square windows cut from the posters (removed) | 0.013 | 0.034 |

The overlay is rejected: it brought the mosaic closer to the portrait by repainting the artwork, so
zooming in showed the wrong colours — the opposite of what a poster mosaic is for. The cropped tiling
is closer still, but every block was a fragment rather than a poster, so it was removed at the
user's request. What remains is the honest form of the idea: **the closest a portrait can get while
every cell is a real, uncropped poster.**

Other measured decisions:

- **A penalty for repeating the previous poster in a band.** Adjacent duplicates read as one doubled
  tile; the penalty removes them for ~0.0002 of error.
- **A soft quota, not a fairness term.** An even spread triples the error. A small bonus that only
  breaks ties when a poster is below its share puts 32–34 of the 34 posters in the picture at no
  measurable cost.
- **Ragged ends beat gutters.** When a band's remainder is narrower than the narrowest poster it is
  left empty (2–3 % of the area) rather than spread into gutters: 0.060 vs 0.073.
- **Density does not improve the per-block colour** — 200 bands measure 0.065 and 400 measure 0.067 —
  because a whole poster only ever offers one colour. What it improves is **structure**, which is
  what a viewer reads as likeness. Compared with the target at the size it appears on screen:

  | Bands | Blocks | Luminance correlation | Edge correlation |
  | --- | --- | --- | --- |
  | 200 | 10 973 | 0.923 | 0.391 |
  | 300 | 24 691 | 0.951 | 0.570 |
  | 400 (shipped) | 43 757 | **0.964** | **0.696** |
  | 600 | 97 903 | 0.975 | 0.825 |
  | 1200 | 276 940 | 0.928 | 0.562 |

  400 takes most of the gain while keeping bands ~16 world units tall, so a poster is still legible
  at maximum zoom. Past ~1000 bands the band height falls under one pixel of the source portrait and
  the packing starts losing rows — which is why 1200 is *worse* than 600.

`tests/mosaic.test.ts` re-plans from the real files and fails if the arrangement drifts past 0.08
mean, if a block leaves the target, or if two blocks in a band overlap.

### 13. Prerendering the portrait — `scripts/portrait-assets.ts`

The portrait is ~44 000 blocks. Painting them is what made the old entrance cost 23–26 ms per frame
and the settled view 12–23 ms. So the build renders the same plan three times:

| Asset | Size | Role |
| --- | --- | --- |
| `portrait-image.webp` | 4096 px wide, ~4.9 MB | The wide view and the export; a settled frame is one blit |
| `portrait-tile-*.webp` | 8192 px level, 2 × 3 tiles, ~15 MB total | Detail, fetched only when the view needs it |
| `portrait-intro.webp` | 1200 px wide, 24 frames × 85 ms, ~9.2 MB | The wall → assembled portrait entrance |

There is no reverse animation. A mirrored copy would cost another few megabytes for an exit that only
has to get out of the way, so leaving the portrait simply fades the wall back in over ~420 ms.

Frames are rendered on `@napi-rs/canvas` in Node and encoded by `sharp` from a vertical strip of raw
frames (`raw.pageHeight` plus `webp({ delay, loop: 1 })`), so no system binary and no screen
recording is involved. The whole set takes ~40 s to build once, then a fingerprint-keyed cache
reuses it across dev-server restarts and production builds
(`node_modules/.cache/nuxt/poster-wall/portrait-module.cache.ts`).

### Build cache

Each expensive build derivative has its own content key built from only the inputs that shape it
(`scripts/cache-keys.ts`):

| Artifact | Cache | Key inputs |
| --- | --- | --- |
| Poster and mosaic encodes | `poster-encodes.json`, `mosaic-encodes.json` | Source artwork bytes and encode settings |
| Portrait plan (`generateMosaic`) | `mosaic-plan.json` | Active poster kinds/bytes, mosaic target, plan code |
| Wall-frame flight binary (`bakeWallFrames`) | `wall-frames/wall-frames-<key>.bin` | Plan digest, geometry, semantic placeholder output, bake/lab code |
| Serialised slot module (`virtual:portrait-slots`) | `portrait-slots.cache.ts` | Plan digest, queue inputs, slot/queue code |
| Portrait image, tiles and intro animation | marker `portrait-assets.json` plus `src/generated/portrait-*` | Plan digest, poster bytes, render/flight code and config |
| Mosaic module text (`virtual:mosaic`) | `portrait-module.cache.ts` | Plan digest, module builder code, portrait geometry/timing |
| Browser assembly stream (`virtual:assembly-cache-key`) | IDB key derived from the above | Assembly schema, animation constants, plan/slots/frames |

A cache hit skips the 8–9 s plan, 3–4 s wall-frame bake and 25–30 s portrait render whenever the
inputs and source modules are unchanged. Registry files are hashed through their semantic outputs
(`listWallPosterKinds`, `posterWallPlaceholders`), so unrelated catalog rows, tour titles or helper
edits no longer invalidate expensive derivatives. All virtual modules share one plan promise, and
cached module text stores the package root as a placeholder, so a cache restored on another machine
(such as Cloudflare's CI) imports the files from the current checkout.

The cache always lives under `node_modules/.cache/nuxt/poster-wall/`. `src/generated/` WebP outputs
are mirrored into `generated/` there and restored when missing on a clean checkout, so content keys
can skip encoding and rendering on CI. Cloudflare's Workers Builds build cache automatically
preserves `node_modules/.cache/nuxt` for Nuxt projects (project-wide, 10 GB limit, purged 7 days
after last read), so enabling **Settings > Build > Build cache** in the Workers project restores the
encodes, plan, wall frames, slots and portrait files across CI builds. The first CI build after
enabling the cache still computes everything; later builds with unchanged inputs skip generation.
Note that `pnpm install` must leave `node_modules/.cache/nuxt` in place, which Workers Builds
handles after restoring its cache.

### The entrance itself — `scripts/portrait-flight.ts`

This is the file to edit when tuning the entrance. Everything it does is driven by
`FLIGHT_OPTIONS`, a single mutable object, and there is a live preview for it (see below).

**One flat plane, one poster size.** The wall and the loose posters drifting around the finished
picture are the same population, on a single plane. Every poster is exactly one cell tall, on the wall
and in the air, and nothing about a poster's size changes while it moves: the only thing that makes
posters smaller is the camera pulling back. A flight is purely a translation along an arc, so the
animation has no depth cue in it at all.

**One camera, cutting the wall out of a larger field.** The build lays out a single field of poster
cells several times the picture's size and animates a camera from deep inside it — where a handful of
rows fill the frame, which is what the wall looks like — back to the framing that holds the whole
picture and its margin. Because the camera widens, the field's outer members come into view at the
frame's edges instead of starting there. No second "background swarm" exists: the periphery is just
the part of the field the camera has not reached.

**A poster leaves only once the camera has reached it.** A cell's launch time is the moment the
widening frame first includes it, plus `wall.linger`. That single rule is what keeps the frame edges
populated to the very end — the frame is always showing posters that arrived moments ago — without a
schedule of its own that could empty the edges early or keep posters the viewer never saw.

**Every part of the picture arrives on a visible flight.** The picture is divided into **patches** the
size of one poster cell. Each patch only becomes visible when its own poster lands on it, and that
poster is always taken from *outside* the picture and from further from the centre than the patch, so
every landing is a visible journey inward. At the instant of arrival the poster is swapped for the
finished pixels on the same rectangle, at the same scale, so the seam is invisible: a poster arriving
*becomes* the picture there. Nothing about the portrait is ever drawn without a flight to explain it.

The cell that was covering a patch lifts a frame before that patch appears — and only a frame. That
ordering is what keeps the wall from opening onto the background: at the instant the patch is drawn,
the poster that was on it has barely moved, so the pixels appear underneath it and the poster then
glides away across a picture that is already there. An earlier version had the cover leave a whole
flight early, which left a cell-sized hole of background in the middle of the wall for four frames.
Every cover's flight is also squeezed to end on the last frame, so no poster is still in the air over
the finished picture.

Cells with no patch (the transparent margin, and the spare posters the patches did not need) fly in
too and dissolve into the middle, which is why the wall empties from its centre outwards.

A patch whose row ended short is filled by cropping the landing poster's own artwork horizontally —
never stretching it — and the source crop follows the narrowing rectangle, so the pixels-per-poster
ratio stays constant from the wall to the landing.

**No finished picture anywhere.** There is no still portrait, no prerendered mosaic layer and no
mask. The picture is drawn as the plan's own blocks, each gated on the arrival of its patch, so the
last frame *is* the portrait: it is what the arrived posters add up to.

The jitter and the landing pairs are plain `Math.random()`. Nothing compares two builds of the
animation — the test re-renders once and checks that *that* file is right — so a fresh stream per
build is the simpler choice; only the plan itself is deterministic, because a changed arrangement
would silently change what the portrait looks like.

The last patch appears before the final frame, and every flight is over by it. Ending the fill on the
last frame made the tail frames identical, and the WebP encoder merged them: the encoded frame count
dropped and the animation's duration no longer matched the `frames × frameDelayMs` the app waits for.

When the animation ends the runtime removes it and paints the still image **on the same frame**, with
no crossfade. Blending the two would show the finished portrait under the assembly, which is the
effect this animation exists to avoid.

### Tuning the entrance

```sh
vp run dev:lab                   # opens /lab.html on the dev server
```

The lab is where the motion algorithm is developed. The wall does not drift; the camera pulls back to
the framing at which **one wall poster is exactly the size of one poster inside the finished picture**
and then stops, and meanwhile posters fly in from outside the frame and land in the picture's slots.
The frame index is the state, so the scrubber and the `◀ / ▶` buttons park on any moment of the move,
and playing simply advances the index.

The default lab and `/series/wall` share a 60 fps timeline. Vite's `virtual:wall-frames`
stores sampled flight coordinates and arrival times for the slots in `virtual:portrait-slots`.
Both pages decode the asset once and read it by frame index. The lab switches to the editable
planner for field overrides. Free view clips posters to the animated camera unless **框外也画**
is enabled. See [Wall-only assembly](docs/wall-only-assembly.md) for the data layout.

World coordinates are labelled so the x axis origin sits on the opening look-at point: `startX` and
the anchor's `x` both read `0`, and the picture itself is centred at `PICTURE_CENTRE = (1181, 0)`
(`src/lab/shared/world.ts`), which is also where the camera's end pan comes from.

**Wall-only assembly.** There is **no wall behind** the finished picture and **no decorative crossers**.
The background stays empty. The only real wall posters are those in the opening patch (opening frame
plus pad on the sides and bottom); unmatched cells scatter out at a fixed NDC speed, while matched cells fly to reserved slots and switch to the target artwork on arrival. Initial-wall posters vary early travel with `openingBend`.
Wall flyers use panel `speedEase*` (time→speed → path). Drawing stops at `drawUntil` once a flyer
leaves the view. **Every moving poster stays level** and keeps its own aspect (`height × artwork
aspect`).

`docs/entrance-motion.md` describes the rules and the parameters; `tests/lab-plan.test.ts` asserts them
as numbers (one lander per slot, spawns outside the view, no spawn after the cutoff, the artwork rule,
the fill order).

The finished picture is **not** configurable: its row count (400 bands), aspect and framing share all
come from the plan and the app's own framing constant, and the canvas cannot change them. That is the
point — the camera frames the picture that exists.

All knobs and their legal ranges live in `src/lab/shared/normalize.ts` (`LIMITS`); the panel binds to
them by element id, so adding a knob means adding a `<label>` and one entry there.

**Two curves, one editor.** The 相机 section carries the **move** curve (x = move time, y = share of
the pull-back done, so the slope is the instantaneous speed) and the 装配 section carries the
**assembled-fraction** curve (x = fill time, y = how much of the picture is standing, so the slope is
the landing density). Both are the same `CurveEditor` over `shared/bezier.ts`, each with its own
labels and preset set (`先冲后收 / 线性 / 缓入 / 缓入缓出` for the camera, `线性 / 缓入 / 缓出 /
缓入缓出 / 强 S 形` for the assembly), each draggable and each with 复制参数.

**The assembled-fraction curve.** The 装配 section opens with a bezier editor: x is normalised fill
time, y is how much of the picture is standing, so the slope *is* the landing density. The schedule
is simply that curve inverted — rank `r` lands at `inverse((r + 0.5) / total)` — which is why there is
no density curve or prefix sum anywhere in the plan. Evaluation comes from `bezier-easing` (the
Firefox algorithm), so the four numbers are exactly what a CSS `cubic-bezier(...)` would do, and
dragging/clipboard/size handling are `@vueuse/core`'s `useDraggable` / `useClipboard` /
`useElementSize` rather than hand-rolled pointer code. Default is **linear**: the picture grows at a
constant rate, which is the easiest thing to judge while the assembly is being tuned.

**Three debug switches sit in the top bar** (`components/ViewSwitches.vue`), so they stay reachable
while the 计划 readouts are open: **自由视野** (`freeView`, swap only the preview camera), **直接落位**
(`assemblyOnly`, the assembly without any posters) and **只显示成品图** (`pictureOnly`, the finished
picture from frame 0 with no process at all, for reading the camera move). The last two are mutually
exclusive.

**Debugging the assembly on its own.** **直接落位** (`assemblyOnly`) is the middle switch.
With it on, nothing is spawned at all — no wall flyers, no opening
scatter — and each slot simply shows its target artwork at the moment the schedule says it fills.
Only the spawn half is cut: the fill order, the arrival curve and the length are untouched, so what
you are watching is the same assembly the full animation performs (measured: identical per-slot fill
progress at 21 sampled frames, and a plan build of 18 ms instead of 404 ms).

| Knob | Effect |
| --- | --- |
| `opening` | How tall a wall poster is on the first frame, as a share of the viewport. Decides the starting zoom and therefore how far the camera travels. |
| `startX`, `startY` | The opening camera's pan — the point it looks at is the negation. `startX` is `0` because the x axis origin sits on that point (`shared/world.ts`); the move always ends on `-PICTURE_CENTRE` (`(-1181, 0)`), the picture's centre. |
| `anchorX`, `anchorY` | The assembly's anchor in world coordinates: the seed of the fill order. Set independently of the opening camera; defaults to `(0, -29040)` — same vertical line as the opening camera, 220 below what it looks at. |
| `pullProgress` | Camera settle progress relative to `fillSeconds` (default ≈ 15/17.5). |
| `moveEaseX1`, `moveEaseY1`, `moveEaseX2`, `moveEaseY2` | Speed curve of the pull-back as CSS `cubic-bezier` control points — same editor, same presets machinery and same solver as the assembled-fraction curve. Default `(0.25, 0.9)` / `(0.39, 1)`: ~3.7× the uniform rate at the start, a standstill on arrival. |
| `panFollow` | How much of the pan the frame's growth allows (0–1, default 1); `0` = pull back only. |
| `fillSeconds` | Length of the whole animation (default 11 s). |
| `fillEaseX1`, `fillEaseY1`, `fillEaseX2`, `fillEaseY2` | The assembled-fraction curve as CSS `cubic-bezier` control points (default: linear). Drag it in the panel's curve editor; the presets are 线性 / 缓入 / 缓出 / 缓入缓出 / 强 S 形, and 复制参数 copies `cubic-bezier(...)`. |
| `speedEase*`, `pathEaseAffectsSpeed` | Wall-flyer path cubic-bezier; switch off = linear u. |
| `openingBend` | Amplitude of the early speed-change variation for initial-wall posters (default 0.5). |
| `openingPadRows`, `openingMatchMinProgress` | Opening patch pad and earliest fill progress that may match opening cells. |
| `nearMatchCount`, `nearMatchRadius` | First N fill ranks only pull wall cells within radius of the slot. |
| `rows` | The recorded wall itself. |

The camera readout prints the derivation, so a zoom that looks wrong can be explained rather than
guessed: viewport, row height, picture height, which axis limits it, and the division that produced it.

The tuning knobs for the *recorded* entrance live in `FLIGHT_OPTIONS` in
`scripts/portrait-flight.ts`; the build and the app both follow it, and the animation's length and
margin are published to the app from there, so nothing can drift.

Three things were tuned against measurements rather than guessed:

- **The fill is normalised by the figure, and runs to the last frame.** Scaling the wave by the
  picture's radius (which includes the transparent corners) or by the field's radius left the outer
  fifth of the schedule showing a completed portrait — the animation looked like it assembled and
  then froze. Scaling to the farthest patch that actually carries pixels, and ending the wave on the
  final frame, makes the picture assemble for its whole length. The test measures the revealed
  fraction at 0.5, 0.8 and 1.0 to keep it a ramp.
- **Departures are tied to the camera, not to a clock.** An earlier version emptied the wall on a
  schedule of its own and the settled framing was empty at the edges while the picture was still
  filling. Inverting the camera's own scale curve fixed it: a poster now leaves `linger` after the
  frame first includes it.
- **The camera must settle, not stop.** The test feeds `cameraScaleAt` the settle point and checks
  the scale is strictly decreasing up to it and exactly 1 afterwards, so a tweak cannot leave the
  view drifting through the fill or never reaching the framing.
- **The first frame must be a full wall.** It is drawn from frame zero and the test asserts its mean
  alpha, because a sparse opening frame reads as a fade-in rather than a wall.

`tests/portrait-assets.test.ts` re-renders the assets and asserts all of it: the encoded frame count
and width match `FLIGHT_OPTIONS`, every frame has content, the frames *converge* on the finished
picture, and the last frame matches the portrait block by block inside the animation's margin. It also
checks the rules that shape the animation — every poster is exactly one cell tall on the wall, in the
air and at its landing; every block has a reveal time, so nothing in the picture can appear without a
poster arriving to put it there; and the fill is still running on the last frame, so the finished
picture is never shown assembled before the handover.

### 14. What the runtime does during the entrance — `wall.ts`

Nearly nothing, which is the point: every poster that moves is inside the recording.

```text
press → load plan + assets → decode intro.webp → mount the overlay over the portrait box
      → live wall fades out over `wallFade` (280 ms) as the recording's wall takes over
      → camera eases to the framing (320 ms time constant)
      → at `introMs`: drop the overlay, paint the still image on the same frame
```

The overlay is placed at the portrait's box times `margin`, which on the shipped numbers is 96 % of the
viewport wide and 110 % tall — so the recording's opening wall covers the screen and the live wall
behind it is only visible in slivers that have faded out by then.

Measured at the shipped density: press to first animation frame **210 ms**, entrance paint p50
**0.2 ms** (was ~25 ms painting thousands of moving posters).

The 4.9 MB still image is **decoded in the background**: the entrance needs only the animation, so
the press does not wait for it, and the image arrives under the animation long before the handover. If
it has not arrived within 2 s the wait is abandoned and the blocks paint the portrait instead — they
come from the wall's own decoded artwork, so a slow connection degrades rather than showing a blank
frame.

The handover is a swap, not a crossfade: the overlay is removed and the still image is painted on the
same frame. The recording's last frame *is* the portrait, so the change reads as a jump in sharpness
(760 px scaled up → 4 096 px) rather than as a change of picture; a fade would show the finished
portrait underneath the assembly. The overlay is a DOM element moved by a single `translate`/`scale`
transform each frame — `will-change: transform`, no layout — because a canvas cannot drive an animated
WebP's frames predictably.

### 15. Settled: one blit, or blocks when the image runs out of pixels — `wall/mosaic.ts`

`paintPortrait` draws the whole portrait with one `drawImage`; `paintMosaicBlocks` paints the blocks
individually. Which one runs is decided by whether the image is upscaled:

```text
zoom <= 0.75   → the whole image, one blit
zoom >  0.75   → the detail tiles under the viewport   (back below 0.62)
zoom >  1.6    → the blocks themselves                 (back below 1.35)
```

Three sources, each cheaper than the next at the zoom where it takes over:

| Tier | What it draws | Per frame, measured |
| --- | --- | --- |
| image | the whole portrait, one `drawImage` | **0.1 ms** |
| tiles | 2–4 tiles under the viewport | 0.0–0.1 ms |
| blocks | the visible cells, painted by hand | 4–12 ms |

The middle tier is the fix for the stutter that used to happen at ~70 %: that was the old code
jumping straight from the single image to ~7 100 individually painted blocks. Tiles are 2 px per
world unit, so they stay sharp well past that zoom, and only the tiles under the viewport are
downloaded — panning costs a couple of files, not the whole high-resolution portrait. Blocks are
still last because theirs is the only cost that grows with the number of cells on screen, and by
1.6× zoom that number is down to a few thousand.

Two consequences of painting a prepared image rather than blocks:

- **Hit testing is geometric.** Neither mode keeps draw records, so a click or hover resolves
  against the plan's rectangles (`hitTestBlock`, ~11 000 cheap comparisons, only on input). The
  result is converted back into the record the dialog's flight expects (`blockToDrawn`).
- **The lift hole is punched, not skipped.** The still image cannot omit one cell, so `paintPortrait`
  redraws the portrait and then clears the lifted block's rectangle with
  `globalCompositeOperation = 'destination-out'`. At that framing the portrait is the only thing on
  the canvas, so the cleared area is exactly the gap the flying copy fills.

Export re-encodes the complete portrait regardless of pan and zoom (`mosaic-export.ts`), so the downloaded file cannot disagree with the screen.

Measured before and after, on a 1440×900 2× window:

| | Before prerendering | After |
| --- | --- | --- |
| Press → first animation frame | ~1.5 s | 210 ms |
| Entrance paint per frame | 23–26 ms | 0.2 ms |
| Settled paint per frame | 12–23 ms | 0.1 ms (image) / 12.2 ms (blocks) |
| Flights built | ~10 973 | 58 |
| Exit to wall | ~1.3 s | 420 ms |
| Download on first press | none | ~8.2 MB (4.9 MB image, 2.8 MB animation, 0.5 MB plan) |
| Download when zooming in | — | ~2–6 MB of tiles, only those under the viewport |

The slack the prerendering bought went into **density**: 200 → 400 bands, and with it luminance
correlation with the target from 0.923 to 0.964 and edge correlation from 0.391 to 0.696.

## Build-time image preparation

`scripts/posters.ts` encodes the artwork and `vite.config.ts` exposes it as the virtual module
`virtual:posters`. Per poster, one canonical shape is derived from the source ratio rounded to
whole pixels at wall width, and `sharp` is asked for exactly that pixel size with `fit: 'cover'`:

```text
wallWidth  = min(900, sourceWidth)                  // never upscale a small original
wallHeight = round(wallWidth × sourceHeight / sourceWidth)
aspect     = wallWidth / wallHeight                 // what the module publishes
detailWidth  = min(1800, sourceWidth)               // only shipped when wider than the wall file
detailHeight = round(detailWidth / aspect)          // derived from the wall ratio, not the source
```

Because the requested size *is* the canonical ratio, `cover` scales both axes by the same factor and only trims the sub-pixel sliver that the rounding created, centred. A width-only resize instead rounds the same number the other way and squashes the artwork by up to 0.115% — that stretch used to be baked into every file. Deriving the detail height from the wall ratio also keeps the two encodes commensurate: for a 1800-wide detail it is exactly twice the wall file, so a tier switch cannot change the scale at all, and everywhere else the leftover is under 0.053% (0.33 px of height).

One ratio therefore drives the wall cell, the flight copy, and the dialog box, and `tests/poster-assets.test.ts` re-checks it against the generated pixels.

### Why a virtual module instead of a JSON manifest

The plugin writes the encodes to `src/generated/` (gitignored) and serves a module made of real
`import`s:

```ts
// what `virtual:posters` looks like at build time
import wall0 from '/src/generated/end-of-summer-39-2012-wall.webp'
import wall1 from '/src/generated/galaxy-live-2020-wall.webp'
import detail1 from '/src/generated/galaxy-live-2020-detail.webp'
export const posters = [
  { id: 'end-of-summer-39-2012', title: '…', aspect: 0.806, src: wall0 },
  { id: 'galaxy-live-2020', title: '…', aspect: 0.7072…, src: wall1, srcHigh: detail1 },
]
```

Why that matters, versus publishing `poster.src = '/generated/x-wall.webp'` strings:

| | `public/` + JSON manifest | `virtual:posters` |
| --- | --- | --- |
| Vite sees the asset | no | **yes** |
| Production URL | bare name, never changes | `assets/x-wall-<hash>.webp`, `cache-control: immutable` safe |
| Missing file | build succeeds, runtime 404 | build fails |
| Type of `posters` | `as Poster[]` cast | real types from `src/posters.d.ts` |
| `base` other than `/` | breaks (absolute public path) | follows `base` |

`src/posters.d.ts` is hand-written and committed: the module only exists while Vite runs, so a
fresh clone — where `src/generated/` has not been produced yet — would otherwise fail `vue-tsc`
with *Cannot find module 'virtual:posters'*. The declaration is the contract; the plugin only has
to satisfy it.

Two constraints shaped this design. Rollup's `this.emitFile({ type: 'asset' })` cannot be used —
it throws *not supported in serve mode*, because the dev server has no bundle step and the
browser must be able to `GET` the bytes. And `import.meta.glob` was rejected: a missing file then
resolves to `undefined` at runtime instead of failing the build. Note that in dev every asset is
also fetched once as a JS module (`?import`); that request carries no image bytes, which is why
the tests filter on `request.resourceType() === 'image'` when they count downloads.

The showcase is intentionally smaller than the parent site's production wall. The parent project has its own catalog-specific placement, duplicate-artwork avoidance, data loading, and full dialog behavior; this repo focuses on the reusable motion and loading pattern.

### The portrait plan — `scripts/mosaic.ts`

`posterWall()` serves two virtual modules now. `virtual:posters` is the encode manifest described
above; `virtual:mosaic` is the portrait plan, derived from those same posters plus
`mosaic-source/hatsune-miku.png`:

```text
target  → analyse at full resolution
poster  → resize to 640 px wide                → 18 × 18 square windows at 0.36 of the short side
whole   → pack complete posters, natural aspect, 200 bands, ragged ends, no gaps
crop    → tile the portrait with square windows, 82 × 128 grid, no gaps, no overlay
match   → weighted squared distance in OKLab   (lightness 0.7) + a penalty for repeating
quota   → every poster appears (a tie-breaking bonus while packing)
render  → one image + two animations, on @napi-rs/canvas
output  → one lazy module: { aspect, posters[], cells[] } plus three asset URLs
```

Three properties matter:

- **The browser never downloads the target.** It is a build input; the app receives only the block
  plan and renders its three assets. The plan takes about 2 s and the assets a few seconds more,
  which is why they run at build start next to the encodes and are cached for the asset set. The
  module is ~820 KB of JSON plus three images, so the app imports it **lazily**, the first time
  someone presses the button.
- **Window averages come from summed-area tables over premultiplied alpha.** Each candidate window
  is four array reads, so 3 400 candidates × ~5 000 cells is a few milliseconds; premultiplying
  stops the transparent pixels around the figure from darkening the blocks that straddle its edge.
  A block's own coverage is kept as `alpha` and painted as `globalAlpha`, which keeps the hair
  edges soft instead of stair-stepped.
- **The numbers are measured, not tuned by eye.** `tests/mosaic.test.ts` re-plans from the real
  files and asserts the arrangement's mean/p95 colour distance, its geometry (inside the target, no
  overlaps), and that the whole catalogue appears. `README` §12–13 records the comparison tables and
  the asset checks.

Colour maths (sRGB → OKLab) comes from [`colorjs.io`](https://colorjs.io), a dev dependency: the
build needs a correct conversion for the search, while the shipped app only needs the resulting
numbers. The plugin watches both `posters-source/` and `mosaic-source/`, regenerates the affected
module, and forces a full reload because the module's text is otherwise unchanged.

## Asset provenance

The image files came from the parent project's existing poster catalog. See [`POSTER-SOURCES.json`](./POSTER-SOURCES.json) for the recorded source page, source URL, artist credit, and rights note where available. This is an unofficial fan reference demo and does not claim ownership of the artwork.

The portrait under `mosaic-source/` was supplied with the feature request. It is used only as a
build-time colour reference for the mosaic plan and is never served to the browser; the artwork it
depicts remains the property of its rights holders.
