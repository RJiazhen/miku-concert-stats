# Hatsune Miku Concert Setlist Statistics — Design

> Product scope, data boundaries, and durable design rules. Current runtime behavior lives in
> [architecture.md](architecture.md); visible UI rules live in [visual-design-plan.md](visual-design-plan.md);
> curation and schema details live in [data-pipeline.md](data-pipeline.md).

This document fixes scope, data boundaries, and module boundaries. Show start times are written only when sourced; when data is missing the UI stays empty rather than inventing values.

## Goals and scope

Catalog setlists for Crypton-sponsored Hatsune Miku concerts and let the browser compare repertoire across 场次, 演出, series, and years. Included series and manual additions are listed in [data-pipeline.md](data-pipeline.md).

Each record stores series, 演出, setlist rows, songs, uploads, and observations, with **concert calendar date** and **edition premiere** kept separate. Edition premiere is the first dated 演出 with role `show` for that `series_id + series_number`; 场次 whose name or description match broadcast / livestream are tagged `broadcast` and do not count as premiere. VocaDB `date` is day-only, stored as `time_precision = day`. Local `HH:MM` and `Asia/Tokyo` are written only when the description cites `Showtime` / `開演` and the venue country is JP (Japan has no DST). Setlist publication time is not on the public API setlist object; the field stays empty.

Mashups (`songType = Mashup`) are split into component songs before counting. Rows without verifiable components go into an unsplit quarantine and do not count as one track in interval stats.

## Non-goals

- No activities, clubs, or projects outside the included catalog series.
- No play counts or estimates on any platform. No niconico unofficial view APIs, no Bilibili view counts; VocaDB description “殿堂入り” text is not data.
- No routine aggregation on Workers. Workers only do first-paint SSR and a few dynamic APIs.
- No downloading or redistributing third-party covers, lyrics, or official logos.

## Approach and trade-offs

**Nuxt 4 + Nitro `cloudflare-module`.** Vue (arrow-function constraints) and Workers SSR, deployed directly as a Worker. Cost: stats run on the client; first paint is shell-only until the catalog downloads.

**SQL increment files are source; SQLite is build output.** Reviewable SQL is committed to Git. The browser opens built `catalog.sqlite` read-only via sql.js, then aggregates with the same TypeScript on the client. No second SQL for aggregation, to avoid wasm SQL drifting from test SQL. Cost: full DB download; acceptable at roughly two hundred 演出. No better-sqlite3 on the server (native modules cannot run on Workers). Cloudflare does not compress `sqlite`, so the build also writes `catalog.sqlite.gz` for browser-side decompression.

