# Visual design plan

Living visible design plan for this project’s web GUI. Agents update the current-state sections in this file in place when UI meaningfully changes or when guidance here is wrong or thin; do not add a dated changelog or iteration log. Design tokens are defined in [`app/assets/css/main.css`](../app/assets/css/main.css) and [`app/app.config.ts`](../app/app.config.ts); runtime modules live in [architecture.md](architecture.md); data/curation rules live in [data-pipeline.md](data-pipeline.md) and [design.md](design.md).

## Global visual overview

### Brand and theme

- Product name: Hatsune Miku Concert Setlist Statistics (`miku-concert-stats`), web on Nuxt 4 + Nuxt UI 4 (Cloudflare Workers).
- Visual direction: dark-first catalog site with near-black surfaces, teal/magenta concert-stage glow, and data-led pages (home banner, rankings, timeline, tour detail) rather than a marketing landing stack.
- Dark theme first (default), light theme required. `@nuxtjs/color-mode` follows the system when possible; the header `UColorModeButton` toggles and remembers.
- Avoid generic AI palettes (purple-on-white defaults, cream + terracotta broadsheet, etc.) unless product art direction explicitly calls for them.

### Color tokens

- Nuxt UI colors: `primary: 'miku'`, `secondary: 'magenta'`, `neutral: 'slate'` in `app/app.config.ts`; button default size `md`.
- Scales live in `@theme` in `app/assets/css/main.css`: `--color-miku-50…950` (brand teal `--color-miku-400: #39c5bb`, tint anchor `--color-miku-500: #22a8a0`) and `--color-magenta-50…950` (official-site magenta `--color-magenta-600: #e12885`).
- Body base: light `--color-neutral-50` / `--color-neutral-900`, dark `#05070d` / `--color-neutral-100`, antialiased.
- Stage atmosphere is a fixed `z-index: -1` `.stage-glow` layer (not inside content, for contrast): radial mint/rose/sky mixes from miku/magenta tokens; light stage base `#eff7fc`, dark `#101d30`. The wall layout overrides the base to `#c5e4f6` light / `#1c3854` dark.
- `.stage-grid` adds a fixed, pointer-events-none 72 px hairline grid at 0.22 opacity with a radial top mask (theme-neutral text tint).
- Character chips use the optional character color as border + 12% tint (`${color}1f`), changing only for characters with a configured color; harmony credits follow a thin vertical rule and a muted `和声：` label. Medley table groups use a faint teal tint (`bg-miku-500/5`, dark `bg-miku-500/10`).

### Typography

- Font stacks are fixed in `main.css`: `--font-sans: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif`; `--font-mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace`. Do not introduce Inter/Roboto/Arial or swap the stack without a deliberate redesign.
- Page hero pattern (rank/timeline/series/producers/cities/search): uppercase eyebrow `text-xs font-medium tracking-[0.2em] text-primary`, then `h1` `mt-3 text-3xl font-semibold tracking-tight text-highlighted sm:text-5xl`.
- Detail headings: series/detail `text-2xl font-semibold tracking-tight sm:text-3xl`; song title `text-3xl font-semibold tracking-tight sm:text-4xl`; section/table headings `text-lg font-semibold` (`TableSection`); home section headings `text-xl font-semibold tracking-tight sm:text-2xl`.
- Body and controls use Nuxt UI’s body scale; numbers/ranks/dates/counts use `tabular-nums`, and ids/dates/technical labels use `font-mono`.

### Layout, spacing, and radii

