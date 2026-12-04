# Visual design plan

Living visible design plan for this project’s web GUI. Agents update this file when UI meaningfully changes or when guidance here is wrong or thin. Broader product/scope history: [design.md](design.md). Runtime modules: [architecture.md](architecture.md).

## Product / brand

- Product name: Hatsune Miku Concert Setlist Statistics (`miku-concert-stats`)
- Platforms: web (Nuxt 3 + Nuxt UI 4 on Cloudflare Workers)
- One-sentence visual direction: dark-first catalog site with near-black surfaces, teal/magenta concert-stage glow, and data-led pages (home banner, rankings, timeline, tour detail) rather than a marketing landing stack.
- Dark theme first (default); light theme required. `@nuxtjs/color-mode` follows system when possible; header `UColorModeButton` toggles and remembers.

## Typography

- Display / hero: Nuxt UI / Tailwind stack already in use on the site (do not introduce Inter/Roboto/Arial as a new “AI default” layer on top).
- Body / UI: same design-system body scale as Nuxt UI components.
- Prefer expressive hierarchy within the existing system; avoid swapping the whole stack without a deliberate redesign.

## Color

- Design tokens: Nuxt UI `primary: miku`, `secondary: magenta` in `app/app.config.ts`; scales in `@theme` in `app/assets/css/main.css`.
- Accents: teal `#39C5BB`, magenta `#E12885` (radial glow on a fixed `-z-10` layer, not inside content, for contrast).
- Background: near-black dark canvas with subtle radial glow; light theme uses neutral page surfaces (e.g. banner stage `--home-banner-stage-bg` tracks theme).
- Character chips: optional cheer colors from `data/characters.json`.
- Avoid generic AI palettes (purple-on-white defaults, cream+terracotta broadsheet, etc.) unless product art direction explicitly calls for them.

## Layout principles

- First viewport / home: banner (tour posters) then compact site-wide stat tiles, then Upcoming — one reading order, not a dashboard of competing cards in the hero.
- Hero / banner: aligned to the page body column (`max-w-body` + same `px-4 sm:px-6` as the sections below); posters `object-fit: cover` filling that column by default (`--home-banner-poster-max-width: 72rem`); per-poster vertical focal point via `carouselYPercent` in `data/tour-posters.json` (`object-position: 50% Y%`, default `0%` / top); side fades only when the stage is wider than the image (hidden when the cover fills the stage/window width); no floating promo chips on the artwork.
- Global floating actions: feedback remains the only bottom-right pill (shifts left with `--ai-chat-inset` when the AI column is open). AI chat docks as a Nuxt-style right column that narrows the main page; open from the header AI control or Ctrl/⌘+I.
- One job per section / screen region (rank filters+table, timeline chart+filters, tour setlist).

## Motion

- Intentional motions: home banner carousel transitions; timeline/chart hover and filter panel open on narrow viewports; color-mode transition via Nuxt UI where present; poster wall reveal the instant each poster decodes (no fade-in: the pixels are painted opaque from insertion so a drifting, composited layer can never leave a downloaded poster blank), endless drift with alternating row directions, pointer drag and wheel scrolling that pan the wall endlessly in both axes, release momentum, a two-finger touch pinch (and ⌘/Ctrl + wheel) zoom that glides as one scaled plane (never a layout snap), hover pauses only that row and reveals its name; clicking a poster flies it into the tour dialog alone on the bare wall, and the card background + page dimming fade in only after it lands, followed by the basic info; closing runs in three beats — the text fades, the card surface and page dimming clear, then the (still opaque) poster flies back into its frozen slot and reattaches without a fade before the drift resumes; list-row expand — all gated by `prefers-reduced-motion` (Apple HIG: purposeful, interruptible, optional).

## Tour dialog tuning

Motion lives in one object at the top of [`app/components/SeriesTourModal.vue`](../app/components/SeriesTourModal.vue) → `MOTION`. All fades use `fadeEasing` and the poster flight uses `flightEasing`, so changing those two curves retunes the whole feel.

