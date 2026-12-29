# Architecture

Hatsune Miku concert setlist stats: catalog in SQL, aggregation in the browser, Worker for SSR and a few APIs.

There is **no D1 and no R2**. The catalog is a built SQLite file (`public/data/catalog.sqlite`). Search is local-only on that catalog (no on-demand VocaDB lookup from the Worker).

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
| `data/schema.sql` + `data/increments/` | Source of truth for the catalog |
| `data/tours.json` + `shared/tours.ts` | Hand registry of tours and which 演出 belong to each; tour detail paths |
| `data/performance-setlists.json` → `programmes` | Each show key in `setlist.bindings` selects one `programmeId`. Missing or null bindings in this mode have no tracks. Each base slot contains one song or consecutive parts of a medley. A one-based `overrides` entry replaces that slot, with an empty array for omission or an empty base slot for an optional addition. Derivation stores the programme ID on the show and the slot in `source_position`. Tour tabs collect populated shows by ID. Legacy imports retain sequence grouping. |
| `data/tour-programmes.json` + `shared/tour-programme.ts` | Optional tour-level setlist skeleton (`tour_setlists` / `tour_shows` / `tour_setlist_alts`); curated `when_display` notes; `vp run derive:tour-programmes` → `0015` and overlays covered `performance_show_setlist_*` rows |
| `data/tour-posters.json` | Tour poster provenance (`posters[]` per tour). Optional `carouselYPercent` (0–100) sets homepage banner `object-position` Y. Originals in `public/posters/originals/`; packaged WebP previews via `vp run posters:package` (max width 1800). UI shows the first poster; fullscreen uses `originalSrc`. Source rank: official vertical → horizontal → site OG → cleaned screenshot → homemade (`poster-intake/README.md`). Homepage banner and `/tours/{id}` resolve 演出 → tour → poster. Tune Y at `/dev/carousel-poster-y` (dev-only) |
| `data/poster-artworks.json` | Generated index: every packaged poster path → one artwork id (hashed from the file bytes, so tours reusing one image through different paths share an id) and → its pixel size. Written by `scripts/poster-artworks.ts` (`vp run posters:artworks`, also run by `posters:package` / `prebuild`). The poster wall reads it via `shared/poster-artworks.ts`: artwork ids keep equal posters off one row, sizes give every slot (and its skeleton) the correct aspect before any image downloads |
| `scripts/vocadb/*`, derive/report scripts | Offline data pipeline |
| `scripts/report-tour-posters.ts` | Writes gitignored `temp/tour-poster-audit.md` for poster review |
| `scripts/build-catalog.ts` / `build-api.ts` | Emit sqlite + static `/api/v1` JSON (songs, series, **tours**, performances, producers, cities, reports) plus Worker rank/timeline/setlist assets |
| `shared/*` | Counting rules used by UI, API build, and tests. `series-poster-rows.ts` builds the tour rows/cards shared by the series pages and the poster wall (optional `tourLabel` callback for the active language; every card carries a content-based `posterKey` and a precomputed `posterAspect`); `poster-wall.ts` holds the wall’s marquee layout (alternating vertical/horizontal rows, aspect-ordered balancing so every row holds several posters and is at least one viewport wide, duplicate artwork kept on different rows, per-row drift speed/direction, centred tiling copies so a row always reaches both edges, overscan rows, and the vertical wrap `periodY` that makes the stack endless), the clicked-poster payload dialog morphs from, the zoom bounds and pinch scaling (one transform on the wall plane), and every tunable value in `POSTER_WALL_CONFIG`; `poster-artworks.ts` reads the generated artwork index (ids + pixel sizes); `poster-wall-placeholders.ts` builds the pre-catalog skeleton slots from committed JSON |
| `packages/poster-wall` | In Nuxt dev, poster encoding starts in the background after Nitro compiles. Early wall requests share the same work. Production and the standalone lab still encode during Vite startup. Canvas poster-wall engine and assembly lab, moved in from the former showcase. On /series/wall, SeriesPosterWall passes each card’s posterKey to the canvas layout. Within each orientation, shared artwork is distributed across distinct rows while tour ids remain independent. Clicking freezes the row immediately, and the dialog takes over the painted slot once its image has decoded. The live assembly and held portrait share logical row-height LOD. The build emits a lossless average-color portrait for blending with the 4096px artwork below 6px. Zooming reveals the whole artwork, detail tiles, 48px thumbnails and finally decoded posters. Export uses the unblended artwork. Exports `PosterWall` and related modules. `vp run dev:poster-wall` starts a single-page debug server (lab parameters + assembly playback) on port 3940. The lab wall uses the same tour primary posters as `/series/wall`, read from `data/tours.json`, `data/tour-posters.json`, `data/poster-artworks.json`, `public/posters`, and the built catalog, so a later poster change reaches both pages. Each build re-analyses the target portrait and every usable wall poster, then writes a new slot plan in which every one of those posters appears. Vite emits a compressed 60 fps flight asset through `virtual:wall-frames`. Both the default lab server and the site decode the same format once, match the opening wall to reserved slots, and use the same frame renderer. The browser batches visible filled and flying posters through TWGL.js and WebGL2 using a mipmapped texture array. The existing 2D canvas composites the result beneath lab guides and handles unsupported devices, context loss and Node exports. A free preview clips to the animation camera unless the operator enables offscreen drawing. On port 3940, `/api/lab/animation` runs the shared planner, camera and frame sampler with decaying horizontal row velocity and a displacement-corrected acceleration curve. The browser caches and draws frame chunks. The portrait plan, wall-frame binary, slot module, poster encodes and rendered portrait assets each have their own content-addressed cache key (`packages/poster-wall/scripts/cache-keys.ts`) covering only the artwork, semantic registry output and compute modules that shape that artifact, so unrelated site data or helper edits do not invalidate expensive poster-wall work and repeated builds with unchanged inputs skip generation. The cache lives under `node_modules/.cache/nuxt/poster-wall/` (including a `generated/` mirror of WebP outputs restored on clean checkouts), the directory Cloudflare Workers Builds' Nuxt build cache preserves when **Settings > Build > Build cache** is enabled. |
| `app/*` | Pages and UI; loads catalog client-side. `/` is the landing page; song rankings live at `/rank`; concert detail is `/tours/{id}` (legacy `/shows/{id}` redirects). Series browsing is `/series` + `/series/{id}`, and the immersive poster wall is `/series/wall` (`layout: 'blank'`, reached from the header nav right after the timeline and opened in a new tab; `?series=` / `?place=` scope it). `SeriesPosterWall` mounts the canvas engine from `@miku/poster-wall` for scrolling, pan, zoom, and assembly playback. `SeriesTourModal` still morphs the clicked poster into the dialog. `useTourTitles` localizes registry tour names (series label + place names) for the wall, series pages, homepage carousel, search hits, and adjacent-tour navigation |
| `server/api/v1/*` | Dynamic filters (search, rank, debuts, timeline) plus the parameterised `setlist` route, over build-time JSON assets. Each route is a thin wrapper around an exported `*Response(params)` function, so the chat tools call the same implementation in-process; `setlist` and the chat share `server/utils/api-setlists.ts` |
| `skills/query-concert-stats/` | Public API skill: facade `SKILL.md` + per-endpoint docs under `endpoints/` (served as `/skill.md` and `/skill/endpoints/<name>.md`) |
| `server/api/feedback*`, `/admin*`, analytics | Maintainer ops (Cloudflare bindings): feedback KV, Access, first-party page views and anomaly counts |
| `server/api/chat.post.ts` + `server/utils/chat.ts` + `shared/chat.ts` + `shared/chat-sentinel.ts` + `shared/performance-search.ts` + `shared/setlist-plan.ts` + `shared/chat-session.ts` + `shared/chat-markdown.ts` + `app/composables/useAiChatSession.ts` + `AiChatWidget` | Workers AI assistant ("Miku Concert Data Assistant"). The model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, chosen by measurement over eight cheap candidates (`scripts/model-screen.ts`): `glm-4.7-flash` never answered inside 45s, `granite-4.0-h-micro` mangles Chinese titles, and `llama-4-scout` ignores the refusal rule, so price per neuron alone is not a decision. `NUXT_CHAT_MODEL` overrides it. The system prompt is one **static** block (identity → language/style → scope → tools → ambiguity & context → counting rules → setlist rules → navigation & related pages → response shape, with good/bad examples) kept free of timestamps, ids, and per-request text, so Cloudflare's prefix cache can reuse it with the tool definitions; per-request context (song counts for titles the visitor named, the "must ask which performance" notice) is appended **after** the conversation, never spliced into the prefix. Its tools mirror the public API exactly — `query_concert_api` calls one documented `/api/v1` endpoint (validated against the same path list `/skill.md` publishes, list endpoints called with parameters refused before fetching, and an oversized response reported as `tooLarge` rather than truncated into unusable JSON) and `find_performances` searches the performance index through `shared/performance-search.ts`, which splits CJK text from digits (「魔法未来2024东京」 → three tokens), drops tokens that match no row (models corrupt retyped titles: `〜` becomes literal `\u2014`, characters get swapped) and, when the model's argument looks corrupted, searches the visitor's own message instead; once a performance is chosen it reads the trimmed `/api/v1/setlist` instead of the full detail file (one 場次 inline when only one exists, otherwise the 場次 labels plus a `setlistHref`, planned by `shared/setlist-plan.ts`), which cuts a setlist question's tool payload from ~7,000 to ~1,000 tokens, with candidate rows labelled by localized title + dates only; ambiguous matches set `mustClarify`, which ends tool use so the model must ask instead of guessing; `navigate_to` triggers in-site navigation. Every tool result carries the real page for the fact it returns (`page` for a performance, `page /songs/{id}` in the supplied song counts, and `url` fields rewritten to site paths by `sitePathOf`), because a result without one made the model invent plausible links (`/performances/8711`, `/characters/初音ミク`) that 404 — the prompt now lists the only page shapes the site serves and requires copying a path from a tool field into a Markdown link on the title. The renderer also links standalone site paths in older replies and uses catalog titles for song paths. Unrecoverable inference failures map to one friendly `503` instead of the raw provider text. Unanswerable questions return the bare sentinel `0` (`chat-sentinel.ts`), which stays in the transcript and in the history sent back to the model while the browser renders the localized `chat.unanswerable` sentence instead — no pattern matching on model prose. Tool calls run server-side against the same public API (no duplicated server assets), opened from the header AI control as a trailing inspector; `POST /api/chat` answers with a `text/event-stream` body (`delta` frames, then `done` with actions); the tool loop reads OpenAI-style `choices[0].message` output, echoes `tool_calls` back with one `tool` message per result, sends the final round without `tools` so the model must answer, and pre-resolves song titles the visitor named; each round logs `usage` (input/output tokens and neurons) in dev, so a question's real cost is visible — measured at ~183 neurons per question across the five-scenario suite, which is ~54 questions inside the 10,000-neuron free allowance; tools never fetch the site's own origin: dynamic routes call the same response function as their public handler (`searchResponse` / `rankResponse` / `debutsResponse` / `timelineResponse` / `setlistResponse`) and static `/api/v1` files are read through the Worker `ASSETS` binding — a Worker fetching its own hostname reaches itself again and intermittently fails with Cloudflare `522`, which broke setlist questions in production, while local `nuxt dev` falls back to `$fetch` because its origin is a separate Node server; the performance index comes from the bundled `server/assets/api/setlists.json`, so no chat-specific copy of the catalogue is fetched; local `nuxt dev` streams a fixed Markdown preview reply, `dev:ai` runs the same loop against the remote Workers AI binding through wrangler; answers render through `marked` (`renderChatMarkdown` escapes raw HTML and unsafe protocols) with a client-side typewriter reveal, and answer links navigate in-app instead of reloading; the transcript/status/draft live in `useState` (layout swaps keep the conversation) and are cached in localStorage (`chat-session.ts`, 24h TTL) so a reload restores the last conversation; the dock itself always starts closed |
| `/raw` + `server/api/dev/raw/*` | Dev-only source browser (ignored in production builds) |
| `/dev/carousel-poster-y` + `server/api/dev/carousel-posters` | Dev-only carousel poster Y-percent tuner (writes `data/tour-posters.json`; ignored in production builds) |