- Container tokens: `--container-body: 72rem`, `--container-chrome: 92rem`, `--breakpoint-rail: 91rem`.
- Default layout: `min-h-dvh overflow-x-clip`; fixed `HeroBackdrop`; sticky glass header (`max-w-chrome px-4 py-3 sm:px-6`); content `mx-auto max-w-body px-4 pt-8 pb-10 sm:px-6`; footer `border-t border-default/60 max-w-body px-4 pt-4 pb-20 text-xs text-muted sm:pb-5`.
- Home layout: full-bleed page slot under the header; the banner itself is `banner-root mx-auto max-w-body px-4 sm:px-6`, and the following sections use `max-w-body space-y-10 px-4 pt-8 pb-10 sm:px-6`.
- Blank layout: headerless/footerless full-viewport canvas for the poster wall.
- Spacing rhythm: page stacks `space-y-6` (home `space-y-10`, tour detail `space-y-8`), card/grid gaps `gap-3`, table cells `px-3 py-2.5`; anchored headings get `scroll-mt-24` sticky-header clearance; sticky side columns use `top-20`/`top-24`.
- One job per section/region; the first viewport reads as one composition (home banner → stats → upcoming), not a dashboard of competing cards.
- Radius vocabulary: `--poster-radius: 0.4rem` everywhere a tour poster appears (wall and dialog slot, including the flight compensation); dialog panel `1.1rem` (`1.4rem` at `min-width: 1024px`); wall container `0.75rem` inline / `0` fullscreen; series tour row `0.65rem` with poster thumbnails `0.25rem` (matching search-result posters); stat/feature cards and skeletons `rounded-xl`; search hit rows `rounded-lg`; controls/inputs/thumbnails use Nuxt UI defaults (`rounded-md` where set); circular icon buttons, chips, dots, and the feedback pill use `rounded-full`; character chips use `rounded`; chat code/pre/download buttons use `0.25rem`/`0.5rem`/`0.35rem`; wall menu `1rem`.
- Global floating actions: feedback is the bottom-right pill, offset by `--ai-chat-inset` when the AI dock is open; the AI dock is a right column that narrows the main content.

### Motion and easing

- Shared easing token: `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`. Page entry uses `400ms cubic-bezier(0.4, 0, 0.2, 1)` on public pages only; admin/dev pages skip it.
- Respect `prefers-reduced-motion`: disable page fade, carousel autoplay/motion, row transitions, poster-wall drift/entrance motion, and collapse dialog animations to ~1 ms; `scroll-behavior` becomes `auto`.
- Intentional motions: home banner slide/autoplay; timeline/chart filter panels; series tour-row expand; poster-wall drift, pan/zoom, and assembly playback; tour-dialog poster flight; AI dock slide; color-mode changes via Nuxt UI.
- Do not animate: contrast-hurting glow pulsing, table/card entrance spam, or auto-scrolling data tables.

### Cursors

Fine pointers use 18 px Bibata Modern Amber cursors recolored to Miku teal (`#39C5BB`) with their SVG hotspots (`left_ptr`, `hand2` links/buttons, `hand1` grab / `grabbing` drag on the wall, `xterm` text fields). Forced colors retain native cursors; coarse pointers keep native touch behavior.

### Shared UI primitives