**VocaDB is a peer reference, not the standard.** `https://vocadb.net/api/`, JSON, custom User-Agent, ≥ 300 ms between requests, cached raw responses. DB content is CC BY per [VocaDB License](https://wiki.vocadb.net/docs/license); pages link back. Ingest order: official site → 萌娘百科 → 初音ミク Wiki → VocaDB. `performances.id` / `series.id` / `songs.id` reuse VocaDB ids when possible; reserved local ranges when absent; when VocaDB disagrees, keep collected data—do not rewrite upstream or ourselves. If this project has a setlist for a 演出, that 演出 enters stats regardless of upstream setlist presence. Cost: most showtimes missing; date precision stops at day.

## Online 演出 designation

Online, livestream, and VR 演出 with no physical venue do not use geographic country codes. They use `performances.country_code = ONLINE` (not ISO 3166-1 alpha-2), counted separately from city-based 演出, shown as their own “online” bar segment on the timeline city-migration chart without affecting domestic Japan, overseas, or true unknown country. Series and tour pages print 「线上」 for these rows instead of 「未知地点」, and city ranking / timeline unknown-city counters skip them. List maintained in `data/increments/0014-online-designation.sql` (currently 8: Twitch, bilibili, and オンライン streams); `pnpm collect` rewrites `0001`, but `0014` runs after `0001` and `0013` so designation is not lost.

## Modules and responsibilities

| Module | Responsibility |
| --- | --- |
| Collect | Fetch series, 演出, setlists, songs, PVs; tag broadcast 场次; parse sourced showtimes; quarantine unsplit mashups |
| SQL | Schema, escaped increments, apply to SQLite |
| Stats | Count by 场次 / 演出, group across series and years, merge variants |
| Site | SSR shell, client catalog read, filters and charts, attribution |
| Search | In-page search matches downloaded local catalog only; no off-site queries |
| Workflow | CI lint, typecheck, tests, catalog build; weekly collect and commit SQL on diff |

## Repository and generated files

- Root README and `docs/README.{zh-CN,zh-Hant,ja}.md` are visitor-facing multilingual entry points; all other repo docs under `docs/` are English-only. Former parallel translated docs are not kept; in-app UI strings and `data/` song/place/character display names stay localized.
- `public/data/catalog.sqlite` (and browser gzip copy `catalog.sqlite.gz`) and sql.js wasm are build copies, not committed source.
- Read-only references: [VocaDB Public API](https://wiki.vocadb.net/docs/public-api), [Events](https://wiki.vocadb.net/docs/events), [License](https://wiki.vocadb.net/docs/license), [Cloudflare Workers full-stack routing](https://developers.cloudflare.com/workers/static-assets/routing/full-stack-application/).

## Data flow

```mermaid
flowchart LR
  subgraph sources [Sources]
    VocaDB["VocaDB REST API"]
  end
  subgraph repo [Repository]
    SQL["data/schema.sql + increments"]
    Build["scripts/build-catalog.ts"]
    SQLite["catalog.sqlite"]
  end
  subgraph edge [Cloudflare Worker]
    SSR["Nuxt SSR shell"]
  end
  subgraph browser [Browser]
    Wasm["sql.js"]
    Stats["shared/stats.ts"]
  end
  VocaDB --> SQL
  SQL --> Build --> SQLite --> Wasm --> Stats
  SSR --> browser
```

Edition premiere rules are computed in `shared/premiere.ts` before SQL write and stored in `edition_premieres` (name kept; meaning is first 演出 of a series edition year) for review.

## Risks and verification

| Risk | Mitigation |
| --- | --- |
| VocaDB date is UTC midnight, not show start | Precision `day`; clock time requires excerpt from description |
| Multi-city edition; late broadcast mistaken for premiere | Exclude `broadcast`; premiere is earliest `show` |
| Mashup counted as one song | Quarantine without components; exclude from denominator |
| Collector saturates API | Configured series only, ≥ 300 ms gap, custom UA; fail over budget instead of shard spam |
| Stats or native sqlite on Workers by mistake | Aggregate client-only; server routes use `fetch` only |

Verification:

- `vp test` covers premiere, showtime parsing, mashups, variant merge, count semantics, and catalog SQL assertions (including the 2014 マジカルミライ Osaka premiere `2014-08-30`).
- `vp lint` and `vp run typecheck`.
- Verify UI on the worktree dev server; leave visual judgment to the user (see `AGENTS.md`).

## Song appearance ranking

The ranking page counts how many times each song appeared. Aggregation stays pure functions in `shared/stats.ts`, reading loaded catalog rows (prefer 场次 layer `performance_show_setlist_items`; fall back to `setlist_item_songs` / `setlist_items`, plus `songs`, `performances`, `series`); no separate SQL.

Counts are not VocaDB-authoritative: if this project has a setlist for a 演出 (upstream list, album fill, or wiki-only table with empty `song_list_id`), that 演出’s tracks enter ranking, song appearances, and producer stats.

Three levels align with VocaDB: series (`series`) > 演出 (one `performances` row = one VocaDB release event = one city stop) > 场次 (one calendar day, or separate day/night 场次 same day).

Two count modes:

- `show` (by 场次, default): read `performance_show_setlist_items`, dedupe by `show_key`. Three-day tour = 3; same-day matinee + evening = 2; undated 演出 has no 场次. Legacy catalogs without expanded rows fall back to `event-schedule.ts` and note parsing (notes naming day / half-day / 场次 number count only those 场次; else one row counts all 场次 of that 演出); unresolved 场次 get approximate counts marked uncertain.
- `event` (by 演出): each `performances` row counts at most once. Osaka and Tokyo same year each count once; no merge by `series_id` + `series_number`.

Filters:

- Series id list; omit or empty = all series.
- Closed year range on `start_date` calendar year. Undated 演出 excluded when any year bound is set.
- `includeBroadcast` false excludes `role = broadcast` and 演出 whose name, Japanese name, or `series_suffix` match livestream, online, オンライン, VR, ＶＲ, 配信. Descriptions are not on `performances`; `performance_links.description` is usually link titles (e.g. “Online Live Information” on an in-person stop) and does not drive exclusion.
- `includeMedleyComponents` false counts only `setlist_item_songs.role = listed`. `component` counts only when true. Unsplit mashups are not in `setlist_item_songs`; neither mode counts them.

Each row outputs song id, name (`songs.name`), producer credit, count, distinct 演出 count, earliest and latest year. Songs with count 0 are omitted. Default sort: count desc, song id asc. `seriesCount` remains in the return value but is not shown; the performance-count column uses `performanceCount` (distinct 演出 rows; same in both modes).

Medleys are included by default. The ranking URL persists an opt-out as `medley=0`, excluding grouped individual tracks, whole medley rows and source components. The ranking page is this sortable table with mode, multi-series, year, broadcast/VR, and medley-component controls. Coverage note: default is 场次 counts; 演出 mode counts each city stop once.

## Setlist notes and per-场次 parsing

`setlist_items.notes` holds VocaDB setlist-row free text. Collect already writes this column; raw responses live in `data/cache`; committed `data/increments/0001-vocadb-catalog.sql` includes these notes (e.g. setlist 17933’s 「愛の詩」 and 「サイハテ」). Empty notes mean every 演出 under that setlist played the song. No re-fetch for this.

`shared/rotation.ts` parses notes into 场次 sets. City names align to 演出 sharing that `song_list_id` (name, Japanese name, venue, `series_suffix`). `Day N` is the Nth distinct date in that city by sorted dates from `start_date` through `end_date` inclusive. Multi-day 演出 still maps those days to one 演出 record.

When uncertain, keep identified 场次 and record why: city only but multiple 演出 or days; day with matinee/evening or note says daytime / nighttime / 1st / 2nd show; unparseable format; city matches no 演出.

Within one setlist, count setlist rows per 场次 after parsing. 场次 whose row count differs from the mode get `setlist length mismatch: X vs expected Y`; affected rows (with notes or excluded from a 场次) are marked uncertain.

场次-based ranking uses parse results; `showsForNotes` narrows a row to 场次 meant by `Day N` / matinee / evening. Unreliable counts show “≈”; hover lists 演出 with unconfirmed 场次 counts. The page also lists unresolved rows and 演出. `/shows/:id` redirects to the tour deep-link; `/series/:id` lists registry tours for the series (one row each → `/tours/{id}`) and is linked from ranking and tour breadcrumbs.

Appearance uses Nuxt UI color mode: system default, dark when no system preference. `@nuxtjs/color-mode` sets `html.dark`; header `UColorModeButton` toggles and remembers. Dark is the art-direction baseline: near-black with teal `#39C5BB` and magenta `#E12885` radial glow; light theme required. Glow on fixed `-z-10`, not in content, for contrast.

## Chinese song titles

`data/song-titles.zh-CN.json` is keyed by VocaDB song id (decimal string keys). Do not add songs without confidence.

```json
{
  "1326": {
    "title": "世界第一公主殿下",
    "aliases": ["世界属于我", "世界第一的公主殿下"],
    "source": "vocadb-alias",
    "comment": "可选"
  }
}
```

`title` is required and is the sole displayed Chinese name on site. Optional `aliases` list other common Chinese renderings: shown on an “other names” line under the Chinese primary title and searchable (e.g. searching 「世界末日舞厅」 still finds `title` 「世末舞厅」); no duplicate aliases or aliases equal to `title`. Traditional forms go in `data/song-titles.zh-Hant.json` (same `title` / `aliases` / `source` shape) for zh-Hant UI.
`source` records provenance, priority order: `官方中译` (official channel / album Chinese title) > `vocawiki` / `萌娘百科` / `vocadb-alias` (community names) > `人工核定` (hand translation); `简繁转换` only for instrumental same-Han titles. Katakana spellings of English (`クリスタルスノウ` → Crystal Snow, etc.) use English in the Chinese slot and set `songs.name_en` (patch in `data/increments/0012-song-english-names.sql` when VocaDB lacks it); do not mix English into Chinese title or `comment`; same for official romanizations (`ロキ` → ROKI). Optional `comment` for what does not fit in `title` / `aliases`. Do not register when Chinese title equals `songs.name` (same display, inflates map); exception when aliases must be searchable (`番凩` aliases 「落叶秋风」「对霜风」). `shared/song-titles.ts` validates and loads by id; tests require every id in committed catalog.

Japanese display names are not SQL-overridden: when upstream `songs.name` is unusable (404329 default emoji `🔪、🔪、🔪`, wiki lists `ナイフ、ナイフ、ナイフ`), register `title` in `data/song-aliases.json`; `shared/song-aliases.ts` validates and prefers it over `name_ja` / `name`. One `title` per song; other JP/EN spellings in `aliases` on “other names”; `songs.name_en` (`0012`) also there; Chinese from `song-titles.zh-CN.json` in Chinese mode. Do not duplicate `name_en` or Chinese in `aliases` (deduped in resolver). Catalog `name` / `name_ja` stay upstream; `pnpm collect` rewriting `0001` does not touch this file.

Header “Chinese song titles” switch (`USwitch`) stored in `localStorage` `miku-concert-stats-song-lang` (`zh` / `original`). Default: Chinese when `navigator.language` starts with `zh`. SSR/hydration show original first, then client reads choice to avoid mismatch. With Chinese on and translation present, translation is primary, original gray below; else original only. All pages use `SongTitle`. Song page lists other names via `SongTitleAliases` (fold at 4+ as `+N`); search rows use `SongSearchResultTitle` with highlighted matching alias on second line.

## 演出 roles (vocalists)

`data/characters.json` maps canonical character names to match rules to merge voicebank variants. Keys are display names such as `初音ミク`. Values have `patterns` (regex anchored at start), optional `aliases` (full or prefix, e.g. English names), optional `color` (cheer color `#rrggbb` for chip border and 12% fill). `初音ミク Append (Unknown)`, `初音ミク V4X (Original)`, `初音ミク V4X (Dark)` resolve to `初音ミク`. Unmatched names stay unmatched; no `color` means no colored chip.

Per-song vocalists prefer `song_vocalists`: `scripts/vocadb/vocalists.ts` (`pnpm collect:vocalists`) requests VocaDB `fields=Artists`, keeps entries with `Vocalist` in `categories` or `roles`, name from entry `name` or nested `artist.name`, and stores `role=lead` or `role=harmony` (`isSupport` → 和声). Emitted to `data/increments/0006-song-vocalists.sql`. `artist_string` collapses large choruses to `feat. various` (Hand in Hand live covers list KAITO, MEIKO, 初音ミク, 巡音ルカ, 鏡音リン, 鏡音レン), so this table is the source for on-stage roles. UI groups harmony credits after the lead chips with a vertical rule and a localized `和声：` label; timeline / appearance character stats keep lead only. Without a row, fall back to text after first `feat.` in `songs.artist_string`, comma-split; producers before `feat.` are not roles.

Derived at catalog read time, no extra SQL column. Ranking, 演出, series index, and song pages show “Vocalists”. Ranking can filter by one character.

`shared/credit.ts` handles credit strings: `producerCredit` before `feat.`, `displayArtistString` full string; both strip VocaDB placeholders (`Unknown producer(s)`, etc.); all-placeholder returns `null` → “Not recorded”. Header search and `/raw` song table use these; song page “other versions” cards use producer rules below. Ranking “Producer” column prefers structured `song_producers`, else `producerCredit` for that row (including merged variant groups). Publisher, Illustrator, label/circle credits are not producers; `VoiceManipulator` (調声 / 調音) kept.

Producer evidence order: official album/page credits, then VocaDB `song_producers` from `fields=Artists`, `artist_string` only when no producer on the song. VocaDB vs other sources: do not auto-pick; display structured list; conflicts in `docs/reports/producer-conflicts.md` from `pnpm report:producers` until maintainer resolves.

Producer pages (`/producers`, `/producers/{name}`) use the same rules. Song count = distinct song ids (variants counted separately, no variant-group merge); “songs performed” and “performance count” read 场次 layer (legacy note parse; medley components); 演出 count = distinct `performances`; 场次 deduped by `show_key`; broadcast, online, VR excluded by default. 演出 with setlist at 场次 layer count, including empty `song_list_id` wiki-only setlists, matching ranking totals for the same producer filter. Free-text names without `artist_id` show name only, no fake VocaDB link; producers with zero appearances still listed. Default sort: song count desc. Header nav, ranking producer column, song “other versions”, header search link to `/producers/{name}`. Free-text fallback matches ranking, so names like `DECO*27`, `kz` on songs without structured producers can exceed `song_producers`-only SQL counts—expected.

## Variant merging

`data/song-variants.json` is a hand-checked list of same-song remix, remaster, voicebank, cover, and language variants. `shared/song-variants.ts` rejects chains and self-maps. Stats take `SongVariantIndex`: normalize to canonical id before dedupe by 演出 or 场次; pick representative upload in group; ranking rows include `variantSongIds`; UI “includes N versions” counts original (`variantSongIds.length + 1`). Song page “other versions” lists merged variants only (hidden when none; variant URL skips self). Type, producer, vocalists per variant: `song_producers` first, else producer before `feat.`, strip `Unknown producer(s)`; vocalists from variant `song_vocalists`, else `feat.`, else canonical roles. Canonical upload date and roles stay in header. Duplicates outside the list are not auto-merged; `/raw` “suspected duplicate, not merged” lists candidates.

## Setlist slots and cross-region merging

Replacement tracks in the same slot appear as adjacent VocaDB rows with different numbers. `shared/setlist-slots.ts` decides if two rows share a slot: when 演出 sets differ, dates and 场次 must align; multi-day single records use note day/matinee/evening; merge only when both sides have notes. Only consecutive rows mutually exclusive with every row in the slot merge.

**场次 layer (from 2026-11-05):** Source setlist is not directly “this 演出’s setlist”. `pnpm derive:setlists` expands each row via `showsForNotes` into `performance_show_setlist_items`; multi-day 演出 get full programs per day; matinee/evening split within a day. Source layer (`song_lists` / `setlist_items` / `setlist_item_songs`) stays VocaDB-shaped; `/raw` cross-演出 compare and `/report` read it.

**演出-level merge (from 2026-11-06):** `/shows` folds mergeable 场次 into one table. `mergeShowSetlists` orders by representative 场次, inserts 场次-only songs, then merges rows that share the same slot index in every 场次 they appear. Matinee/evening rotation and day swaps share slot numbers; `ShowSetlistTable` uses `UTable` `meta.rowspan` (absorbed cells `hidden` via `meta.class`); one row per song so replacements are not extra tracks. Four columns, no dedicated 场次 column; which 场次 a substitute applies to goes in “Notes” (`matinee only` / `8/11 only` / etc.; omit when all 场次). Instrumental tags after ` · `. Of 70 mergeable 演出, 64 have slot count equal to single-场次 length; six differ due to inserts or length mismatch. Merge requires disjoint 场次 sets; misaligned indices stay separate rows.

External confirmation order: VocaDB notes → official page → wikis → recordings; adopt when found; store URL, access date, confidence, one-line note in `performance_setlist_sources` and show the sources in the `/shows` footer. Per-场次 notes live in 演出-level `note`, no 场次-level source table.

Different 演出 setlists in one edition year (e.g. 2019 マジカルミライ Tokyo vs Osaka) appear side by side only in `/raw` via `data/setlist-merges.json`; not one merged edition setlist. Rotation length mismatch splits display. `shared/edition-setlists.ts` uses largest 演出 setlist as skeleton, LCS-align others, fold duplicate songs and merge 演出 sets. `rowspan` for slots; trailing “演出” column when row is not universal.

## Setlist difference reports

`shared/setlist-diff.ts` compares edition-year setlist pairs (and adjacent years): row counts, main/encore counts, shared/unique songs, LCS coverage, merge flag. Grades: `identical`, `order-only`, `count-differs`, `segment-differs`, `probably-different-program`. `pnpm report:setlist` writes `docs/reports/setlist-differences.{md,csv}`; `--check` for CI; `/report` renders same logic in browser with Markdown copy. Adjacent years are reference only.

## UI

Nuxt 4 + Nuxt UI 4 + Tailwind 4. App code under `app/`; `shared/` at repo root; pages import `~~/shared/*`. Sticky frosted header; public nav: Songs / Producers / Timeline / Series / Cities; `/raw` dev-only catalog browser (ignored in prod build, not in nav). Ranking uses `UTable` and TanStack sort; filters in URL query for refresh and share.

Language control top-right: current locale on the button (简体中文 / 繁體中文 / 日本語 / 한국어 / English). Menu lists current first, then `LOCALES` order. Locale in cookie; per-locale “show original title” at menu bottom; disabled in Japanese.

## Korean UI locale and sourced names

The site includes Korean (`ko`, self-name 한국어) as a fifth interface language; `LOCALES` order is `zh`, `zh-Hant`, `ja`, `ko`, `en`. The header language picker lists 한국어 with the same control as the other languages (current language name visible on the button; menu lists the active language first, then `LOCALES` order). The choice is stored in cookie `miku-concert-stats-locale` under `@nuxtjs/i18n` `detectBrowserLanguage`; routing stays `no_prefix` (no `/ko` prefix or locale query). A first visit with no cookie starts in Korean when the browser `Accept-Language` prefers Korean (`ko`, `ko-KR`, other `ko-` tags); an existing cookie wins; unsupported languages start in Chinese (`zh`). `<html lang>` is `ko`, and Nuxt UI built-in strings use its Korean locale. The “show original title” switch stays enabled in Korean and disabled only in Japanese.

Do not invent Korean song titles, series names, place names, venue names, or character names. When Korean has no sourced display name, keep the original catalog spelling (typically Japanese), not English or Chinese. Accepted sourced rows record a source class, source URL, and — for VocaDB rows — API URL and name field in [docs/research/korean-names/PROVENANCE.md](research/korean-names/PROVENANCE.md). Variant product strings are not truncated into character display names; series, places, venues, and cities stay on the original-name fallback in Korean.

List pages share the song-ranking table pattern: `TableSection` (title, `UTable`, sticky header, `ranking-scroll`, skeleton, empty), `SortableHeader` for sort dropdowns. Vocalists always `CharacterChips` (cheer border/fill, `+N` after 3); non-character tags like producers use `UBadge`; filters use `FilterField` (`UFormField`). Exception: `/raw` “data tables” with dynamic columns and hand-built table, same shell/empty state. See `docs/architecture.md` shared UI components.

Timeline stacked 场次/series chart: year-only drill-down—clicking bar or gap above/between bars toggles year detail below; bars do not navigate to series or keep selection styling. City-migration and character song-year charts behave the same for bars/points vs year band. Series via top filter or `/series`; gantt still spans series.

Those three charts: hover and expanded year details list only series/segments/characters (and line points) with non-zero values that year; zeros omitted from detail lists; year picker, tooltips, and chart totals (stack height, axis, header aggregates) unchanged. Covered by focused tests (`TimelineBarChart` `hoverValues`, year footnotes `showsYearPerformances` / `characterYearRows` / `cityYearRow`).

## Mobile chart fullscreen

On a narrow viewport, the timeline charts (stacked shows/series, character songs, new/returning songs, touring cities, and the series-activity gantt) can require horizontal scrolling, because the drawing uses a 720px minimum width.

A dedicated, touch-safe ghost (borderless) button on the chart card — not a tap on a bar, line point, or gantt strip — opens that chart in a viewport-filling dialog. The dialog shows only the chart plotting area. The in-card title, explanatory note, filter or action controls, and year-details footer stay on the page card and are not repeated in fullscreen. Download and close controls sit as a borderless overlay in the plot stage's top-right corner (always visible on narrow viewports and in fullscreen; hover/focus on desktop), outside the export capture root. The legend/hint row keeps right clearance equal to the chrome width so labels wrap instead of sitting under the buttons, and the stage keeps left padding so the series legend does not meet the viewport edge. The plot is fitted to the remaining space so it does not need horizontal scrolling. Vertical scrolling may remain for a tall gantt.

On a compact portrait viewport, opening fullscreen first requests browser fullscreen on the dialog (required by many engines before orientation can lock), then calls the Screen Orientation API to lock landscape. The plot fills whatever viewport the browser reports after that; there is no CSS rotate fallback. Desktop-wide or already-landscape viewports skip both requests and simply fill the remaining space. Locks and browser fullscreen are released when the dialog closes. Browsers that reject the APIs (including typical iOS Safari tabs) keep the current orientation and still show a fitted portrait fullscreen plot with the same top-right chrome.

Bar, point, and gantt-strip click behavior stays as above (no series navigation or selected-bar recoloring). Escape, the close control, and returning the card to the page exit fullscreen. The page behind does not scroll while the dialog is open.

## Chart JPEG export

Each timeline chart card has a control that downloads that chart as a real JPEG (`image/jpeg`) from the chart's drawing bounds. The file uses a solid background taken from the card surface (falling back to the active light/dark canvas) so transparent SVG areas do not become black, and title/legend ink uses the theme's highlighted text rather than muted gray. Series colors that are stored as CSS variables are resolved through computed style before painting so swatches and bars keep their on-screen hues. The download includes the plot and, when present, the in-card title and legend. The JPEG uses the chart's full natural drawing bounds (the SVG width, viewBox, and any overflowed scroll width), not only the slice visible in a narrow card, so later years and series that sit in horizontal overflow still appear. User-selected filters are preserved in the drawing and appended to the `.jpg` filename when any filter chips are active. Bar, point, gantt-strip, year-band, hover, and fullscreen behavior stays as specified above.

Placement keeps the controls outside the export capture root so they do not appear in the JPEG:

- On a desktop-width card, download and fullscreen sit as a ghost overlay at the top-right of the chart area and are shown when the card is hovered or a control is focused.
- On a narrow viewport, the same overlay stays visible at all times.
- In the fullscreen dialog, download and close sit as the same always-visible top-right overlay on the padded plot stage.

Clicks, pointer-downs, and keyboard activation on the export control stop propagation so they cannot select a year, navigate, or toggle fullscreen. Accessible labels are provided in every current UI locale.

## Blank concert date labels

When a performance has a catalog `start_date`, the UI always prints that date (and the `end_date` range when it differs). Known dates are never replaced by a status word.

When the date is missing, the date field shows only one of two labels, in every current UI locale:

- **Cancelled** (`已取消` / `已取消` / `中止` / `취소` / `Cancelled`) — only when `performance_status` has a hand-checked `cancelled` row with a source. The current catalog has 13 such performances: twelve MIKU EXPO 2020 North American stops (ids 2853–2861, 2878–2880) and 初音ミク×鼓童スペシャルライブ２０２０～結～ (2886), each sourced from the official cancellation announcement.
- **Undetermined** (`尚未确定` / `尚未確定` / `未定` / `미정` / `Date undetermined`) — any other missing date. This is not a cancellation. The current catalog has no such row: every undated 演出 is one of the thirteen sourced cancellations above.

The date field never uses `尚未演出`, `这场演出尚未举行`, or any “not yet performed” wording. A dated future show that is marked `upcoming` still shows its real date; the existing show-page status alert may still explain that the performance has not taken place yet.

These labels appear in every user-facing date field: the show header, series lists, search hits, song and producer appearance tables, setlist show labels, and timeline year-detail lists when a date is absent. Sorting, year charts, and 场次 counts continue to treat a missing `start_date` as undated.

## Header social links

After language and theme in the header bar: GitHub, X, Bilibili left to right. Bilibili must sit immediately right of X, link `https://b23.tv/IITMbFk`, accessible name “k9009's Bilibili profile” (localized). Tabler brand icon `i-tabler:brand-bilibili`, same size/color/`target="_blank"`/`rel="noopener noreferrer"` as other external links. Narrow menu row: Bilibili right of X.

## Header search

Search lives in the header, not its own page. Wide: persistent input, overlay with catalog hits and “view all”; narrow: icon opens full-screen overlay. Local catalog only, no in-page VocaDB. Overlay order: series (`localSeriesMatches` → `/series/{id}`), tours (`localTourMatches` → `/tours/{id}`), places (`localPlaceMatches` → `/series?place={venue}`), producers (`localProducerMatches` → `/producers/{name}`), songs → `/songs/{id}`; Chinese titles match too. Tours come from `data/tours.json` (`buildTourOverview`), so a tour row prints its date span and stop count instead of one 演出 per stop, plus the packaged poster preview from `data/tour-posters.json` (`posterForTour`) in place of the type icon; the poster is shown whole (`object-contain`, never cropped) inside a fixed 56×40 slot so every title starts at the same x, and a tour with no registered poster keeps the icon. Ranking producer column: structured `song_producers`, else text before `feat.`; names link to detail; truncated with hover for full credit. Vocalists column: cheer chips, 3 visible, rest in `+N` popover. “演出 count” column is distinct 演出 appearances (mode-independent); series count not shown. `/raw` song table: `producerCredit` and parsed vocalists, not raw `artist_string`.

## Homepage

The site root `/` is a dedicated landing page separate from the song ranking at `/rank`; the header logo stays on `/`, Songs nav and “view ranking” links point at `/rank`, and withdrawn-page redirects (`/catalog`, `/compare`, `/windows`, `/correlation`) go to `/`. The reading order is poster banner → four compact site-wide stat tiles → Upcoming → feature-module links (`/rank`, `/producers`, `/timeline`, `/series`, `/cities`), with copy in every UI locale. An `sr-only` page `h1` keeps an accessible heading; banner, statistics tiles, and section intros stay free of visible headings/descriptions, and related links / recently-updated data are not rendered.

The four keyboard-focusable stat tiles show songs, 场次, 演出, series in that order (values from `buildSiteWideStats`, which reuses `reviewRotations`, `showCountsByPerformance`, and `setlistPerformanceIds`). Their destinations are existing routes: songs → `/rank`; 场次 → `/series`; 演出 → `/series#tours`; series → `/series#series`. The `/series` page has localized visible level-2 headings with stable ids (`series`, `tours`) and sticky-header clearance (`scroll-mt-24`); its Tours table is one row per registry tour with ordered unique stop cities and tour-name links to `/tours/{id}`. Stats do not invent figures; a missing setlist never drops a wiki/curated stop because `buildRecentConcerts` uses `setlistPerformanceIds`.

### Homepage setlist banner

The banner combines started stops with a setlist whose end date (or start date) is within the past 12 months and upcoming stops through the same UTC calendar date next month inclusive (shorter months use their last day; no setlist required), excluding cancellations and postponements. Both use the page-load clock and local showtime rules. Sort by start date descending then performance id descending; keep the first stop per tour and show up to five tours. Catalog edits and historical backfills do not change the sorting dates.

Each slide links to `/tours/{tourId}` through the concert title plus a visible “View concert details” affordance (`home.viewConcert`); the link hit area covers the poster, while arrows and dots sit outside it. A horizontal swipe/drag does not follow the link; a small non-drag movement still activates it. Facts show localized concert name, calendar date or range, venue, recorded `showtime_local` only (never copied from external pages), setlist song count, and — when every listed song has `length_seconds` — an estimated listed-song duration whose visible text is only the formatted time, with the estimate qualification in `title` and accessible label. Unknown values are omitted; event duration is omitted (no sourced field). Each visible chip carries a decorative `aria-hidden` Lucide icon (`calendar`, `clock`, `map-pin`, `music`, `timer`). Banner artwork credits/source URLs stay in `data/tour-posters.json` and the intake READMEs, not on the slide.

The banner uses a dedicated full-bleed `home` layout under the header; other pages keep the contained layout. It must not cause horizontal overflow on desktop or mobile. `HomeSetlistCarousel.vue` exposes `--home-banner-poster-max-width` (default `1100px`), `--home-banner-stage-bg`, `--home-banner-side-fade-width`, readability-mask stops, ink/chip vars, and per-poster `carouselYPercent` (`object-position: 50% Y%`, default top; tune at `/dev/carousel-poster-y`). A tour with no mapped poster uses a calm gradient placeholder; the carousel never hot-loads a filename.

Slides move horizontally about 500 ms in the travel direction with both outgoing and incoming slides painted; dots move in index order and never wrap across ends; reduced motion (`prefers-reduced-motion: reduce` only) jumps instantly and disables autoplay. Slides stay in a stable-height viewport. With two+ slides and no reduced motion, autoplay advances every 5 seconds while idle; it starts after client mount, is not paused by hover/stationary pointer/lingering focus, resets its idle clock on real pointer movement/click/key/touch, pauses during an active drag/touch/held key and while the page is hidden, and cleans up timers/listeners on unmount. Hover/fine-pointer arrows appear only on banner hover or `:has(:focus-visible)` (not blanket `:focus-within`, and without blurring), do not intercept the slide link outside the buttons, and stay hidden on touch/coarse pointers; swipe, dots, and keyboard still change slides.

### Poster intake and banner sources

Poster backgrounds resolve 演出 → `data/tours.json` → tour poster in `data/tour-posters.json` (never by guessing from performance id). Each mapping records source URL, access date, optional artist credit, and rights note; several 演出 on one tour may share one visual. Source preference lives in [`poster-intake/README.md`](../poster-intake/README.md): official vertical → official horizontal → tour-site OG → cleaned official screenshot → homemade composite; keep originals under `public/posters/originals/` and package WebP previews ≤ 1800 px via `vp run posters:package` (max width 1800). A tour may list multiple posters; UI shows the first and fullscreen uses `originalSrc`. `poster-intake/` is project-local (not `/tmp`), image files gitignored, English READMEs tracked; its subdirectories cover existing series/groups without inventing tours (kodo, MIKU EXPO, MIKU WITH YOU, Symphony, Magical Mirai, SNOW MIKU LIVE!, WOWOW 2014), and dropped files are wired through `data/tour-posters.json` rather than hot-loaded.

### Upcoming and homepage links

Upcoming lists dated 演出 that have not started, soonest `start_date` first, with localized name, calendar date, venue, optional sourced status, and `showPath` deep link. Undated/cancelled/postponed 演出 are omitted. Started means: with `showtime_local` + `timezone`, at/after that local instant; timezone without clock time, on/before that timezone's calendar date; no timezone, compare day-precision against current UTC date (a date-only show on that UTC date counts as started). A hand-checked `upcoming` status is only a badge and never overrides date comparison. `buildRecentConcerts` keeps only shows with a setlist (`setlistPerformanceIds` rule).

Related concert links are classified but not rendered on the homepage in any locale (no cards/placeholder); helpers stay for a future tour-grouped presentation. Official websites require a matching description or exact/subdomain host on `mikuexpo.com`, `snowmiku.com`, or `magicalmirai.com` (case-insensitive, trailing dot stripped; lookalike hosts never count; host never inferred from path); unconfirmed `Website…` descriptions are not downgraded. Bilibili concert recordings count only 演出-level `/video/` links in `performance_links` / `performance_setlist_sources` (not song PVs, profiles, or `b23.tv` short links); the homepage lists neither recordings nor an empty state.

## Official schedule corrections and WOWOW 2014 metadata

External comparison sites may be used only as a private research aid to notice missing or inverted facts. They are not recorded in this repository as sources, citations, or provenance links. Every kept change must stand on an official page or on a primary/independent source already used by the catalog (typically 初音ミク Wiki for programmes). Official schedule pages are not song-order proof.

`data/performance-setlists.json` remains the curated source of truth; the setlist layer is derived from it while the catalog is built, so no derived SQL is committed. Existing song IDs and wiki setlist objects are preserved. Barcelona 2020 (performance 2790) stays without a curated setlist because four recording identities are still unresolved.

Two counting rules must be reported separately: **derived show rows** are `performance_show_setlists` length, while **index / site-wide 场次** comes from `showCountsByPerformance` (derived schedules win; performances with no derived rows fall back to the note/date-range schedule). A gap between them is a counting-semantics difference, not two databases.

Schedule sources (official / organizer pages) and programme sources (existing 初音ミク Wiki tables, which have no per-show `when` values and are therefore event-level shared programmes) are kept distinct:

- 1924 MIKU EXPO 2016 Mexico City, El Plaza Condesa. Schedule: https://mikuexpo.com/na2016/ (`.cont-mexico`: June 4 day 2:30pm and night 8:30pm FINISHED; June 5 day 2:30pm FINISHED; June 5 night 8:30pm CANCEL). Programme: https://w.atwiki.jp/hmiku/pages/67134.html (27 songs). Keys: `1924:2016-06-04:day`, `1924:2016-06-04:night`, `1924:2016-06-05:day`. `1924:2016-06-05:night` must not exist.
- 2947 Hatsune Miku × Kodo 2017, NHK Hall. Schedule: https://www.kodo.or.jp/blog/news/20170110_11807.html (March 4 19:00; March 5 13:00 and added 19:00). Programme: https://w.atwiki.jp/hmiku/pages/67219.html (existing 22-song event-level table). The official announcement establishes the added March 5 evening show only; it is not a programme source. No independent half-specific setlist for that added night is recorded in the catalog. The 22-song wiki table, already used for the other two shows of this concert and with empty `when` fields, is applied at event level. That is a documented remaining gap, not a claim of per-show verification. Keys gain `2947:2017-03-05:night`.
- 2517 Magical Mirai 2014 Osaka (2014-08-30). Schedule: https://magicalmirai.com/2014/ticket_osaka.html (INTEX Osaka Hall 5, START 12:30 / 17:00; Hall 4 exhibition is not a concert). Programme: https://w.atwiki.jp/hmiku/pages/67113.html (25 songs).
- 2518 Magical Mirai 2014 Tokyo (2014-09-20). Schedule: https://magicalmirai.com/2014/ticket_tokyo.html (Tokyo Metropolitan Gymnasium main arena, START 13:00 / 18:00). Programme: https://w.atwiki.jp/hmiku/pages/67113.html (25 songs).
- 4056 MikuPa Tokyo (2012-03-08). Schedule: https://info.miku.sega.jp/489 (START 14:00 / 19:00), distinct from the March 9 Thanksgiving finale already catalogued as 3000000011. Programme: https://w.atwiki.jp/hmiku/pages/67152.html (33 songs).
- 2524 MikuPa Hong Kong (2012-10-02). Schedule: https://blog.piapro.net/2012/10/post-576.html (KITEC Star Hall, 15:00 and 20:00). Programme: https://w.atwiki.jp/hmiku/pages/67153.html (25 songs).
- 2525 MikuPa Taiwan (2012-10-06). Schedule: https://sonymusic.com.tw/news/%e5%ae%87%e5%ae%99%e6%9c%80%e5%bc%b7%e8%99%9b%e6%93%ac%e5%81%b6%e5%83%8f%e5%88%9d%e9%9f%b3%e6%9c%aa%e4%be%8610%e6%9c%886%e6%97%a5%e4%be%86%e5%8f%b0%e9%96%8b%e5%94%b1/ (Taipei Show / 台北展演二館, 14:00 and 19:00). Programme: https://w.atwiki.jp/hmiku/pages/67153.html (25 songs).

WOWOW 2014 follows the existing exact-name standalone series policy in `0005-manual-catalog.sql`. It is a one-night Crypton × WOWOW subscriber special marking WOWOW's exclusive broadcast of HATSUNE MIKU EXPO 2014 in New York. It is not a MIKU EXPO tour stop, not the 2014-11-22 television programmes (創作世界 / スペシャル / EXPO New York Live), and not a generic “Other Official Events” bucket. Local IDs 900000007 and 3000000012 are used. Facts stored: name 初音ミク×TOUCH！WOWOW2014 スペシャルライブ, 2014-11-01, チームスマイル／豊洲PIT, Tokyo, JP, scheduled start 18:00 Asia/Tokyo, `time_precision` remains `day`. The derived show key is `3000000012:2014-11-01`. City matching uses the Toyosu venue spelling (`豊洲` / `toyosu` in `CITY_ALIASES`) because the performance name does not contain Tokyo. Tour registry `wowow-2014` carries the same non-EXPO classification in `note`.

Identity / schedule sources (not song-order proof): https://prtimes.jp/main/html/rd/p/000002279.000001355.html (organizer announcement), https://prtimes.jp/main/html/rd/p/000002339.000001355.html (main visual), https://blog.piapro.net/2014/08/z1408293-1.html (Piapro collaboration), and the Toyosu PIT November 2014 schedule archive. The organizer announcement is schedule and concert-identity evidence only and is not cited as a programme source.

Programme sources, rechecked 2026-11-22:

- Official retrospective https://blog.piapro.net/2014/11/z1411081-1.html confirms the concert was held, names “Sharing the world” as the opening number and the first Japan-live performance of that all-English song, then mentions メルト and Yellow among the following popular numbers, and later 秘密警察. It does not publish a complete eight-song order by itself.
- Two independent same-day attendee reports publish the same complete eight-song order: https://mikudoc.blogspot.com/2014/11/wowow_1.html and https://nat.hatenadiary.com/entry/20141101/p1. The reports also agree that this was a short approximately 30–35 minute, eight-song live.

The imported order, with recording identities resolved from those title lists plus VocaDB original-version relationships and this catalog's existing Expo 2014 usage, is:

1. Sharing The World — 66126 (VocaDB Original, BIGHEAD, 257 seconds). 66752 is a VocaDB Cover of 66126 (`originalVersionId` 66126; MJQ-P is credited as voicemanipulator; 247 seconds) and is already folded as a cover in `data/song-variants.json`. The official retrospective frames this Japan premiere as the Expo English song; the preceding MIKU EXPO 2014 Los Angeles and New York shows already record 66126 as the Expo 2014 theme.
2. メルト — 1322
3. Yellow — 2905
4. Parades — 1141
5. Glass Wall — 50132
6. 秘密警察 — 373
7. ワールドイズマイン — 1326
8. Tell Your World — 8395 (the official full-length kz song, 257 seconds). 399060 is the 61-second Google Chrome commercial that VocaDB treats as the Original of 8395 (`songType` Remix, `originalVersionId` 399060). A 61-second commercial is not a plausible full programme closer in this 30–35 minute eight-song concert, and the attendee lists give no short-version or Google-credit qualifier.

The curated setlist schema requires a numeric song `id` on every row; title-only or deliberately unsigned recording identities are not stored and no placeholder songs are added. Barcelona 2020 remains held.

Show-page header source buttons must keep those roles visible without repeating a URL. The event button is `performances.source_url` (for this concert, the official Piapro retrospective). Setlist citations come from `performance_setlist_sources`. A derived `source_kind` of `wiki` only means the rows are a curated external programme, not that the first source is a Hatsune Miku Wiki page. The header must not fall back to `sources[0]` as a single "wiki" button: on this concert that would draw a second button for the same Piapro URL and hide the already-stored complete-order sources, including https://nat.hatenadiary.com/entry/20141101/p1. Each distinct URL is shown once. If a setlist-source URL is already the event source, it stays the event-source button (official partial corroboration) and is not repeated. Remaining programme URLs, including the NAT and mikudoc attendee reports, are shown as setlist-source buttons. Do not insert a second NAT row when the URL is already stored.

The curation generator's `add()` calls keep the official schedule and wiki programme sources so a later run does not restore the inverted Mexico schedule or drop the added Kodo evening show.
