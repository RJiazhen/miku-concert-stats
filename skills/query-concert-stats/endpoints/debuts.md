---
name: query-concert-stats-debuts
description: List songs whose first recorded performance was a given year, or a given series year, with GET /api/v1/debuts?year=&series=. Use for "which songs debuted in 2024", "new songs of 魔法未来 2023", or "when did this song first appear in the catalogue".
---

# Debuts

Base URL: `https://mcs.rjiazhen.top`

Songs whose first recorded appearance was that year. "Debut" here means the first performance recorded in this catalogue, not the song's release date.

<!-- generated:requests:start -->
## Request

### `GET /api/v1/debuts?year=2024`

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `year` | number | required | Four-digit year to look for. | `2024` |
| `series` | number | all | Series id; the year is then read as that series' year, not the calendar year. | `81` |
| `limit` | number | `100` (maximum `200`) | Rows in the page. A larger value is clamped to the maximum. | `200` |

**Response fields**

| Field | Meaning |
| --- | --- |
| `year` | The year that was asked for. |
| `series` | The series id that was asked for, or `null`. |
| `count` | How many songs matched, before the page. |
| `songs[]` | One row per song with the four title fields, `showCount`, `eventCount`, `firstYear`, `firstSeriesYear`, and `url`. |

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | `year` is missing or is not a four-digit year, or `series` is not a series id. | Send a four-digit year, and resolve the series id with `series.json` or `filters.json`. |

<!-- generated:requests:end -->

<!-- generated:notes:start -->
- Songs whose first recorded appearance was that year. "Debut" here means the first performance recorded in this catalogue, not the song's release date.
- Without `series`: the first appearance anywhere (`firstYear`).
- With `series=81`: the first appearance inside that series, using its series year (`firstSeriesYear`), which is not always the calendar year.
- `count` is the total number of matches; the page holds at most `limit` rows.
- Each song row carries `name` / `nameJa` / `nameEn` / `nameZh`; list it in the user's language from those fields.
<!-- generated:notes:end -->

<!-- generated:answer:start -->
## How to answer with it

- `GET /api/v1/debuts?year=<year>`, adding `series=<id>` for a series-year debut.
- Say that "debut" means first appearance in this catalogue's recorded setlists. If the user means a release date, the API cannot answer that part — use an outside source and mark it.
- When the list is longer than `limit`, report `count` and say how many you are printing.
<!-- generated:answer:end -->

<!-- generated:mistakes:start -->
## Common mistakes

- Presenting a catalogue first appearance as the song's release date.
- Using the calendar year for a series-year question; with `series`, the year is the series year.
- Treating a song absent from `debuts` as having never been performed — it may have debuted earlier.
<!-- generated:mistakes:end -->