- `HeroBackdrop` + header: fixed `.stage-glow`/`.stage-grid` behind page content; `.glass-header` is sticky `top-0 z-40` with `--ui-bg` at 78%, `backdrop-filter: saturate(180%) blur(18px)`, and a 70% `--ui-border` bottom edge. Header inner rail is `max-w-chrome px-4 py-3 sm:px-6`; logo is 32 px `rounded-lg` with subtle ring and two-line name/suffix; desktop primary nav keeps Songs/Producers/Timeline/Wall in the main row and folds the rest into a popover; compact menu below `lg`; admin is never linked from public chrome.
- `AiChatWidget`: fixed right dock (`width: 24rem`, `z-30`, `border-l`, `bg-default/95 backdrop-blur-xl`) that reserves width in the page and mirrors the site-header height; `ChatPalette` shell (`scrollbar-gutter: stable`) with miku-tinted soft primary user bubbles, naked assistant messages marked by the primary Tabler message-question icon, Markdown typewriter reveal + hover copy action + in-app link navigation; flat welcome presets/composer that grows with text, remaining-turn counter, copy/clear/close toolbar; open/close opacity `200ms ease-out` / `150ms ease-in`, reserve width `200ms cubic-bezier(0.23, 1, 0.32, 1)`, Ctrl/⌘+I; dock starts closed and reduced motion removes the reserve transition.
- `TableSection`: section `space-y-3`; `<h2>` `text-lg font-semibold text-highlighted` with muted `text-sm` count; optional `text-xs text-muted` note; `UEmpty` default empty state; `UTable` cells `px-3 py-2.5`; long tables use sticky header + `fill` height + optional virtualization (`estimateSize: 48`, `overscan: 8`); `ranking-scroll` is a thin 6 px scrollbar hidden until table hover/focus; `meta.rowspan` + hidden absorbed cells for merged cells; loading skeleton `h-72 w-full rounded-xl`.
- `FilterField`: `UFormField` with `size="sm"`, label `text-xs text-muted`, control gap `mt-1`; filters sit in flex-wrap rows with compact `size="sm"` controls.
- `SortableHeader`: plain inline-flex button with muted/default label, `hover:text-primary`, 3 px sort icon, 150 ms tooltip; keyboard-focus outline primary.
- `CharacterChips` / `CharacterChip`: tiny `rounded border px-1 py-0.5 leading-tight` chips (`text-[11px]`, `sm` = `text-xs px-1.5`), wrapped `gap-1`; optional tablet fold (`limit`, default 3, `md`..`lg`) and desktop `desktopLimit` fold with a subtle `+N` button; `fold="never"` on headers/cards.
- `PageSkeleton`: title bar `h-7 w-2/5`, subtitle `h-4 w-3/5`, table block `h-64 w-full rounded-xl`.
- `SearchHitRow`: `rounded-lg px-2 py-1.5 text-sm` row with hover `bg-elevated/60`, focus-visible primary outline; 56×40 poster slot (`h-10 w-14`) with contained `rounded-sm` image and subtle ring; match highlight `rounded-sm bg-primary/15`.
- `SongTitle` / `SongTitleAliases`: localized primary title with muted original/aliases line; aliases use `+N` folding where space is tight.
- `TourAdjacentNav`: previous/next cards `rounded-xl border border-default/70 bg-elevated/30 px-4 py-3.5` with hover primary border, circular icon bubble `size-9`, neighbor date span above name.
- `TimelineChartCard`: card with title/note and ghost top-right export + fullscreen controls (`min-h-11 min-w-11`) that stay visible on narrow/fullscreen and reveal on hover/focus on desktop; controls sit outside the export capture root; fullscreen is a plot-only fixed overlay at `z-[70]` with safe-area padding and a landscape request on compact portrait.
- `FeedbackWidget`: fixed bottom pill with `rounded-full shadow-lg shadow-black/25`, 200 ms right/gap/padding transition, collapses to icon-only on narrow screens.

## Page visual notes

### `/` — Home

- `home` layout; `sr-only` page `h1`; no visible hero heading or section intro paragraphs. Reading order: banner → compact stats tiles → Upcoming/concert cards → feature links.
- Banner (`HomeSetlistCarousel.vue`): `banner-root` aligned to `max-w-body` + `px-4 sm:px-6`; poster cover fills the stage up to `--home-banner-poster-max-width: 72rem`, centered, cropped with per-poster `carouselYPercent` (`object-position: 50% Y%`, default top; tune at `/dev/carousel-poster-y`); intersecting horizontal/vertical masks feather the fixed window into the page, with extra side fades for letterboxed art. Tokens on `.banner-root`: `--home-banner-edge-x: clamp(1rem, 4vw, 3rem)`, `--home-banner-edge-y: clamp(0.75rem, 2vw, 1.5rem)`, `--home-banner-side-fade-width: clamp(2.5rem, 12vw, 6rem)`, readability stops 42%/78% full-bleed and 26%/48% capped, dark ink/chips or light `--color-neutral-50`/neutral-900 variants. No floating promo chips on the artwork; artwork credits/source links stay in data/README docs.
- Banner slide content: title + “View concert details” are one link hit area covering the poster; fact chips are `rounded-full px-3 py-1 backdrop-blur-sm` with theme-aware bg/ring, `aria-hidden` Lucide icons, and compact visible duration text (estimate note stays in tooltip/accessible label). Arrows are 40 px dark frosted circles (`size-10`), hover/fine-pointer only and revealed on banner hover or `:has(:focus-visible)`; dots are `h-2.5 rounded-full` in index order; no wrap across ends.
- Banner motion: horizontal transition `500ms cubic-bezier(0.33, 0, 0.2, 1)` moving both outgoing and incoming slides one slide-width steps, reduced-motion instant; autoplay every 5 s while idle (client-mounted, pauses during pointer/key/visibility states, resets idle clock on real interaction, disabled for one slide or reduced motion).
- Stats row: `grid grid-cols-2 gap-3 sm:grid-cols-4`; each tile is a whole-card link `rounded-xl bg-default/60 p-3 ring-1 ring-default`, primary icon `size-4`, muted `text-xs` label, `text-2xl font-semibold tabular-nums` value; hover/focus ring primary.
- Concert cards: `grid gap-3 sm:grid-cols-2`, `UCard` with `text-base font-semibold` title link, neutral status badge, definition-list facts (`text-sm text-muted`); feature links `grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5` with primary icons and hover ring.