## Public read-only JSON API

Static files under `public/api/v1` (copied into the Worker). Built by `scripts/build-api.ts` from the catalog sqlite plus hand JSON such as `data/tours.json`. Contract docs live in `skills/query-concert-stats/` — keep `index.json` endpoint paths, skill table, endpoint sub-docs, and this section aligned when routes change.

| Artifact | Role |
| --- | --- |
| `index.json` / `filters.json` | Machine TOC and filter ids |
| `songs*.json`, `series*.json`, `tours*.json`, `performances*.json`, `producers*.json`, `cities.json` | Static catalogue projections |
| `reports/*.json` | Quality / setlist-difference reports |
| `server/assets/api/rank.json`, `timeline.json`, `setlists.json` | Inputs for dynamic `/api/v1/rank`, `/debuts`, `/timeline`, and the trimmed `/api/v1/setlist` (`shared/setlist-api.ts`) |

UI languages: `zh` / `zh-Hant` / `ja` / `ko` / `en` (`i18n/modules/` → split JSON for `@nuxtjs/i18n`; the dev watcher reloads edited module files fresh from disk).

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
| AI chat (`POST /api/chat`) | Yes (Workers AI binding, optional Model Studio fallback) |

See [local-development.md](local-development.md) and [cloudflare.md](cloudflare.md) (production deploy plus Worker Previews / `wrangler preview`).

