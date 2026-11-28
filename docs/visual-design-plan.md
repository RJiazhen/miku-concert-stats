# Visual design plan

Living visible design plan for this project’s web GUI. Agents update this file when UI meaningfully changes or when guidance here is wrong or thin. Broader product/scope history: [design.md](design.md). Runtime modules: [architecture.md](architecture.md).

## Product / brand

- Product name: Hatsune Miku Concert Setlist Statistics (`miku-concert-stats`)
- Platforms: web (Nuxt 3 + Nuxt UI 4 on Cloudflare Workers)
- One-sentence visual direction: dark-first catalog site with near-black surfaces, teal/magenta concert-stage glow, and data-led pages (home banner, rankings, timeline, show detail) rather than a marketing landing stack.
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
- Hero / banner: full page width; posters `object-fit: cover` with tunable `--home-banner-poster-max-width` and side fades; no floating promo chips on the artwork.
- One job per section / screen region (rank filters+table, timeline chart+filters, show setlist).

## Motion

- Intentional motions: **session-first homepage entrance** (full-page loading overlay → sequential reveal of header, banner, stats, upcoming, features); home banner carousel transitions; timeline/chart hover and filter panel open on narrow viewports; color-mode transition via Nuxt UI where present; map/timeline marker highlight sync on `/map`.
- Homepage entrance: one official tour poster as the loading focal cover (from the first `buildRecentSetlistBannerSlides` slide that has a mapped poster — same mapping as the banner). Few surrounding elements only (site mark / title, one teal progress accent). Dark stage canvas; teal `#39C5BB` and magenta `#E12885`; no floating promo chips on the artwork; no decorative glow pulsing.
- Sequence gate: loading motion must finish before any staggered page-element fades begin. Do not reveal many unrelated homepage regions at once.
- Session scope: play once per browser session on the first full load of `/`; do not replay on in-app client navigations back to home.
- `prefers-reduced-motion: reduce`: skip loading motion and staggered fades (instant page); banner autoplay/slide motion stays gated the same way as today.
- What not to animate: decorative glow pulsing that hurts contrast; gratuitous card entrance spam on data tables (rank, cities, series tables stay unanimated).

## Key screens

| Screen / route | Platform | Purpose | Notes |
| --- | --- | --- | --- |
| `/` | web | Home: banner, stats tiles, upcoming | Poster max width / stage bg CSS vars on `HomeSetlistCarousel.vue`; session entrance overlay before sequential reveal |
| `/rank` | web | Song appearance ranking | Filters + sortable table; no entrance spam |
| `/timeline` | web | Series/year charts | Sticky rail at `rail` (91rem)+; floating filters when narrow; unchanged by `/map` |
| `/map` | web | Geographic map + chronological session rail | City-level markers (GeoNames); timeline list highlights markers; no difficulty chips |
| `/cities` | web | City ranking list | Ranking table only; not a geographic map |
| `/shows/:id` | web | 演出 detail + setlist | 场次 notes / parse |
| `/series/:id` | web | Series index of 演出 | Links from ranking |

## Iteration log

| Date | Change |
| --- | --- |
| 2026-11-28 | Homepage session entrance (loading → sequential); `/map` city-level GeoNames map + date timeline (68/70 cities matched); motion + key-screen notes |
| 2026-11-27 | Initial scaffold from new-repo-setup; seeded from existing `docs/design.md` / architecture notes |