### `/rank` — Song ranking

- Hero pattern; `UCard` filter panel with `flex flex-wrap items-end gap-3`: mode toggle `UFieldGroup`, year selects `w-24`, series `w-44`, characters `w-36`, producer `w-40`, search chip `max-w-52`, reset button `ml-auto`, checkboxes below in `gap-x-5 gap-y-2`.
- `TableSection` fills the viewport with sticky header and virtualized rows; song cell caps width at 220 px with truncation, secondary version badge uses `secondary` subtle, producer links are muted/primary, approximate badge is warning-subtle with a hover/focus tooltip listing linked shows; rank/date/count cells `font-mono`/`tabular-nums` and muted.

### `/timeline` — Timeline

- Hero pattern and chart directory rail: `w-36` sticky `top-24 z-30` at `rail` (`91rem`) and above; narrower viewports use a fixed bottom-left floating filter button (`z-40` pill matching the feedback control) with a mobile sheet/desktop upward panel (`max-h-[70vh] w-[min(22rem,calc(100vw-2rem))] rounded-xl bg-elevated/ring shadow-xl`).
- Chart sections use `scroll-mt-24`; cards have title/note, year-drilldown details separated by `border-t border-default/60`, compact `text-xs` lists; chart controls and mobile fullscreen export behavior live in `TimelineChartCard`.
- Charts keep the shared card surface, muted axes/notes, theme-aware series colors, and compact selected-filter chips; fullscreen is plot-only with top-right download/close controls and no page scroll behind it.

### `/series` and `/series/:id` — Series and tours

- `/series`: hero pattern; Series table in `TableSection`; Tours table/section heading `scroll-mt-24`, with `SeriesPosterList` rows.
- Tour rows are content-sized with a tight `0.125rem` gap and no backing card; each row has a transparent hit area, poster slot matching artwork aspect (`object-fit: contain`, `object-position: center top`) at `0.25rem` corners, collapsed landscape art nudged down `0.25rem`, and text facts beside it. Expanding a row widens the poster column (`3.25rem` → `7.5rem`, landscape `12rem`), grows vertical padding (`0.65rem` → `0.9rem`), eases grid columns/padding/height/opacity over `220ms var(--ease-out)` (opacity `160ms`, image scale `1.02` over `240ms`), and never crops the poster.
- A row without a poster, or with a preview that fails to load, shows the same compact placeholder as the tour page (tour name, series name underneath) instead of a broken image; the row keeps its height either way.
- Hover-capable fine pointers expand rows under hover/keyboard focus; touch taps the row text to expand one row in place (poster of a closed row remains a direct tour link; a grown row opens the tour). The “Poster wall” entry lives in the site header right after 时间线, not on this page.
- `/series/:id`: `PageSkeleton`/`UAlert`/`UEmpty` states; header `h1` `text-2xl sm:text-3xl`, muted original note/summary, link buttons; tours list uses the same `SeriesPosterList`.

### `/series/wall` — Poster wall and tour dialog

