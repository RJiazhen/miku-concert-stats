Base URL: `{{origin}}`

The annual series drawn by <https://mcs.rjiazhen.top/timeline>. The endpoint runs the page's own aggregation, so one request with the page's filters returns the page's numbers.

Numbers change with every data update. Quote the live response.

{{content}}

- The annual series drawn by <https://mcs.rjiazhen.top/timeline>: 場次 and 演出 totals per year, per-series stacking, character song counts and shares, new vs returning songs, series activity spans, and city coverage. The endpoint runs the page's own aggregation, so one request with the page's filters returns the page's numbers.
- **Its broadcast default differs from the ranking's.** The timeline page counts livestream, online, and VR 演出 by default so its totals agree with `/series`; unlike `rank`, omitting `includeBroadcast` here means they are **included**. Pass `includeBroadcast=0` for the song ranking's default. State which one you used.
- `years`, `catalogYears`, `options`, `totals`, and `excluded` always travel with the response, so a narrowed request still says which years it covers and what it left out.
- `includeSongIds=1` adds the song ids to `songByYear` and a `songs` name list; it only has an effect when the `songByYear` cut is included.
- `years` is the continuous axis: it starts and ends at the first and last year with an included 演出, so empty years at either end are omitted, while gap years in between keep zero values; `catalogYears` is the catalogue-wide span before the year filter.
- `byYear[].shows` counts 場次 and `byYear[].performances` counts 演出 rows.
- `seriesByYear` stacks one series per row; its `series` field is the catalog name, not an id, and `seriesId` sits beside it. Name the row in the user's language from `filters.json` → `series[]` (`nameZh` / `nameEn`) or `series.json`. `seriesSpans` gives each series' first and last year.
- Character and city names here are the catalogue's canonical / Chinese spellings (`characterTotals`, `characterSongByYear`, `cityByYear`, `citySpans`). Translate them for display through `filters.json` → `characters[]` and `cities.json` → `cityEn`; the `character=` / `city=` parameters still take the canonical / Chinese values.
- `characterSongByYear` is the distinct-song count per character bucket, the chart's stacked bars; `characterShareByYear` gives each bucket's share of that year's character songs, the optional right-axis lines. Both use `characterSongWeight`, so a duet counts 0.5 per role under `split`. Only characters registered on the site appear; unmatched credits are dropped, not bucketed.
- `songByYear` gives `newSongs`, `returning`, `distinctSongs`, and `newRatio`. "New" means first appearance in this catalogue, never a release date. Ask for `includeSongIds=1` only when you need to name the songs.
- `cityByYear` splits 演出 into Japan (`domestic`), abroad (`overseas`), and `unknownCountry`, with `newCities` and `overseasRatio`; `citySpans` is per city.
- `characterTotals` ranks the character buckets over the whole filtered dataset; it is what the chart legend orders by.
- `excluded` reports 演出 dropped for having no usable date (`undated`), for falling outside the year bounds (`byYear`), and how many 演出 / 場次 have no recognised city. Mention them instead of presenting the totals as complete.
- `performances` lists every included 演出 (oldest first) with `year`, `series`, `startDate`, `shows`, and its page `url` — use it to name the 演出 behind a year's total. Each row carries `name` / `nameJa` / `nameEn` / `nameZh` plus `seriesNameEn` / `seriesNameZh`, so it can be quoted in the user's language without another request; `seriesByYear` and `seriesSpans` carry the same two series fields.
- The optional `songs` list (`includeSongIds=1`) carries `name` / `nameJa` / `nameEn` / `nameZh` per song.
- Every parameter is optional. An unknown `series` id or `character` name returns `400`, so resolve them with `series.json` / `filters.json` first.

## How to answer with it

**"How did the number of shows change year by year?"**

1. `GET {{path:timeline}}`, adding `series=<id>` for one series or `yearFrom` / `yearTo` to narrow the axis.
2. Read `byYear`: `shows` is 場次 and `performances` is 演出. Use `seriesByYear` to say which series drove a year.
3. To name the 演出 behind one year, filter `performances` on that `year`; do not add up setlist lines to build a total.
4. Say whether 配信 / 线上 / VR 演出 were counted; the endpoint includes them unless you pass `includeBroadcast=0`.

**"Were recent years mostly new songs or repeat performances?"**

- Read `songByYear` (`newSongs`, `returning`, `distinctSongs`, `newRatio`).
- `newSongs` is a catalogue first appearance, not a release date; `newRatio` is `newSongs / (newSongs + returning)` and is `null` when a year has nothing to classify.
- Add `includeSongIds=1` (and read the returned `songs` list) only when the answer must name the songs; otherwise keep the response small.
- `newSongBaseline=filtered` changes the baseline to the current filter set, so say which baseline you used when the numbers differ from the catalogue-wide view.

**"Which characters and cities appear more or less often over time?"**

- Read `characterSongByYear` (distinct songs per role), `characterShareByYear` (each role's share of that year), and `cityByYear` (Japan / abroad / unknown country, `newCities`, `overseasRatio`).
- Say which `characterSongWeight` you used: `per-song` lets a duet count for every role, `split` divides it.
- Only characters registered on the site are counted; producers, real singers, and choruses never become a character bucket.
- Cities the place list does not recognise are only counted in `excluded`, so do not name a city for them.

## Common mistakes

- Adding up per-演出 numbers from other endpoints instead of reading `byYear`; the totals then disagree with the site.
- Forgetting that broadcast 演出 are included by default here.
- Treating `newSongs` as newly released songs, or `newRatio` as a percentage to be multiplied again.
- Presenting totals while ignoring non-zero `excluded` counts.
