# Architecture

Hatsune Miku concert setlist stats: catalog in SQL, aggregation in the browser, Worker for SSR and a few APIs.

There is **no D1 and no R2**. The catalog is a built SQLite file (`public/data/catalog.sqlite`). Search is local-only on that catalog (no on-demand VocaDB lookup from the Worker).

## Instrumental renditions

The browser ranking and timeline character chart include all renditions by default. With `instrumental=0`, ranking skips rows with explicit `liveVocals: []` before counting shows or events. The timeline caches song IDs with at least one sung or unverified rendition per performance for character selection and counts. Other charts retain the full repertoire of matching performances.

## Reusable model layer

`server/lib/llm/index.ts` exposes `runModel` for plain messages or tool conversations. Callers supply bindings, the primary model, messages and optional tool definitions plus an executor. The layer normalizes provider responses, records usage and continues tool rounds without depending on Nitro, navigation, catalog data, or chat wording. The concert assistant owns its system prompt, tool implementations, clarification policy and localized fallback. Its optional `compare_setlists` tool intersects live song IDs across two series and years from the timeline asset. The model chooses when to call it and explains the result.

## Chat provider selection

`server/lib/llm/providers.ts` keeps Workers AI first and optionally retries the current round using the [Beijing Model Studio endpoint](./cloudflare.md#chat-fallback). The same model continues subsequent tool rounds unless another failure requires switching. The server converts tool definitions to OpenAI format, carries tool results forward, and keeps GLM reasoning local to its own rounds. All models request non-thinking mode except GLM-5.4 (low effort). A rejected thinking option skips that model.

Each warm Worker remembers Cloudflare quota errors for ten minutes and temporary failures for 30 seconds. A new request after cooldown probes Cloudflare again. Model Studio free quota stops last through the listed expiry date in Beijing. Cold Workers may independently retry exhausted models. If no provider can finish, chat returns a generic 503.

## Stack

- pnpm workspace: the Nuxt app at the root plus `packages/poster-wall` (`@miku/poster-wall`)
- Nuxt 4 (`app/`), Nuxt UI 4, Tailwind CSS 4
- Shared TypeScript under `shared/` (stats, setlists, i18n, names)
- better-sqlite3 at build time; sql.js in the browser
- Nitro preset `cloudflare_module` for production

## Modules

| Path | Role |
| --- | --- |
| `data/schema.sql` + `data/increments/` + `data/*.json` | Source of truth for the catalog: committed increments plus the JSON sources the derived layers are rendered from |
| `data/tours.json` + `shared/tours.ts` | Hand registry of tours and which 演出 belong to each; tour detail paths |
| `data/performance-setlists.json` → `programmes` | Each show key in `setlist.bindings` selects one `programmeId`. Missing or null bindings in this mode have no tracks. Each base slot contains one song or a dedicated medley object (`medleyNumber`, optional `name`, `songs[]`); the same medley object works inline in flat `songs` and `slots` arrays. A one-based `overrides` entry replaces that slot, with an empty array for omission or an empty base slot for an optional addition. Derivation stores the programme ID on the show and the slot in `source_position`, and writes a dedicated medley `name` into derived `medleys.name` (a medley the source did not name keeps the short generated label `メドレー <number>`, marked in `medleys.note`). Tour tabs collect populated shows by ID. Legacy imports retain sequence grouping. |
| `data/tour-programmes.json` + `shared/tour-programme.ts` | Optional tour-level setlist skeleton (`tour_setlists` / `tour_shows` / `tour_setlist_alts`); curated `when_display` notes; the tour programme layer is derived while the catalog is built and overlays covered `performance_show_setlist_*` rows |
| `data/tour-posters.json` | Tour poster provenance (`posters[]` per tour). Optional `carouselYPercent` (0–100) sets homepage banner `object-position` Y. Originals in `public/posters/originals/`; packaged WebP previews via `vp run posters:package` (max width 1800). UI shows the first poster; fullscreen uses `originalSrc`. Source rank: official vertical → horizontal → site OG → cleaned screenshot → homemade (`poster-intake/README.md`). Homepage banner and `/tours/{id}` resolve 演出 → tour → poster. Tune Y at `/dev/carousel-poster-y` (dev-only) |
| `data/poster-artworks.json` | Generated index: every packaged poster path → one artwork id (hashed from the file bytes, so tours reusing one image through different paths share an id) and → its pixel size. Written by `scripts/poster-artworks.ts` (`vp run posters:artworks`, also run by `posters:package` / `prebuild`). The poster wall reads it via `shared/poster-artworks.ts`: artwork ids keep equal posters off one row, sizes give every slot (and its skeleton) the correct aspect before any image downloads |
| `scripts/vocadb/*`, derive/report scripts | Offline data pipeline |
| `scripts/report-tour-posters.ts` | Writes gitignored `temp/tour-poster-audit.md` for poster review |
| `scripts/build-catalog.ts` / `build-api.ts` | Emit sqlite + static `/api/v1` JSON (songs, series, **tours**, performances, producers, cities, reports) plus Worker rank/timeline/setlist assets |
| `shared/*` | Counting rules used by UI, API build, and tests. `series-poster-rows.ts` builds tour rows/cards shared by series pages and the poster wall (optional `tourLabel`, content-based `posterKey`, precomputed `posterAspect`); `poster-wall.ts` holds the marquee layout (alternating vertical/horizontal rows, aspect balancing, duplicate artwork on different rows, per-row drift/direction, centred tiling copies, overscan rows, vertical `periodY` wrap, zoom/pinch bounds on one wall-plane transform) and every `POSTER_WALL_CONFIG` knob; `poster-artworks.ts` reads the generated artwork index (ids + pixel sizes); `poster-wall-placeholders.ts` builds pre-catalog skeleton slots from committed JSON |
| `packages/poster-wall` | Canvas poster-wall engine and assembly lab. In Nuxt dev, poster encoding starts after Nitro compiles and early wall requests share the work; production and the standalone lab encode during Vite startup. On `/series/wall`, `SeriesPosterWall` passes each card's `posterKey`, shared artwork spreads across distinct rows while tour ids stay independent, clicking freezes the row, and the dialog takes over after decode. Live assembly and held portrait share row-height LOD; build emits a lossless average-color portrait for blending under 4096px artwork below 6px; zoom reveals detail tiles/thumbnails/artwork and export uses unblended artwork. `vp run dev:poster-wall` serves the one-page lab on port 3940 from the same tour posters/data; each build re-analyses portrait + wall posters into a slot plan and Vite emits compressed 60fps `virtual:wall-frames`, which site and lab decode once, match to the opening wall, and render with the same renderer. Browser batches filled/flying posters via TWGL WebGL2 mipmapped texture array; 2D canvas fallback handles unsupported devices, context loss, and Node exports; free preview clips to animation camera unless offscreen enabled; `/api/lab/animation` runs the shared planner/camera/sampler with decaying horizontal row velocity and displacement-corrected acceleration; browser caches frame chunks. Content-addressed cache keys (`scripts/cache-keys.ts`) cover plan, wall frames, slots, poster/portrait assets under `node_modules/.cache/nuxt/poster-wall/` (including `generated/` WebP mirror restored on clean checkouts), preserved by Workers Builds' Nuxt build cache |
| `app/*` | Pages and UI; loads catalog client-side. `/` is the landing page; song rankings live at `/rank`; concert detail is `/tours/{id}` (legacy `/shows/{id}` redirects). Series browsing is `/series` + `/series/{id}`, and the immersive poster wall is `/series/wall` (`layout: 'blank'`, reached from the header nav right after the timeline and opened in a new tab; `?series=` / `?place=` scope it). `SeriesPosterWall` mounts the canvas engine from `@miku/poster-wall` for scrolling, pan, zoom, and assembly playback. `SeriesTourModal` still morphs the clicked poster into the dialog. `useTourTitles` localizes registry tour names (series label + place names) for the wall, series pages, homepage carousel, search hits, and adjacent-tour navigation |
| `server/api/v1/*` | Dynamic filters (search, rank, debuts, timeline) plus the parameterised `setlist` route, over build-time JSON assets. Each route is a thin wrapper around an exported `*Response(params)` function, so the chat tools call the same implementation in-process; `setlist` and the chat share `server/utils/api-setlists.ts` |
| `skills/query-concert-stats/` | Public API skill: facade `SKILL.md` + per-endpoint docs under `endpoints/` (served as `/skill.md` and `/skill/endpoints/<name>.md`) |
| `server/api/feedback*`, `/admin*`, analytics | Maintainer ops (Cloudflare bindings): feedback KV, Access, first-party page views and anomaly counts |
| `server/api/chat.post.ts` + `server/utils/chat.ts` + `shared/chat.ts` + `shared/chat-sentinel.ts` + `shared/performance-search.ts` + `shared/setlist-plan.ts` + `shared/chat-session.ts` + `shared/chat-markdown.ts` + `app/composables/useAiChatSession.ts` + `AiChatWidget` | Workers AI assistant ("Miku Concert Data Assistant"). Default model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, chosen by measurement with `scripts/model-screen.ts`; `NUXT_CHAT_MODEL` overrides. System prompt is one static sectioned block kept free of timestamps/ids/per-request text so Cloudflare prefix cache can reuse it with tool definitions; per-request context (named-song counts, `mustClarify` notices) is appended after the conversation. Tools mirror the public API: `query_concert_api` calls one documented `/api/v1` endpoint validated against the `/skill.md` path list (list endpoints refuse parameters before fetch; oversized responses report `tooLarge`); `find_performances` searches the bundled `server/assets/api/setlists.json` via `shared/performance-search.ts` (splits CJK text from digits, drops unmatched tokens, retries the visitor's own message on corrupted arguments, sets `mustClarify` for ambiguity, and reads the trimmed `/api/v1/setlist` — one show inline or show labels plus `setlistHref` from `shared/setlist-plan.ts`, candidate rows labelled by localized title + dates); `navigate_to` navigates in-site. Every tool result carries real `page`/`url` site paths (`sitePathOf`), the prompt lists only supported page shapes, and the renderer links standalone site paths in older replies using catalog song titles. Unrecoverable inference failures map to a friendly `503`; unanswerable questions return the bare sentinel `0` (`chat-sentinel.ts`), kept in transcript/history while the browser renders localized `chat.unanswerable` instead of pattern-matching prose. `POST /api/chat` returns SSE (`delta` frames, `done` with actions); the tool loop echoes `tool_calls`, sends the final round without `tools`, pre-resolves named song titles, and logs per-round usage in dev. Tools never fetch the site's own origin: dynamic routes call the same response functions in-process and static assets read through Worker `ASSETS` (local dev falls back to `$fetch`); the performance index comes from `server/assets/api/setlists.json`; local `nuxt dev` streams a fixed Markdown preview, `dev:ai` runs the remote Workers AI binding via wrangler. Answers render via `marked` (`renderChatMarkdown` escapes HTML/unsafe protocols) with typewriter reveal and in-app link navigation; transcript/status/draft live in `useState` and localStorage (`chat-session.ts`, 24h TTL); the dock starts closed |
| `/raw` + `server/api/dev/raw/*` | Dev-only source browser (ignored in production builds) |
| `/dev/carousel-poster-y` + `server/api/dev/carousel-posters` | Dev-only carousel poster Y-percent tuner (writes `data/tour-posters.json`; ignored in production builds) |

## Public read-only JSON API

Static files under `public/api/v1` (copied into the Worker). Built by `scripts/build-api.ts` from the catalog sqlite plus hand JSON such as `data/tours.json`. Contract docs live in `skills/query-concert-stats/` — keep `index.json` endpoint paths, skill table, endpoint sub-docs, and this section aligned when routes change.

The Nuxt module `modules/public-api.ts` regenerates documentation during setup and watches the public GET routes, resource files and Skill templates in development. Each `server/api/v1/<name>.get.ts` opts in with `export const publicApi` plus a default handler. Use lowercase letters and hyphens. Route handlers apply their Zod query and response schemas. Import Nitro storage lazily so that the generator can load the route in Node.

Static resources live under `scripts/resources/`. Each `*.json.ts` module supplies its summary, index key, reference family, schema, example and build function. The filename supplies the public path. For example, `songs/[id].json.ts` emits one detail per id. The catalog build prepares the shared data, invokes each discovered builder and validates the serialized results. Changes to resources trigger an API rebuild during development.

`scripts/public-api.ts` exports query inputs and response outputs through Standard JSON Schema (2020-12), checks the examples and produces OpenAPI 3.1 at `/api/v1/openapi.json`. It covers all five dynamic operations and fifteen static URL patterns, including the index. The index omits itself and retains the historical query templates. The OpenAPI document is a discovery artifact. It does not describe itself.

The Markdown generator groups operations by reference family. Edit counting rules, answer guidance and workflows in `scripts/skill-templates/`. Only the rendered files under `skills/query-concert-stats/` are bundled. The private `references.json` manifest tracks obsolete references.

Run `vp run build:catalog` before the first check, then `vp run build:skill-docs` and `vp run build:skill-docs -- --check`. The checker compares the generated Markdown, OpenAPI and the endpoint map of an existing index. Edits to imported schema helpers require rerunning the generator.

| Artifact | Role |
| --- | --- |
| `index.json` / `filters.json` | Machine TOC and filter ids |
| `songs*.json`, `series*.json`, `tours*.json`, `performances*.json`, `producers*.json`, `cities.json` | Static catalogue projections |
| `reports/*.json` | Quality / setlist-difference reports |
| `server/assets/api/rank.json`, `timeline.json`, `setlists.json` | Inputs for dynamic `/api/v1/rank`, `/debuts`, `/timeline`, and the trimmed `/api/v1/setlist` (`shared/setlist-api.ts`) |
| `openapi.json` | Operations, parameters, examples and response schemas for static and dynamic queries |

UI languages: `zh` / `zh-Hant` / `ja` / `ko` / `en` (`i18n/modules/` → split JSON for `@nuxtjs/i18n`; the dev watcher reloads edited module files fresh from disk).

## Data flow

```mermaid
flowchart LR
  increments[data/increments SQL] --> build[build-catalog]
  json[data JSON sources] --> derive[derived layers rendered at build time]
  derive --> build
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
| AI chat (`POST /api/chat`) | Yes (Workers AI binding, optional Model Studio fallback) |

See [local-development.md](local-development.md) and [cloudflare.md](cloudflare.md) (production deploy plus Worker Previews / `wrangler preview`).

## Deeper references

- Curated data rules and file formats: [data-pipeline.md](data-pipeline.md)
- Known data issues: [data-issues.md](data-issues.md)
- Historical design notes: [design.md](design.md), including the dedicated homepage at `/` and the song ranking at `/rank`

## Maintainer workflow (optional)

This repo often develops in git worktrees under `~/projects/full-stack/miku-concert-stats.worktrees/<branch>`. Contributors can use any normal clone/branch workflow. Parallel task setup, status, ship, and leftover cleanup are driven by `vp run task` (`scripts/task.ts`: `start`, `status`, `dev-url`, `dev-stop`, `ship`, `clean`); `/continue` only decides the phase and implements the feature. Ship cleanup retries a forced worktree remove when leftover ignored files block a normal remove; agents should run `vp run task -- clean <branch>` for interrupted cleanup and fix `scripts/task/` when the helper itself is wrong, not hand-roll git/workspace commands.

## Live setlist credits

In performance details, shows[].items[].medleyPart groups individually credited songs. Its id identifies the group, number is the printed programme number (including E1), and position starts at 1 inside each group. Count each song row once. `describeSetlistProgrammes` (`shared/performance-setlist-query.ts`) derives each printed row's programme group, part order, part count, group span and display serial number from that row's own `medleyPart` entries, so shows with different medley lengths keep independent boundaries. The displayed serial number is the 1-based group ordinal (plain digits, never the source `E1` prefix), preserving continuous numbering across encores; `formatSetlistNumber` pads numeric labels to two digits (`01`, `09`, `10`) for display only and leaves prefixed labels unchanged. Curated medley names live on their medley objects and propagate to derived `medleys.name` (falling back to `<source title> #<number>` when unnamed); `curatedMedleyTitle` reads only dedicated names for the 备注 column, while song notes hold song-specific remarks. `splitMedleyRemark` (`shared/setlist-remarks.ts`) remains for legacy notes with embedded markers; `normalizeSetlistRemark` strips leading `仅`/`僅` scopes and redundant medley words (`串烧`/`組曲`/`メドレー`) before display and comparison. `ShowSetlistTable` merges 备注 cells vertically only across consecutive rows of the same medley sequence whose displayed remark text matches and is not the empty `—` placeholder; non-medley alternatives and other shows' medleys stay separate.

On /api/v1/performances/{id}.json, shows[].items[].liveVocals lists confirmed singers for that rendition. An empty array means instrumental. An omitted field means unverified. Never infer live singers from the recording credits. The compact setlist endpoint omits this field. Use shows[].showtimeLocal (HH:MM) with the performance timezone. A performance with multiple start times has a null summary showtimeLocal.

Curated song rows in data/performance-setlists.json supply liveVocals through the setlist generator and the nullable live_vocals JSON column. ShowSetlistTable uses original song credits as a fallback for unverified rows. Instrumental rows show original lead singers as labelled chips for reference only. Song rankings still count instrumental appearances.

## Setlist image export
The AI chat widget can also trigger the same browser-side export directly: assistant answers may include the inline marker `[[setlist-download:performanceId]]` (or `[[setlist-download:performanceId|label]]`), which `shared/chat-markdown.ts` renders as a download button. The system prompt tells the model to proactively append that marker whenever its answer presents a concrete performance's setlist, not only when the visitor asks for an image or export, and only with a `performanceId` returned by a tool for a performance whose setlist was retrieved; the live chat path has no server-side keyword matching; only the dev-only `vp dev` preview (`shared/chat-preview.ts`, exact preset prompt match) returns fixed test replies, including one with the marker. Clicking the button loads the catalog if needed and calls `exportSetlistForPerformance` in `app/utils/setlist-image.ts`, which reconstructs the tour programme or 场次 print rows and delegates to the existing `outputSetlist` canvas download path; the `AiChatWidget` handles the delegated click and localizes the marker default label. Client chat row ids use `shared/random-id.ts`, which falls back to `crypto.getRandomValues` when `crypto.randomUUID` is unavailable on plain-HTTP LAN dev origins.

On demand, ShowSetlistTable snapshots its localized print rows and tour metadata. The browser-only drawing path in app/utils/setlist-image.ts measures text, draws medley group labels and bands plus part badges (not medley names or song remarks), draws the local poster when available, generates a tour QR code locally with uqr and the site logo, and encodes WebP (quality 0.9, PNG fallback). Remarks stay on the page, so the image has no 备注 column to merge. Web Share receives the image file when supported. Downloads use a short-lived blob URL, also used if sharing is unavailable. Cancelling the share sheet does nothing. No API or persisted image is involved.

## Production hostname

`shared/site.json` supplies the canonical host and trusted aliases. Runtime links, API
generation, chat prompts, export QR codes and release reporting use the canonical host.
Both Analytics Engine dashboards filter on the same exact host list before aggregation.
Edit [the site configuration](cloudflare.md#change-the-public-domain) to keep static
Markdown and poster metadata aligned with the runtime configuration.