- Blank layout (no header/footer), `min-h-dvh` full-viewport wall on one canvas (`canvas.poster-wall__canvas`), stronger blue stage base, pointer grab/grabbing cursors. A poster marquee: rows drift slowly with alternating directions, adjacent rows alternate portrait/landscape families, similar aspect ratios group in rows, shared artwork stays off the same row, poster size/gaps stay constant (no hover zoom). Loading and lifted slots use ice blue at 15% opacity (`#dcfaff26`). Hover titles paint into the canvas (12 px semibold, casing preserved, theme-aware fade reaching 70% behind the first line and 90% at the bottom; names hidden while drifting; hover pauses that row).
- Endless wall: horizontal per-row period wrap and vertical `periodY` stack wrap with odd symmetric tiles; row count always even so the vertical seam keeps alternating drift directions; tiling copies anchored on whole periods; zoom is one glided transform on the wall plane (0.6×–2.2×) from two-finger pinch, ⌘/Ctrl + wheel, `+`/`-`/`0`, or bottom-left controls, never a layout snap. Drag/wheel panning freezes drift and releases into momentum.
- Wall loading: precomputed poster sizes give every cell/skeleton its final aspect; first paint is a deterministic drifting skeleton wall with flat (non-shimmering) bones; on-screen posters load first (`loadMarginPx`/`viewportLoadDelayMs`), reveal opaque with no fade only after `HTMLImageElement.decode()`, and a 200 ms reconcile pass handles late images.
- Wall controls: bottom-left Miku teal **▶ MIKU!** pill (`--color-miku-400` bg, `--color-miku-950` ink, `--color-miku-100` border; hover `miku-300`, active `miku-500`) paired with a circular hamburger/reset control; menu opens upward (`rounded-1rem`, blur/shadow), folds to hamburger after 2.5 s and hides the bar after 4 s idle, outside press collapses, any activity brings it back. Playback control reads **Back to poster wall** while the portrait view is active.
- Assembly: canvas flies wall rows into a fixed portrait while blending artwork with each poster’s average color below 6 CSS px per row; reveal mask fades between 95% and 99%; at max distance flat colors blend over 28% artwork, resolving to clipped textures as the visitor zooms in; WebGL earliest-landing blend with Canvas 2D incremental-mask fallback; reduced motion bypasses flight preparation. Assembly starts from the first filled slot inside the farthest camera view and preselects posters inside a circle centred on the assembly centre, matching outward. Initial-wall posters vary early speed/travel per poster (`openingBend`); opening-view posters unused by the portrait move to a similarly sized, similarly coloured slot after progress 0.7 and are replaced in place. Generated starts stay below the farthest-view top edge, density eases from the filled wall to `flightEdgeDensity` with monotonically widening empty-row gaps, and generated flyers stay above the wall in a stable paint order.
- Wall tuning lives in [`shared/poster-wall.ts`](../shared/poster-wall.ts) → `POSTER_WALL_CONFIG` (gaps, speed/jitter, row height/width ratios and bounds, family alternation, `minCellsPerRow`, `minPeriodViewports`, `hoverPausesRow`, zoom bounds/step/smoothing, `barIdleMs`/`barCollapseMs`, overscan, drag threshold/momentum, load margin/delay). Edit there and reload.

#### Tour dialog tuning

- Clicking a poster freezes its row and flies an HTML image copy alone on the bare wall into a centered tour dialog; the scrim/card surface fades in only after the poster lands, then the text, followed by series/dates/shows/locations/tour link. Closing runs three beats: text out → card surface + scrim out → poster flies back into its frozen slot and reattaches without a fade before drift resumes.
- Motion constants live in `MOTION` at the top of [`app/components/SeriesTourModal.vue`](../app/components/SeriesTourModal.vue):

| Key | Meaning / default |
| --- | --- |
| `fadeEasing` | Scrim/card/text fade curve, `cubic-bezier(0.4, 0, 0.2, 1)`. |
| `flightEasing` | Poster flight curve, `cubic-bezier(0.65, 0, 0.35, 1)`. |
| `backdropInDelay` | Hold on bare wall before backdrop fades in, `300ms`; skip when no source box. |
| `scrimIn` / `surfaceIn` | Page dimming / card surface fade-in, `240ms` / `280ms`. |
| `flightIn` | Poster flight from wall to dialog, `600ms`. |
| `copyInDelay` / `copyIn` | Wait after backdrop / text fade-in, `220ms` / `300ms`. |
| `copyOut` / `surfaceOut` / `flightOut` | Close sequence, `190ms` / `230ms` / `540ms`. |

- Poster corners are unified: `--poster-radius` (`0.4rem`, one value, no breakpoint override) applies to wall and dialog posters; the dialog divides it by the flight’s starting scale so the on-screen corner size stays continuous; reduced motion skips compensation. Dialog poster sizing is CSS: `.tour-modal__panel` sets `--poster-max-height` / `--poster-max-width` and `.tour-modal__poster-wrap` uses `min(var(--poster-max-width), calc(var(--poster-max-height) * var(--poster-aspect)))`; breakpoints `640px`, `1024px`, and short `max-height: 620px` override both. Panel radius `1.1rem` (`1.4rem` at 1024px+), scrim `black 62%` + `blur(6px)`, surface `--ui-bg 97% + black` with inset hairline and deep shadow, action row at the bottom with icon-only language popover above the dialog (`z-90`), no close button/scrollbar (scrim/Escape dismiss).

### `/tours/:id` — Tour detail and setlist

