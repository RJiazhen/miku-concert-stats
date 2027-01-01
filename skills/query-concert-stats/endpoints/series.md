---
name: query-concert-stats-series
description: "Series index. One series and its 演出"
---

# Series

Base URL: `https://mcs.rjiazhen.top`

A series is a concert series, e.g. マジカルミライ. `series.json` lists them all, and one detail file adds every 演出 of that series.

## Request

### `GET /api/v1/series.json`

```http
GET https://mcs.rjiazhen.top/api/v1/series.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `series` | array of object | required | One row per series with `id`, `name`, `nameJa`, `nameEn`, `nameZh`, `performanceCount`, `showCount`, `firstYear`, `lastYear`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `series[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `sourceUrl` (string or null), `performanceCount` (number), `showCount` (number), `firstYear` (number or null), `lastYear` (number or null), `url` (string)

**Example response** (illustrative, fields change as data updates)

```json
{
  "series": [
    {
      "id": 81,
      "name": "初音ミク「マジカルミライ」",
      "nameJa": "初音ミク「マジカルミライ」",
      "nameEn": "Magical Mirai",
      "nameZh": "魔法未来",
      "sourceUrl": "https://vocadb.net/Event/SeriesDetails/81",
      "performanceCount": 28,
      "showCount": 133,
      "firstYear": 2013,
      "lastYear": 2026,
      "url": "https://mcs.rjiazhen.top/series/81"
    }
  ]
}
```

### `GET /api/v1/series/{id}.json`

```http
GET https://mcs.rjiazhen.top/api/v1/series/173.json
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `id (path)` | integer | required | Catalogue identifier from the list response. min -9007199254740991, max 9007199254740991 | `173` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `series` | object | required | The series row, plus `performances[]` — one 演出 per city stop, same shape as the flat index. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `series` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `sourceUrl` (string or null), `performanceCount` (number), `showCount` (number), `firstYear` (number or null), `lastYear` (number or null), `url` (string), `performances` (array of object)
2. `series.performances[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `series` (object), `seriesNumber` (number or null), `seriesSuffix` (string or null), `venue` (string or null), `venueEn` (string or null), `countryCode` (string or null), `startDate` (string or null), `endDate` (string or null), `showtimeLocal` (string or null), `timezone` (string or null), `role` (string), `broadcast` (boolean), `showCount` (number), `hasSetlist` (boolean), `status` (string or null), `sourceUrl` (string or null), `url` (string)
3. `series.performances[].series` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `404` | No series has that id. | Resolve the id with `series.json` or `filters.json`; never build one yourself. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "series": {
    "id": 173,
    "name": "MIKU WITH YOU",
    "nameJa": "初音未来·未来有你演唱会",
    "nameEn": "MIKU WITH YOU",
    "nameZh": "未来有你",
    "sourceUrl": "https://vocadb.net/Event/SeriesDetails/173",
    "performanceCount": 16,
    "showCount": 43,
    "firstYear": 2017,
    "lastYear": 2026,
    "url": "https://mcs.rjiazhen.top/series/173",
    "performances": []
  }
}
```

- The range follows the calendar of recorded 演出, so it can reach into a future, not-yet-performed year (シンフォニー currently ends at 2027); a last year of 2027 is not evidence that 2027 songs were performed.
- Every series row carries `name` (catalog), `nameEn`, and `nameZh`; each of its `performances` carries `name` / `nameJa` / `nameEn` / `nameZh` with the series label and place names already translated. Read the field for the user's language instead of translating the Japanese (魔法未来 / Magical Mirai, 未来有你, 初音未来交响乐).
- `MIKU EXPO` has no checked Chinese row, so its `nameZh` is the official Latin spelling `MIKU EXPO` — keep that instead of inventing a Chinese name.
- Series ids of `900000000` and above are local placeholders for one-off lives with no VocaDB series. Never print one; name the series.

## How to answer with it

**"List a series' performances."**

1. `GET /api/v1/series.json` to find the series id (or `filters.json`).
2. `GET /api/v1/series/{id}.json`.
3. Report date, venue, `showCount`, `hasSetlist`, `status`, and the payload `url` (tour detail deep-link), one 演出 per city stop.

**"How big is a series?"** — quote `performanceCount` (演出, i.e. city stops) and `showCount` (場次) as different numbers, and say which one you are giving.

## Common mistakes

- Merging one series year's city stops into a single show; each stop is its own 演出.
- Reading a future year in the span as proof that those songs were already performed.
- Inventing a Chinese name for a series whose `nameZh` is officially Latin.
- Translating `nameEn` / `nameZh` yourself, or re-translating the series year: it is already in the field.
