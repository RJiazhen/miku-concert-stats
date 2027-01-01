---
name: query-concert-stats-debuts
description: "Songs first performed in a year or a series year"
---

# Debuts

Base URL: `https://mcs.rjiazhen.top`

## Request

### `GET /api/v1/debuts?year=2024`

```http
GET https://mcs.rjiazhen.top/api/v1/debuts?year=2024
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `year` | string | required | Four-digit year to look for. `^\d{4}$` | `2024` |
| `series` | string | omitted | Series id; the year is then read as that series' year, not the calendar year. `^\d+$` | `81` |
| `limit` | string or array of string | 100 | Rows in the page. A larger value is clamped to the maximum. Invalid limits use the default. Maximum 200. | `200` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `year` | number | required | The year that was asked for. |
| `series` | number or null | required | The series id that was asked for, or `null`. |
| `count` | number | required | How many songs matched, before the page. |
| `songs` | array of object | required | One row per song with the four title fields, `showCount`, `eventCount`, `firstYear`, `firstSeriesYear`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `songs[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `nameZhAliases` (array of string), `aliases` (array of string), `producer` (string or null), `approximate` (boolean), `url` (string), `showCount` (number), `eventCount` (number), `firstYear` (number or null), `firstSeriesYear` (number or null)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | `year` is missing or is not a four-digit year, or `series` is not a series id. | Send a four-digit year, and resolve the series id with `series.json` or `filters.json`. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "year": 2024,
  "series": null,
  "count": 34,
  "songs": [
    {
      "id": 540085,
      "name": "M@GICAL☆CURE! LOVE ♥ SHOT!",
      "nameJa": null,
      "nameEn": "M@GICAL☆CURE! LOVE ♥ SHOT!",
      "nameZh": null,
      "nameZhAliases": [],
      "aliases": [],
      "producer": "SAWTOWNE",
      "approximate": false,
      "url": "https://mcs.rjiazhen.top/songs/540085",
      "showCount": 76,
      "eventCount": 63,
      "firstYear": 2024,
      "firstSeriesYear": null
    }
  ]
}
```

- Songs whose first recorded appearance was that year. "Debut" here means the first performance recorded in this catalogue, not the song's release date.
- Without `series`: the first appearance anywhere (`firstYear`).
- With `series=81`: the first appearance inside that series, using its series year (`firstSeriesYear`), which is not always the calendar year.
- `count` is the total number of matches; the page holds at most `limit` rows.
- Each song row carries `name` / `nameJa` / `nameEn` / `nameZh`; list it in the user's language from those fields.

## How to answer with it

- `GET /api/v1/debuts?year=<year>`, adding `series=<id>` for a series-year debut.
- Say that "debut" means first appearance in this catalogue's recorded setlists. If the user means a release date, the API cannot answer that part — use an outside source and mark it.
- When the list is longer than `limit`, report `count` and say how many you are printing.

## Common mistakes

- Presenting a catalogue first appearance as the song's release date.
- Using the calendar year for a series-year question; with `series`, the year is the series year.
- Treating a song absent from `debuts` as having never been performed — it may have debuted earlier.