- Header grid `md:grid-cols-[minmax(0,1fr)_minmax(14rem,22rem)] md:gap-x-10`: title/summary/source links left, poster right (`md:sticky md:top-20`, `object-contain object-top`, `md:max-h-[28rem]`, `rounded-md` trigger); multi-poster thumbnails `size-14 rounded-md` with primary ring on active. Poster lightbox is a fixed `z-50` `black/55` scrim with `backdrop-blur-[2px]`, contained `originalSrc` up to `92dvh`.
- Poster provenance sits under the poster (and the thumbnails) as a `text-xs leading-relaxed text-muted` block: `Source: <link>` (the recorded source page; external pages open in a new tab, site pages use `NuxtLink`), `Artwork by <credit>` when the record names an artist, and the rights note from `data/tour-posters.json`. The link text is the poster's `sourceLabel`; the labels are `tour.posterSource` / `tour.posterArtist`.
- `TourPosterImage` owns the poster `<img>` and its one fallback: a tour without a poster, or a preview that fails to load, renders the same placeholder — the tour name on a muted Miku-tinted panel (`poster-placeholder`, `aspect-[3/4] md:max-h-[28rem]` in the header, `poster-placeholder--compact` in the small switcher slots). The fullscreen trigger is disabled in that state, so there is no lightbox entry without an image and no broken-image icon.
- The initial HTML carries `og:image` and `twitter:image` for the shown poster (absolute `https://mcs.rjiazhen.top/posters/…`); a tour without a poster emits no image tag at all.
- `TourStopsTimeline`: compact serpentine snake under the header; measured section width selects 2–5 columns (tiers at 320/440/560 px), odd rows reverse, numbered `size-5 rounded-full border-2` dots sit on gapped rails through cell centers, city/date labels center under dots, active programme nodes use primary, cancelled error, others muted; hover/focus detail popover (`rounded-md bg-elevated shadow-sm text-xs`) over the compact node.
- Setlist section: status `UAlert` (cancelled/postponed/upcoming), programme tabs as separate bordered chips (no shared pill tray; active primary/inverted), empty/not-started notice, then `ShowSetlistSection`/`ShowSetlistTable`; ensemble names appear above the setlist with city labels only for multi-city programmes; shared songs print once with alternate choir chips separated by slashes; exclusive songs identify shows. Bottom `TourAdjacentNav` cards show neighbor date span, name, and circular chevron; `?nav=series` keeps series-scoped navigation.
- The page has no visible setlist heading (screen-reader `h2`) and uses `space-y-8`.

#### Setlist table

- Standard horizontal row dividers (`tbody` `divide-y`, Nuxt UI header separator) with TableSection padding `px-3 py-2.5`; all header/body cells are top-aligned (`align-top`), including spanning 序号 and merged 备注 cells; non-medley replacement rows use `border-t! border-t-miku-500/30`.
- Printed programme numbers display at least two digits (`formatSetlistNumber`: `01`–`09`, then `10`…); prefixed labels (`E1`, `EN1`) stay unchanged. Display-only; sorting/keys/anchors keep raw values.
- Medley programme groups: spanning 序号 covers the whole group; quiet `组曲` / `組曲` tag (`setlist.medleyTag`) sits under the number in a tight centered stack (`flex flex-col items-center gap-0.5 leading-tight`, `text-[9px] tracking-[0.06em] text-muted/45`); each part carries a compact inline `#n` badge (`w-2.5`, `text-[9px]`, `#` at `text-[7px]`, `gap-0.5`, `-ms-3`) aligned with ordinary titles; all group rows share the faint teal tint.
- Encore node: when the source marks an encore, the first row of that segment prints a pill above the song title (`rounded-full bg-miku-500/10 px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase`, `text-miku-700`, `dark:bg-miku-500/20 dark:text-miku-200`) with `安可` / `アンコール` / `Encore` (`setlist.encore`), and a second encore prints `二次安可` / `ダブルアンコール` / `Double encore` (`setlist.encoreSecond`); the row that starts it carries `border-t! border-t-miku-400/60` so the programme splits at the encore. The marker itself leaves the 备注 column.
- 备注 column: dedicated medley title prints only on its group’s first part; song-specific remarks stay on their rows. Consecutive rows in the same medley sequence with identical non-`—` displayed remarks merge into one 备注 cell (`meta.rowspan` + hidden absorbed cells); medley boundaries, other medleys, ordinary rows, and show-scoped wording stay separate. Empty cells print `—`.
- Song titles in tables/lists have only the internal song-page link (no adjacent VocaDB icon); standalone source/song-header, producer/series/tour, and footer license links remain.
- Instrumental rows count the `器乐` chip as one of three visible slots: `CharacterChips :limit="2" :desktop-limit="7"` (1–7 show fully; 8+ show first 6 + desktop `+N`, total visible 7 including `器乐`; phone shows all); `原唱：` label consumes no chip slot. Action buttons (export/share) sit in the table heading and disable while busy.