## Deeper references

- Curated data rules and file formats: [data-pipeline.md](data-pipeline.md)
- Known data issues: [data-issues.md](data-issues.md)
- Historical design notes: [design.md](design.md), including the dedicated homepage at `/` and the song ranking at `/rank`

## Maintainer workflow (optional)

This repo often develops in git worktrees under `~/projects/full-stack/miku-concert-stats.worktrees/<branch>`. Contributors can use any normal clone/branch workflow. Parallel task setup, status, ship, and leftover cleanup are driven by `vp run task` (`scripts/task.ts`: `start`, `status`, `dev-url`, `dev-stop`, `ship`, `clean`); `/continue` only decides the phase and implements the feature. Ship cleanup retries a forced worktree remove when leftover ignored files block a normal remove; agents should run `vp run task -- clean <branch>` for interrupted cleanup and fix `scripts/task/` when the helper itself is wrong, not hand-roll git/workspace commands.

## Live setlist credits

In performance details, shows[].items[].medleyPart groups individually credited songs. Its id identifies the group, number is the printed programme number (including E1), and position starts at 1 inside each group. Count each song row once. `describeSetlistProgrammes` (`shared/performance-setlist-query.ts`) derives each printed row's programme group, part order, part count, group span and display serial number from that row's own `medleyPart` entries, so shows with different medley lengths keep independent boundaries. The displayed serial number is the 1-based group ordinal (plain digits, never the source `E1` prefix), preserving continuous numbering across encores; `formatSetlistNumber` pads numeric labels to two digits (`01`, `09`, `10`) for display only and leaves prefixed labels unchanged. `splitMedleyRemark` (`shared/setlist-remarks.ts`) extracts specific medley titles for the 备注 column and removes bare `メドレー` markers; `normalizeSetlistRemark` strips leading `仅`/`僅` scopes and redundant medley words (`串烧`/`組曲`/`メドレー`) before display and comparison. `ShowSetlistTable` merges 备注 cells vertically only across consecutive rows of the same medley sequence whose displayed remark text matches and is not the empty `—` placeholder; non-medley alternatives and other shows' medleys stay separate.