| Key | Meaning |
| --- | --- |
| `fadeEasing` | Curve for scrim / card surface / text fades (default `cubic-bezier(0.4, 0, 0.2, 1)`, ease-in-out). |
| `flightEasing` | Curve for the poster flight in and out (default `cubic-bezier(0.65, 0, 0.35, 1)`). |
| `backdropInDelay` | Wait after the click before the backdrop appears (ms); keep it at or above `flightIn` so the poster lands on the bare wall first. No flight (missing source box) skips the wait. |
| `scrimIn` | Page dimming fade-in (ms). |
| `surfaceIn` | Card background fade-in (ms). |
| `flightIn` | Poster flight from the wall into the dialog (ms). |
| `copyInDelay` | Wait after the backdrop starts before the text appears (ms). |
| `copyIn` | Text fade-in (ms). |
| `copyOut` | Text fade-out on close (ms); also delays the rest. |
| `surfaceOut` | Card background and scrim fade-out on close (ms). |
| `flightOut` | Poster flight back into its frozen slot (ms). |

The poster’s **corners are part of the flight** and are unified: `--poster-radius` (`0.4rem`, defined once in `app/assets/css/main.css`) is the radius on the wall posters and on the dialog poster slot, with no breakpoint override. The dialog divides that radius by the flight’s starting scale, then animates it back to the rest value — a transform scales corners with the poster, so this compensation is what keeps the corner exactly the same size on screen from the click to the landing (and back on close). One shared value means the flight never interpolates between two different radii; reduced motion skips the compensation.

Poster size inside the dialog is CSS, not JS: `.tour-modal__panel` sets `--poster-max-height` and `--poster-max-width`, and `.tour-modal__poster-wrap` derives its width as `min(var(--poster-max-width), calc(var(--poster-max-height) * var(--poster-aspect)))`. Raise `--poster-max-height` for a taller image (it currently caps portrait posters well below full height) or `--poster-max-width` for a wider landscape one; each breakpoint (`640px`, `1024px`, short-viewport `max-height: 620px`) overrides both.

## Poster wall tuning

All wall knobs live in one object: [`shared/poster-wall.ts`](../shared/poster-wall.ts) → `POSTER_WALL_CONFIG`. Edit it there and the wall picks the change up on reload.

| Key | Meaning |
| --- | --- |
| `gapX` | Horizontal gap between two posters in a row (px). |
| `gapY` | Vertical gap between two rows (px). |
| `speed` | Drift speed of a row (px/s); rows vary by ±`speedJitter`. |
| `speedJitter` | Per-row speed variation as a share of `speed`. |
| `rowHeightWidthRatio` / `rowHeightHeightRatio` | Row height from the viewport width / height (whichever is bigger). |
| `minRowHeight` / `maxRowHeight` | Bounds for the row height (px). |
| `minWidthRatio` / `maxWidthRatio` | Poster box width limits, as a multiple of the row height. |
| `portraitFirst` | Whether row 0 shows vertical posters or horizontal ones. |
| `minCellsPerRow` | Fewest posters a row may hold; a family never takes more rows than it can fill this way, so no row is one poster repeated. |
| `minPeriodViewports` | Shortest row period as a multiple of the viewport width (default 1). A narrower period repeats the same artwork inside one screen, so the layout spends more cells per row instead. Raise it to demand wider rows, lower it for more but denser rows. |
| `hoverPausesRow` | Pause the hovered row (default) or let every row keep drifting. |
| `zoomMin` / `zoomMax` / `zoomStep` | Page zoom range and the − / + step (applied as one transform on the wall plane). |
| `zoomSmoothingMs` | Time constant of the zoom glide after a button, key, or two-finger pinch step. |
| `barIdleMs` | Idle time before the top-left control bar hides (ms). |
| `dragOverscanRows` | Extra rows kept outside the viewport, per side, so zooming out and vertical panning never show a seam. |
| `dragThreshold` | Pointer travel (px) before a press becomes a drag instead of a click. |
| `dragMomentumMs` | Decay time constant for the glide that follows a drag release. |
| `loadMarginPx` | Extra margin (px) around the viewport that still counts as on-screen when choosing what downloads first. |
| `viewportLoadDelayMs` | How long (ms) the viewport-only load window lasts before the rest of the wall is allowed to download. |