#### Setlist image export

- Each nonempty table heading has small soft **export** then **share** actions, disabled while an action runs. The WebP image (PNG fallback) places the full-width, uncropped selected poster and art credit above tour title, date span, programme label, and count; merged exports list city show counts in tour order before song count.
- Teal numbers mark slots once with alternatives aligned beneath. Medley groups paint a faint teal band aligned to the horizontal dividers bounding the group (including last-group lower padding), print the localized medley group label under the number, and put a teal `#n` badge inline on each part-title baseline; no raw i18n keys, medley names, or song remarks are drawn (no 备注 column; remarks stay on the page).
- Japanese originals follow translated titles in smaller gray parentheses; subdued producer credits sit below each song including medley parts; only alternative tracks carry a teal rotation label. A mint/rose/sky gradient echoes the stage; a teal QR with site logo links to the production host with domain below; the 1080 px layout scales down for exceptionally tall lists.

### `/songs/:id` — Song detail

- `PageSkeleton` / error alert / `UEmpty` not-found states; `UBreadcrumb`; header `h1` `text-3xl font-semibold tracking-tight sm:text-4xl` with localized title, aliases line, category/type + version badges (primary/secondary subtle), source button, producer credit line with muted links and neutral badges, `CharacterChips size="sm" fold="never"` for performed-by.
- Optional song note uses a neutral `UAlert`; “Other versions” is a `UCard` (`h2 text-base font-semibold`) listing variant rows with badges/links/credits; appearances and videos use `TableSection` with `:fill="false"`, mono dates/ids, primary links, warning-styled remark parts; no external-link icon beside row song titles.

### `/producers` and `/producers/:name` — Producers

- Index uses the hero pattern; `TableSection` fills the viewport; filter panel `UCard` with helper list + `FilterField` search (`w-44`) and include-labels/groups control aligned to the end; rank mono, producer names capped/line-clamped with hover primary, neutral kind badge, numeric columns `tabular-nums`.
- Detail page uses breadcrumb, `h1` `text-3xl sm:text-4xl`, role facts in muted/`text-highlighted` pairs, then `TableSection` song rows with secondary version badges, truncated producer/character credits and dashed separators; same top-alignment/divider language.

### `/cities` — Cities

- Hero pattern; `TableSection` fill viewport with rank/no values `font-mono`/`tabular-nums`, muted counts and years, highlighted localized city with muted original-names line; small muted note for unknown-city rows.

### `/search` — Search

- Hero pattern with a full-width search input (`mt-4`), muted result summary; loading skeleton `h-64 w-full rounded-xl`; results stack `space-y-6` with section headings, `SearchHitRow` list rows, poster thumbnail slot, badges/trailing metadata, and highlighted query matches; empty/error states use standard `UEmpty`/`UAlert` language.

### `/report` and `/raw` — Reports and catalog browser

- `/report` uses hero/table patterns with `USkeleton` loading and `TableSection`/`UCard` surfaces.
- `/raw` is a dev-only, hand-built table/browser (ignored in production): sidebar/filter panels `rounded-lg border border-default bg-elevated/30`, compact `rounded-md` selection rows, mono data cells, same page spacing/skeleton language.

### `/admin/*` and `/dev/*` — Admin and dev pages

- Admin pages skip the public page fade and use the `admin` layout; cards/skeletons stay on the shared `rounded-xl` surface language, status badges use Nuxt UI semantic colors, and `/admin/anomalies` keeps its fixed per-kind palette in `AdminAnomalyStats.vue`. Admin is never linked from public chrome.
- `/dev/*` pages also skip the public fade and are development-only; `/dev/carousel-poster-y` previews banner poster crops with the same theme-aware stage/mask variables.
