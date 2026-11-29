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
- One job per section / screen region (rank filters+table, timeline chart+filters, tour setlist).

## Motion

- Intentional motions: home banner carousel transitions; timeline/chart hover and filter panel open on narrow viewports; color-mode transition via Nuxt UI where present.
- What not to animate: decorative glow pulsing that hurts contrast; gratuitous card entrance spam on data tables.

## Key screens

| Screen / route | Platform | Purpose | Notes |
| --- | --- | --- | --- |
| `/` | web | Home: banner (one slide per recent tour), stats tiles, upcoming | Poster max width / stage bg CSS vars on `HomeSetlistCarousel.vue` |
| `/rank` | web | Song appearance ranking | Filters + sortable table |
| `/timeline` | web | Series/year charts | Sticky rail at `rail` (91rem)+; floating filters when narrow |
| `/tours/:id` | web | Tour detail + setlists | Title + snake under links (left) / poster right (click → light lightbox); snake columns/width track section width; stop city/date labels centered under each numbered node (left and right columns); curated tour programme → one Magical Mirai-style table with `when_display` notes (no city A/B tabs); otherwise fingerprint groups may still tab; bottom prev/next tour links (global chronology by default; same-series when opened with `?nav=series` from a series page) |
| `/series` | web | Series + Tours overview | Tours table: one row per tour with locations column |
| `/series/:id` | web | Series index of tours | One row per registry tour → `/tours/{id}?nav=series` |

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