On /api/v1/performances/{id}.json, shows[].items[].liveVocals lists confirmed singers for that rendition. An empty array means instrumental. An omitted field means unverified. Never infer live singers from the recording credits. The compact setlist endpoint omits this field. Use shows[].showtimeLocal (HH:MM) with the performance timezone. A performance with multiple start times has a null summary showtimeLocal.

Curated song rows in data/performance-setlists.json supply liveVocals through the setlist generator and the nullable live_vocals JSON column. ShowSetlistTable uses original song credits as a fallback for unverified rows. Instrumental rows show original lead singers as labelled chips for reference only. Song rankings still count instrumental appearances.

## Setlist image export
The AI chat widget can also trigger the same browser-side export directly: assistant answers may include the inline marker `[[setlist-download:performanceId]]` (or `[[setlist-download:performanceId|label]]`), which `shared/chat-markdown.ts` renders as a download button. The system prompt tells the model to proactively append that marker whenever its answer presents a concrete performance's setlist, not only when the visitor asks for an image or export, and only with a `performanceId` returned by a tool for a performance whose setlist was retrieved; the live chat path has no server-side keyword matching; only the dev-only `vp dev` preview (`shared/chat-preview.ts`, exact preset prompt match) returns fixed test replies, including one with the marker. Clicking the button loads the catalog if needed and calls `exportSetlistForPerformance` in `app/utils/setlist-image.ts`, which reconstructs the tour programme or 场次 print rows and delegates to the existing `outputSetlist` canvas download path; the `AiChatWidget` handles the delegated click and localizes the marker default label. Client chat row ids use `shared/random-id.ts`, which falls back to `crypto.getRandomValues` when `crypto.randomUUID` is unavailable on plain-HTTP LAN dev origins.

On demand, ShowSetlistTable snapshots its localized print rows and tour metadata. The browser-only drawing path in app/utils/setlist-image.ts measures text, draws medley group labels and bands plus part badges (not the first medley song's remark/title text), draws the local poster when available, generates a tour QR code locally with uqr and the site logo, and encodes WebP (quality 0.9, PNG fallback). Remarks stay on the page, so the image has no 备注 column to merge. Web Share receives the image file when supported. Downloads use a short-lived blob URL, also used if sharing is unavailable. Cancelling the share sheet does nothing. No API or persisted image is involved.

## Production hostname

`shared/site.json` supplies the canonical host and trusted aliases. Runtime links, API
generation, chat prompts, export QR codes and release reporting use the canonical host.
Both Analytics Engine dashboards filter on the same exact host list before aggregation.
Edit [the site configuration](cloudflare.md#change-the-public-domain) to keep static
Markdown and poster metadata aligned with the runtime configuration.
