# Architecture

Hatsune Miku concert setlist stats: catalog in SQL, aggregation in the browser, Worker for SSR and a few APIs.

There is **no D1 and no R2**. The catalog is a built SQLite file (`public/data/catalog.sqlite`). Search is local-only on that catalog (no on-demand VocaDB lookup from the Worker).

## Stack

- Nuxt 4 (`app/`), Nuxt UI 4, Tailwind CSS 4
- Shared TypeScript under `shared/` (stats, setlists, i18n, names)
- better-sqlite3 at build time; sql.js in the browser
- Nitro preset `cloudflare_module` for production

## Modules

| Path | Role |
| --- | --- |
| `data/schema.sql` + `data/increments/` | Source of truth for the catalog |
| `data/tours.json` + `shared/tours.ts` | Hand registry of tours and which 演出 belong to each; tour detail paths |
| `data/tour-programmes.json` + `shared/tour-programme.ts` | Optional tour-level setlist skeleton (`tour_setlists` / `tour_shows` / `tour_setlist_alts`); curated `when_display` notes; `vp run derive:tour-programmes` → `0015` and overlays covered `performance_show_setlist_*` rows |
| `data/tour-posters.json` | Tour poster provenance (`posters[]` per tour). Optional `carouselYPercent` (0–100) sets homepage banner `object-position` Y. Originals in `public/posters/originals/`; packaged WebP previews via `vp run posters:package` (max width 1800). UI shows the first poster; fullscreen uses `originalSrc`. Source rank: official vertical → horizontal → site OG → cleaned screenshot → homemade (`poster-intake/README.md`). Homepage banner and `/tours/{id}` resolve 演出 → tour → poster. Tune Y at `/dev/carousel-poster-y` (dev-only) |
| `data/poster-artworks.json` | Generated index: every packaged poster path → one artwork id (hashed from the file bytes, so tours reusing one image through different paths share an id) and → its pixel size. Written by `scripts/poster-artworks.ts` (`vp run posters:artworks`, also run by `posters:package` / `prebuild`). The poster wall reads it via `shared/poster-artworks.ts`: artwork ids keep equal posters off one row, sizes give every slot (and its skeleton) the correct aspect before any image downloads |
| `scripts/vocadb/*`, derive/report scripts | Offline data pipeline |
| `scripts/report-tour-posters.ts` | Writes gitignored `temp/tour-poster-audit.md` for poster review |
| `scripts/build-catalog.ts` / `build-api.ts` | Emit sqlite + static `/api/v1` JSON (songs, series, **tours**, performances, producers, cities, reports) plus Worker rank/timeline/setlist assets |
| `shared/*` | Counting rules used by UI, API build, and tests. `series-poster-rows.ts` builds the tour rows/cards shared by the series pages and the poster wall (optional `tourLabel` callback for the active language; every card carries a content-based `posterKey` and a precomputed `posterAspect`); `poster-wall.ts` holds the wall’s marquee layout (alternating vertical/horizontal rows, aspect-ordered balancing so every row holds several posters and is at least one viewport wide, duplicate artwork kept on different rows, per-row drift speed/direction, centred tiling copies so a row always reaches both edges, overscan rows, and the vertical wrap `periodY` that makes the stack endless), the clicked-poster payload dialog morphs from, the zoom bounds and pinch scaling (one transform on the wall plane), and every tunable value in `POSTER_WALL_CONFIG`; `poster-artworks.ts` reads the generated artwork index (ids + pixel sizes); `poster-wall-placeholders.ts` builds the pre-catalog skeleton slots from committed JSON |
| `app/*` | Pages and UI; loads catalog client-side. `/` is the landing page; song rankings live at `/rank`; concert detail is `/tours/{id}` (legacy `/shows/{id}` redirects). Series browsing is `/series` + `/series/{id}`, and the immersive poster wall is `/series/wall` (`layout: 'blank'`, reached from the header nav right after the timeline and opened in a new tab; `?series=` / `?place=` scope it). The wall pans by drag or wheel (endless both ways), zooms from a two-finger touch pinch or ⌘/Ctrl + wheel, glides its zoom, and `SeriesTourModal` morphs the clicked poster into the dialog, freezing that row until the poster flies back. Posters load with a released-source window and are revealed by hiding their flat slot only after `HTMLImageElement.decode()` resolves (a `load`-time reveal could raster the composited poster before its pixels existed and leave it blank until a repaint); a 200 ms reconcile pass catches images that finished before their listener was attached. `useTourTitles` localizes registry tour names (series label + place names) for the wall and the series pages |
| `server/api/v1/*` | Dynamic filters (search, rank, debuts, timeline) plus the parameterised `setlist` route, over build-time JSON assets |
| `skills/query-concert-stats/` | Public API skill: facade `SKILL.md` + per-endpoint docs under `endpoints/` (served as `/skill.md` and `/skill/endpoints/<name>.md`) |
| `server/api/feedback*`, `/admin*`, analytics | Maintainer ops (Cloudflare bindings): feedback KV, Access, first-party page views and anomaly counts |
| `/raw` + `server/api/dev/raw/*` | Dev-only source browser (ignored in production builds) |
| `/dev/carousel-poster-y` + `server/api/dev/carousel-posters` | Dev-only carousel poster Y-percent tuner (writes `data/tour-posters.json`; ignored in production builds) |