Skeletons: the wall lays out from precomputed poster sizes (`data/poster-artworks.json` → `sizes`, written by `vp run posters:artworks`), so every cell — and the flat empty slot behind it — is already the poster’s exact shape before any image downloads. No images are preloaded to measure them. The first paint comes straight from the server render (positions are a deterministic function of the layout), so entering the tab shows a **drifting** skeleton wall (the same drift loop moves bones and posters; the bones have no highlight or shimmer) instead of a loading sentence. Loading order is `loadMarginPx` / `viewportLoadDelayMs`: posters on screen get a `src` immediately, the rest follow once the window closes, and each poster appears on its own as soon as it decodes. The image is **painted opaque from the moment it is inserted, with no fade-in** (and its flat slot is hidden by the reveal): a poster that starts at `opacity: 0` inside the drifting, GPU-composited wall could keep a stale raster, so a fully downloaded poster stayed blank until a hover wrote a style and forced the repaint. The reveal itself waits for `HTMLImageElement.decode()` — **downloaded is not decoded**: hiding the slot on `load` alone let the composited layer raster the poster before its pixels existed, which kept it blank for good, so the reveal (the style write that invalidates that raster) only happens once the image is ready to present. A 200 ms reconcile pass catches images that finished before their `load` listener was attached (and looks the `<img>` up on the DOM, because a source can be released after the poster's ref was recorded), so no downloaded poster can wait for an unrelated repaint.

Row order internals: posters are split by family (vertical vs horizontal art), each row is filled from one family, and duplicate artwork is detected by **file content** (`data/poster-artworks.json`) rather than path, because several tours reuse one image through different files. Every poster goes to the emptiest row that does not already hold its artwork, so duplicates land on different rows and rows stay balanced. A family’s row count is planned so each row’s `period` is at least `minPeriodViewports` viewport widths wide, then topped up to fill the viewport height while keeping `minCellsPerRow` — otherwise a narrow period wraps inside one screen and shows the same artwork twice. The stack always ends on an **even** row count (a row is added when the posters allow it, otherwise dropped): rows alternate drift direction and the stack wraps vertically, so an odd stack would put two same-direction rows at the seam and they would read as one wide row sliding left. Panning is endless in both axes: each row wraps by its own width, and its tiling copies are **anchored on whole periods** around the wrapped base (never a half period) so a zoom-out that needs one more copy extends the row instead of sliding it sideways — that half-period slide used to make the artwork under the pointer look swapped mid-zoom. The row stack wraps by `periodY` (one row pitch of gap at the seam) and is tiled vertically with an **odd, symmetric** tile count for the same reason, when the zoomed-out plane is taller than one period. Zoom transforms the whole plane, so poster size, gaps, and row count never change mid-zoom; dragging and wheel scrolling freeze the drift and hand the remaining speed to a short momentum glide.
- What not to animate: decorative glow pulsing that hurts contrast; gratuitous card entrance spam on data tables; auto-scrolling poster walls.

## Key screens

| Screen / route | Platform | Purpose | Notes |
| --- | --- | --- | --- |
| `/` | web | Home: banner (one slide per recent tour), stats tiles, upcoming | Poster max width / stage bg CSS vars on `HomeSetlistCarousel.vue` |
| `/rank` | web | Song appearance ranking | Filters + sortable table |
| `/timeline` | web | Series/year charts | Sticky rail at `rail` (91rem)+; floating filters when narrow |
| `/tours/:id` | web | Tour detail + setlists | Title + snake under links (left) / poster right (click → light lightbox); snake columns/width track section width; stop city/date labels centered under each numbered node (left and right columns); curated tour programme → one Magical Mirai-style table with `when_display` notes (no city A/B tabs); otherwise fingerprint groups may still tab; bottom prev/next tour links (global chronology by default; same-series when opened with `?nav=series` from a series page) |
| `/series` | web | Series + Tours overview | Series table unchanged; Tours list has hover-expand rows on hover-capable pointers → `/tours/{id}`; a touch screen has no hover, so there the list is opened by **tap**: tapping a row's **text** grows that row in place (one row at a time, and the page scrolls only enough to keep the grown row whole), tapping the **poster of a closed row** goes straight to `/tours/{id}`, and once a row is grown **the whole row** opens the tour — the grown row is never cropped because the poster is shown whole (`contain`) in a slot shaped to the artwork and the page is nudged after the row has grown; a fine pointer keeps its hover expansion unchanged; the “Poster wall” entry lives in the site header right after 时间线 (never folded into the header’s “more” menu), not here |
| `/series/wall` | web | Immersive tour poster wall (new tab) | `layout: 'blank'` — no header/footer; a **poster marquee**: rows drift slowly sideways with **adjacent rows moving in opposite directions**, each row tiles so it never runs out, and **vertical and horizontal posters alternate row by row**; a row holds posters of similar aspect ratio, landscape rows drift slightly faster than portrait ones, and two tours sharing one poster image are kept in different rows. Poster size and gaps are **constant** — nothing zooms on hover. The wall is **endless in both axes**: drag it or scroll the wheel (plain wheel / trackpad pans, a **two-finger touch pinch** or ⌘/Ctrl + wheel zooms) and the rows wrap smoothly, with release momentum and the drift frozen while dragging. On an odd stack the vertical seam would put two same-direction rows together, so the row count is always **even**, and copies/tiles are anchored on **whole periods** so a zoom-out that adds one never slides the artwork sideways. Names stay hidden while drifting and appear only on the hovered poster; hovering also pauses that row. The wall’s **first paint is a drifting skeleton wall** — no loading text and no shimmer inside the slots — because slot shapes come from the precomputed poster sizes; posters on screen load first, then the rest, and **each poster appears opaque on its own slot the moment it decodes** (no fade-in, so a decoded poster can never sit blank until a hover repaints it). Zoom (0.6×–2.2×) **glides as one transform on the wall plane** — the layout never snaps to a new row size — from a **two-finger touch pinch** (the spread since the gesture began), ⌘/Ctrl + wheel, `+`/`-`/`0`, or the − / reset / + controls. Clicking a poster **flies it into a centered tour dialog** (series, dates, shows, locations, tour link), flying alone on the bare wall first; the card background and page dimming fade in only after it lands, then the basic info. Closing plays three beats — **text out → card surface and dimming out → poster flies back** into its frozen slot and **reattaches it with no fade** before the drift resumes. The poster keeps **one corner radius everywhere** (`--poster-radius`, shared with the wall and the series list), and the flight divides it by its own scale so the corners never snap. The dialog has **no close button and no scrollbar** (scrim / Escape dismiss it) and scales up to a 60rem card with a 26rem poster on wide screens; its **action row** carries the tour link and, at its right edge, an icon-only language menu that folds out of a small popover above the dialog. The top-left control bar is a **hamburger by default**; clicking it reveals, left to right, a **close button (`×`)**, the series-page link (list icon, so it cannot read as “close”), icon-only zoom controls, and a **light/dark switch**. An idle visitor sees the menu fold back after 2.5 s and the bar disappear after 4 s; a press anywhere outside also folds the menu, and any activity brings the bar back. `?series=` / `?place=` scope it |
| `/series/:id` | web | Series index of tours | List rows → `/tours/{id}?nav=series` |
| `/admin/anomalies` | web (admin) | Maintainer anomaly dashboard | Per-kind / per-status / per-day counts, top paths and messages, newest 20 samples; kind palette fixed in `AdminAnomalyStats.vue` |
| `header AI dock` | web | Catalog Q&A + quick navigation | Docked right column (page narrows); Nuxt UI `ChatPalette` shell (`ChatMessages` + `ChatPrompt` + `ChatPromptSubmit`, `scrollbar-gutter: stable` so overflow never reflows) with miku-tinted user bubbles and AI-mark assistant messages; answers render Markdown with a typewriter reveal, a hover copy action, and in-app link navigation (external targets open in a new tab, so the dock never reloads away); presets appear only in the welcome state; the widget owns streaming scroll (pins to the very end, pauses when scrolling up, re-pins on send); transcript, status, and draft live in `useAiChatSession` (`useState`) and are cached in localStorage for 24h, so both route changes and a full reload keep the conversation while the dock itself starts closed; streamed `text/event-stream` replies; flat welcome preset list (text colour only on hover) and a borderless composer that grows with its content; remaining-turn counter under the composer; toolbar height mirrors the site header, copy / clear / close; Ctrl/⌘+I |

## Iteration log

| Date | Change |
| --- | --- |
| 2026-11-27 | Initial scaffold from new-repo-setup; seeded from existing `docs/design.md` / architecture notes |
| 2026-11-27 | Tour detail (`/tours/:id`) replaces show detail as the primary concert page; city tabs for multi-stop setlists |
| 2026-11-27 | Tour detail layout: poster on the right; stops as compact vertical timeline instead of a rigid list |
| 2026-11-27 | Tour stops: serpentine L→R snake path (4 cols default) under the header for a denser schedule |
| 2026-11-27 | Tour poster: one-click fullscreen `UModal` lightbox; snake numbered with continuous rails |
| 2026-11-28 | Tour poster lightbox shows retained `originalSrc`; page/banner use packaged WebP; multi-poster registry (UI shows first) |
| 2026-11-29 | Homepage banner poster Y focal point via optional `carouselYPercent`; tune at `/dev/carousel-poster-y` |
| 2026-11-29 | `/series` second table is Tours (not flat 演出); locations column lists stop cities |
| 2026-11-29 | Tour detail: bottom prev/next tour nav with neighbor names; series-scoped only via `?nav=series` from series pages |
| 2026-11-29 | `/series/:id` lists tours for the series (not flat 演出); links to `/tours/{id}?nav=series` |
| 2026-11-29 | Home banner: width matches `max-w-body`; side fades gated off when cover fills stage width |
| 2026-11-29 | Home banner slides are tours (not individual 演出); multi-stop tours collapse to one slide linking to `/tours/{id}` |
| 2026-11-29 | Home banner dots: index-order multi-slide scroll (no wrap across ends; intermediates pass through) |
| 2026-11-29 | Tour programme model: EXPO 2026 Europe single table; alt notes list concrete cities/dates (not A/B日程) |
| 2026-11-29 | Magical Mirai 2026 programme from Moegirl: 場替 日场/夜场 + 地替 浜松/大阪/东京 on one table |
| 2026-11-29 | Tour stop snake: city/date text centered under each node (rails through cell centers) |
| 2026-11-29 | Header search lists tours (not individual 演出); a tour row opens `/tours/{id}` |
| 2026-11-29 | Tour search rows show the tour poster thumbnail (uncropped, contained in a 56×40 slot) instead of the type icon |
| 2026-11-29 | `/series` (+ `/series/:id`) tours: poster wall default + list mode; wall overlay covers window with poster/meta left and locations/setlist right |
| 2026-11-29 | Poster wall moved to its own headerless tab (`/series/wall`); posters show complete (`contain`), wall adds an enter fade with staggered cells |
| 2026-11-29 | Wall reads as a ball: Fibonacci-disc packing, focus poster at 1.6× with rim at 0.54×, names fade in near the center, click opens a centered basic-info modal |
| 2026-11-29 | Wall packing guarantees no poster covers another: the radial perspective (center 1.45× → rim 0.72×) is baked into the layout and boxes are separated until they stop intersecting |
| 2026-11-29 | Wall is now endless and zooming: periodic offset-row layout (no edge, no blank patch), fisheye focus zoom 1× → 0.82× with the offset tightened by the same factor so gaps follow the zoom, and a centered info modal on click |
| 2026-11-29 | Wall now follows the Apple Watch honeycomb grid: half-pitch staggered rows sitting half a bubble apart (interlocked cells), a Gaussian fisheye lens that tracks the cursor/touch point (1× → 0.5×), gaps pulled with the zoom, still endless and still overlap-free |
| 2026-11-30 | Wall became a marquee wall: rows drift slowly in alternating directions, posters are grouped by aspect ratio per row, names show only on hover (hover pauses the row), and clicking still opens the tour info modal |
| 2026-11-30 | Wall tuning centralised in `POSTER_WALL_CONFIG`; vertical/horizontal posters now alternate rows, shared poster images stay on different rows, hover no longer zooms or flickers (constant size/gaps), page zoom 0.6×–2.2× added, and the top-left bar starts collapsed and auto-hides |
| 2026-11-30 | Wall is draggable: horizontal pan wraps endlessly, vertical pan uses overscan rows, release glides with momentum, and dragging freezes the drift; clicking a poster morphs it into the dialog (poster flies out first, info expands after landing) and closing flies it back into its frozen slot before drifting resumes; the dialog drops its close button and scrollbar; the top-left bar is a hamburger that reveals the back button + icon-only zoom on click |
| 2026-11-30 | Wall accepts a plain wheel/trackpad scroll and wraps **vertically** too (period-wrapped row stack, tiled when zoomed out), so both axes are endless; zoom is one glided transform on the wall plane instead of a layout snap; the returned poster reattaches with `visibility` (no opacity fade) and its row stays frozen until the overlay is gone; the tour dialog grows to a 60rem card with a 26rem poster on wide screens; the hamburger menu gains a language switch that translates tour names via `useTourTitles` |
| 2026-11-30 | Wall rows rebalanced: artwork identity now comes from file bytes (`data/poster-artworks.json`), so tours reusing one image through different paths are no longer placed side by side; every poster goes to the emptiest row that lacks its artwork, so rows hold 5–7 posters with sizes within one and no row is ever a single repeated poster; tiling copies are centred, which removed the empty strip on the left |
| 2026-11-30 | Tour dialog close re-sequenced to text out → card surface + scrim out → poster flies home (190 / 230 / 540 ms), so the poster no longer starts moving while the card is still visible |
| 2026-11-30 | Tour dialog eased: every fade and flight now uses an ease-in-out curve and longer durations (scrim 300 / surface 340 / flight 600 / text 340 ms in; 190 / 230 / 540 ms out); portrait posters are capped by `--poster-max-height` so they no longer fill the card height |
| 2026-11-30 | Wall rows re-planned by period width: a family takes fewer rows when its rows would wrap inside one screen, so no viewport shows the same artwork twice; the row stack still fills the viewport height |
| 2026-11-30 | Wall first paint is a drifting skeleton wall (no loading text): slot shapes come from precomputed poster sizes in `data/poster-artworks.json`, positions are server-rendered, and each poster fades in over its own empty slot when decoded (shimmer stops per slot). Control bar adds a leftmost close button and the series link switches to a list icon so the two cannot be confused |
| 2026-11-30 | Skeleton slots are flat (no inner highlight/shimmer) and drift with the wall; posters load on-screen first (`loadMarginPx` / `viewportLoadDelayMs`) and each one appears the instant it decodes instead of waiting for the batch; control-bar buttons gained hover tooltips |
| 2026-11-30 | Tour dialog opens poster-first: the poster flies onto the bare wall and only after it lands do the page dimming + card surface fade in (`backdropInDelay`, tuned just below `flightIn`), then the text; the backdrop starts immediately when there is no source box to fly from |
| 2026-11-30 | Wall drift direction fixed at the vertical wrap seam: the row stack now always has an **even** row count (adds a row when posters allow, otherwise drops one), so the last row and the first row drift opposite ways instead of sliding left together |
| 2026-11-30 | Zooming no longer swaps posters: row copies and row-stack tiles are anchored on whole periods (`posterWallCopyOffset` / `posterWallTileOffset`, odd symmetric `posterWallTileCount`), so a zoom-out that adds a copy or tile extends the wall instead of re-centring it by half a period |
| 2026-11-30 | Tour dialog poster corners stay continuous: one shared `--poster-radius` (`0.4rem`) covers the wall posters and the dialog slot (the old `0.7rem` / `0.9rem` dialog radii are gone), and the flight divides it by its own scale so the corner keeps its on-screen size from the click through the landing instead of snapping |
| 2026-11-30 | Landscape wall rows drift a little faster than portrait ones (`landscapeSpeedFactor`); the wall control bar drops its language menu for a light/dark switch and folds back to its hamburger on idle (2.5 s) or an outside press before the whole bar hides (4 s) |
| 2026-11-30 | The poster-wall entry moved to the top of the homepage as its own button (no longer a button on `/series` or `/series/:id`); the tour dialog gained an icon-only language popover on its action row, raised above the dialog with a scoped popup z-index |
| 2026-11-30 | Series tour rows are content-sized: the poster slot takes the artwork's own aspect (so landscape rows lose the empty band and shrink from ~94 px to ~63 px), the row gap tightened to 2 px, the collapsed landscape poster nudges down with a top margin, and expanding a row eases the poster column, padding, and revealed facts instead of jumping |
| 2026-11-30 | Series / tour location labels: online-only 演出 print 「线上」 instead of 「未知地点」; venue aliases resolve NHK Hall / 国立代々木競技場 to 东京, レクザムホール to 高松, なはーと to 那霸 |
| 2026-11-30 | Agent workflow: UI is verified on the worktree dev server only (no production builds) and the user does all visual judgment (no screenshots), per `AGENTS.md` and `.agents/rules/ui-style-review.md` |
| 2026-11-30 | Poster-wall entry moved from the homepage hero into the site header, directly after 时间线, and pinned to the desktop row (`PRIMARY_LINK_COUNT` 4) so it is never folded into the “more” menu; 系列 / 城市 are the entries that fold now. Wall posters reveal without an opacity fade — the image is painted opaque from insertion and its flat slot is hidden — because a poster that started at `opacity: 0` inside the drifting, composited wall could keep a stale raster and stay blank (even fully downloaded) until a hover forced the repaint; a 200 ms reconcile pass also reveals images that decoded before their `load` event was attached |
| 2026-12-01 | The poster wall zooms from a **two-finger touch pinch**: a second finger ends the press the first one started (no accidental drag, click, or dialog), the spread since the gesture began maps to an absolute zoom (`posterWallPinchZoom`, same 0.6×–2.2× bounds), and each move emits only the delta against the last request so a pinch at a bound stops asking. Trackpad pinch / ⌘+wheel is unchanged |
| 2026-12-01 | Wall posters can no longer stay blank after downloading: the reveal now waits for `HTMLImageElement.decode()` instead of the `load` event, because the file being in memory is not the same as its pixels being ready — hiding the flat slot on `load` let the poster's composited layer raster before decode, and that blank raster survived until a hover wrote a style. The reconcile pass also resolves the `<img>` from the DOM (a released source can mount after the poster's ref was recorded), and a reveal is skipped when the source changed or the pixels are missing |
| 2026-12-01 | The `/series` tour list no longer follows the scroll on touch: a phone has no hover, so a **tap** opens a row. Tapping the row's **text** grows that row in place and collapses whichever row was open (a tap on another row switches to it); tapping the **poster of a closed row** is still a direct trip to `/tours/{id}`; and once a row is grown, **any tap on it** opens the tour — the tap a visitor makes after reading the enlarged facts. Because the row grows in place, the page is scrolled only enough to keep it whole after the layout settles. The scroll-snap box, the learned lead, the reading line and `shared/poster-list-focus.ts` are gone with it: an inner `max-height` scroller with mandatory snapping cannot coexist with a tap-opened row, since the snap would move the row the visitor just chose. A fine pointer is untouched — it still opens rows under the cursor and on keyboard focus |
| 2026-12-02 | Backend gains `/admin/anomalies` (异常统计): Worker exceptions, 4xx/5xx responses, failed JS/CSS chunk loads and Vue render errors are written to `miku_anomalies` and shown as per-kind cards, a stacked daily chart, status/path/message tables and newest 20 samples; scanner probes and `/api/analytics/*` are filtered before writing |
| 2026-11-29 | AI chat docks as a right column (Nuxt-style), with sticky composer, presets, and Ctrl/⌘+I |
| 2026-11-30 | AI chat gets a branded welcome state and clearer message roles, with interior outlines removed for a quieter panel |
| 2026-11-30 | AI chat rebuilt on Nuxt UI `ChatPalette` (`ChatMessages` + `ChatPrompt` + `ChatPromptSubmit`); request status, stop/reload, and composer styling follow the component model |
| 2026-11-30 | AI chat streams `POST /api/chat` replies (local preview included); transcript stops stretching the newest reply, toolbar height matches the site header, composer loses its ring and grows with the text, and a 39-turn cap replaces the send-key hint |
| 2026-11-30 | AI chat session moves to shared state so navigation from an answer keeps the transcript; welcome presets and composer go flat (no filled surfaces), and the turn cap renders as a `left/total` counter |
| 2026-11-30 | AI chat adds a hover copy action on each answer and drops the preset chips once a conversation starts; presets stay in the welcome state only |
| 2026-11-30 | AI chat follows its own streaming scroll: the transcript pins to the very end (copy action plus content padding visible), pauses when the reader scrolls up, and re-pins on the next send |
| 2026-11-30 | AI chat answers render GFM Markdown (`marked`, raw HTML escaped, unsafe protocols dropped) with a typewriter reveal; local dev preview returns Markdown too, and the transcript reserves the scrollbar lane (`scrollbar-gutter: stable`) so starting to scroll never reflows it |
| 2026-11-30 | AI chat answer links navigate in-app (external targets open a new tab) and the conversation is cached in localStorage for 24h, so a reload restores the transcript instead of losing it; the dock always starts closed after a reload |
| 2026-11-30 | Unanswerable chat questions return the bare sentinel `0` (constrained by the system prompt, no regex on model prose); the browser renders `chat.unanswerable` locally, while the sentinel stays in the transcript, the cached session, and the history sent back to the model |
| 2026-11-30 | AI chat tools now mirror the public `/api/v1` surface (`query_concert_api`, `find_performances`, `navigate_to`); ambiguous setlist questions flip `mustClarify` so the assistant asks which performance instead of answering, and answers read as conversation rather than bare values |
| 2026-11-30 | `find_performances` tolerates the model retyping titles (drops tokens that match no row) and prefers the visitor's own wording when it is more precise, so a long tour title with `〜` still resolves to one performance |
| 2026-12-01 | AI chat reads the trimmed `/api/v1/setlist` (`?show=` / `limit` / `format` / `notes`) instead of the full performance detail file: a setlist question's tool payload drops from ~7,000 to ~1,000 tokens, and a single-場次 performance is answered in one round |
| 2026-12-02 | Model choice stays on `llama-3.3-70b` after measuring candidates: `glm-4.7-flash` timed out (>45s), `granite-4.0-h-micro` mangles Chinese titles, `llama-4-scout` ignored the refusal rule. Requests now send `x-session-affinity` so prefix caching can engage on a model that supports it (`llama-3.3` does not; `cached_tokens` stayed 0), and `scripts/model-screen.ts` / `scripts/ai-usage.ts` make the next comparison a two-command job |
| 2026-12-01 | Chat system prompt rewritten as a static, sectioned brief (identity, style, scope, tools, ambiguity/context, counting, setlists, navigation & related pages, response shape) and per-request context moved after the conversation so the prompt prefix stays cacheable; search also splits CJK text from digits, so 「魔法未来2024东京」 resolves |
