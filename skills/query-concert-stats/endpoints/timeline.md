---
name: query-concert-stats-timeline
description: "Year-by-year 场次 / 演出, series stacking, character appearances, new vs returning songs, series spans, city coverage"
---

# Timeline

Base URL: `https://mcs.rjiazhen.top`

The annual series drawn by <https://mcs.rjiazhen.top/timeline>. The endpoint runs the page's own aggregation, so one request with the page's filters returns the page's numbers.

Numbers change with every data update. Quote the live response.

## Request

### `GET /api/v1/timeline?mode=show&yearFrom=2015&yearTo=2025`

```http
GET https://mcs.rjiazhen.top/api/v1/timeline?yearFrom=2015&yearTo=2025
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `series` | string or array of string | omitted | Comma-separated series ids. | `81,82` |
| `yearFrom` | string | omitted | Four-digit first calendar year; it clips the axis and drops 演出 outside it. `^\d{4}$` | `2015` |
| `yearTo` | string | omitted | Four-digit last calendar year. `^\d{4}$` | `2025` |
| `city` | string or array of string | omitted | Comma-separated Chinese city names, as in `cities.json`. | `东京` |
| `character` | string or array of string | omitted | Comma-separated base character names. | `初音ミク` |
| `producer` | string or array of string | omitted | Comma-separated producer names. | `kz` |
| `includeBroadcast` | string or array of string | 1 | `0` or `false` counts live 演出 only. | `0` |
| `mergeVariants` | string or array of string | 0 | `1` folds remixes, remasters, and covers into one song. | `1` |
| `includeSongIds` | string or array of string | 0 | `1` adds the song ids behind every year plus a `songs` name list. | `1` |
| `includePerformances` | string or array of string | 1 | `0` drops the per-演出 list. | `0` |
| `newSongBaseline` | catalog / filtered | catalog | `catalog` or `filtered`. | `filtered` |
| `characterSongWeight` | per-song / split | per-song | `per-song` (each song adds 1 to every credited role) or `split` (a chorus song gives each role 1 / number of roles). | `split` |
| `include` | string or array of string | omitted | Names the cuts to return: `byYear`, `seriesByYear`, `songByYear`, `characterSongByYear`, `characterShareByYear`, `characterTotals`, `seriesSpans`, `cityByYear`, `citySpans`, `performances`. Omitted returns every cut; naming a subset leaves the other cuts out of the response. | `byYear,cityByYear` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `generatedAt` | string | required |  |
| `catalogVersion` | string | required |  |
| `options` | object | required | The filters that were applied, echoed back. |
| `years` | array of number | required | The continuous axis: gap years keep zero values, empty years at either end are omitted. |
| `catalogYears` | object or null | required | The catalogue-wide span before the year filter. |
| `totals` | object | required | The 場次 and 演出 totals of the filtered dataset. |
| `excluded` | object | required | 演出 dropped for having no usable date, for falling outside the year bounds, and how many 演出 / 場次 have no recognised city. |
| `url` | string | required |  |
| `byYear` | array of object | optional | One row per year with `shows` (場次) and `performances` (演出). |
| `seriesByYear` | array of object | optional | One row per series and year, with the series name in three languages. |
| `characterSongByYear` | array of object | optional | Distinct-song count per character bucket and year. |
| `characterShareByYear` | array of object | optional | Each character bucket's share of that year's character songs. |
| `characterTotals` | array of object | optional | The character buckets ranked over the whole filtered dataset. |
| `songByYear` | array of object | optional | One row per year with `newSongs`, `returning`, `distinctSongs`, and `newRatio`. |
| `seriesSpans` | array of object | optional | Each series' first and last year. |
| `cityByYear` | array of object | optional | Japan / abroad / unknown country per year, with `newCities` and `overseasRatio`. |
| `citySpans` | array of object | optional | Per-city first and last year. |
| `performances` | array of object | optional | Every included 演出, oldest first, with its year, series, dates, 場次 count, and page `url`. |
| `songs` | array of object | optional |  |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `options` — `includeBroadcast` (boolean), `series` (array of number or null), `city` (array of string), `character` (array of string), `producer` (array of string), `yearFrom` (number or null), `yearTo` (number or null), `mergeVariants` (boolean), `characterSongWeight` (per-song / split), `newSongBaseline` (catalog / filtered)
2. `catalogYears` — `from` (number or null), `to` (number or null)
3. `totals` — `shows` (number), `performances` (number)
4. `excluded` — `undated` (number), `byYear` (number), `unknownCityPerformances` (number), `unknownCityShows` (number)
5. `byYear[]` — `year` (number), `shows` (number), `performances` (number)
6. `seriesByYear[]` — `year` (number), `seriesId` (number), `shows` (number), `performances` (number), `series` (string), `seriesNameEn` (string), `seriesNameZh` (string)
7. `characterSongByYear[]` — `year` (number), `name` (string), `count` (number)
8. `characterShareByYear[]` — `year` (number), `name` (string), `share` (number)
9. `characterTotals[]` — `name` (string), `count` (number)
10. `songByYear[]` — `year` (number), `newSongs` (number), `returning` (number), `distinctSongs` (number), `newRatio` (number or null), `newSongIds?` (array of number), `returningSongIds?` (array of number)
11. `seriesSpans[]` — `seriesId` (number), `firstYear` (number or null), `lastYear` (number or null), `performances` (number), `shows` (number), `series` (string), `seriesNameEn` (string), `seriesNameZh` (string)
12. `cityByYear[]` — `year` (number), `cities` (number), `newCities` (number), `domestic` (number), `overseas` (number), `online` (number), `unknownCountry` (number), `overseasRatio` (number or null)
13. `citySpans[]` — `city` (string), `firstYear` (number or null), `lastYear` (number or null), `performances` (number), `shows` (number)
14. `performances[]` — `id` (number), `year` (number), `seriesId` (number), `startDate` (string or null), `shows` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `series` (string), `seriesNameEn` (string), `seriesNameZh` (string), `url` (string)
15. `songs[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | An unknown series id or character name, a year bound that is not four digits, a reversed year range, or an invalid `characterSongWeight` / `newSongBaseline`. | Resolve series ids and character names with `series.json` / `filters.json` first. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "generatedAt": "2027-01-01T01:16:09.999Z",
  "catalogVersion": "d7e8accd81ca6330",
  "options": {
    "includeBroadcast": true,
    "series": null,
    "city": [],
    "character": [],
    "producer": [],
    "yearFrom": null,
    "yearTo": null,
    "mergeVariants": false,
    "characterSongWeight": "per-song",
    "newSongBaseline": "catalog"
  },
  "years": [
    2009
  ],
  "catalogYears": {
    "from": 2009,
    "to": 2027
  },
  "totals": {
    "shows": 488,
    "performances": 227
  },
  "excluded": {
    "undated": 13,
    "byYear": 0,
    "unknownCityPerformances": 0,
    "unknownCityShows": 0
  },
  "url": "https://mcs.rjiazhen.top/timeline",
  "byYear": [
    {
      "year": 2009,
      "shows": 1,
      "performances": 1
    }
  ]
}
```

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

1. `GET /api/v1/timeline`, adding `series=<id>` for one series or `yearFrom` / `yearTo` to narrow the axis.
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