## Public read-only JSON API

Static files under `public/api/v1` (copied into the Worker). Built by `scripts/build-api.ts` from the catalog sqlite plus hand JSON such as `data/tours.json`. Contract docs live in `skills/query-concert-stats/` — keep `index.json` endpoint paths, skill table, endpoint sub-docs, and this section aligned when routes change.

| Artifact | Role |
| --- | --- |
| `index.json` / `filters.json` | Machine TOC and filter ids |
| `songs*.json`, `series*.json`, `tours*.json`, `performances*.json`, `producers*.json`, `cities.json` | Static catalogue projections |
| `reports/*.json` | Quality / setlist-difference reports |
| `server/assets/api/rank.json`, `timeline.json`, `setlists.json` | Inputs for dynamic `/api/v1/rank`, `/debuts`, `/timeline`, and `/setlist` |

UI languages: `zh` / `zh-Hant` / `ja` / `en` (`i18n/modules/` → split JSON for `@nuxtjs/i18n`).

## Data flow

```mermaid
flowchart LR
  increments[data/increments SQL] --> build[build-catalog]
  build --> sqlite[catalog.sqlite]
  sqlite --> browser[Browser sql.js]
  browser --> shared[shared stats]
  shared --> pages[Nuxt pages]
  build --> apiAssets[server assets api]
  apiAssets --> v1["/api/v1"]
  pages --> worker[Worker SSR]
```

First-party diagnostics write to two Analytics Engine datasets: `miku_pageviews` (one row per page
view from the browser tracker) and `miku_anomalies` (Worker exceptions and 4xx/5xx responses from
`server/plugins/anomaly-recorder.ts`, plus failed JS/CSS chunk loads and Vue errors reported by
`app/plugins/anomaly-reporter.client.ts` through `/api/analytics/anomaly`). `/admin/analytics` and
`/admin/anomalies` read them back through the Analytics Engine SQL API.

## Cloudflare vs local

| Feature | Needs CF? |
| --- | --- |
| Browse homepage / rankings / timeline / search | No |
| `pnpm test` / catalog rebuild | No |
| Deploy Worker | Yes |
| Feedback KV / Access admin / Analytics Engine | Yes |

See [local-development.md](local-development.md) and [cloudflare.md](cloudflare.md) (production deploy plus Worker Previews / `wrangler preview`).

## Deeper references

- Curated data rules and file formats: [data-pipeline.md](data-pipeline.md)
- Known data issues: [data-issues.md](data-issues.md)
- Historical design notes: [design.md](design.md), including the dedicated homepage at `/` and the song ranking at `/rank`

## Maintainer workflow (optional)

This repo often develops in git worktrees under `~/projects/full-stack/miku-concert-stats.worktrees/<branch>`. Contributors can use any normal clone/branch workflow. Parallel task setup, status, ship, and leftover cleanup are driven by `vp run task` (`scripts/task.ts`: `start`, `status`, `dev-url`, `dev-stop`, `ship`, `clean`); `/continue` only decides the phase and implements the feature. Ship cleanup retries a forced worktree remove when leftover ignored files block a normal remove; agents should run `vp run task -- clean <branch>` for interrupted cleanup and fix `scripts/task/` when the helper itself is wrong, not hand-roll git/workspace commands.
