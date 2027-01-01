---
name: query-concert-stats-index
description: "Machine-readable table of contents: counts, counting modes, filters, and every endpoint path"
---

# Index

Base URL: `https://mcs.rjiazhen.top`

## Request

### `GET /api/v1/index.json`

```http
GET https://mcs.rjiazhen.top/api/v1/index.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `site` | string | required | Site name in Chinese. |
| `baseUrl` | string | required | Absolute origin every link in the payloads points at. |
| `generatedAt` | string | required | When the API build ran. |
| `catalogVersion` | string | required | Content hash of the catalogue the payloads were built from. |
| `apiVersion` | number | required |  |
| `counts` | object | required | Number of series, tours, 演出, songs, setlist 場次, producers, and cities. |
| `modes` | object | required | The two counting modes in Chinese, so a reader can label a number. |
| `filters` | object | required | The query parameter each site filter is passed with. |
| `names` | object | required | Which field carries which language, and the fallback order for a missing translation. |
| `showtimeLocal` | string | required |  |
| `medleyPart` | string | required |  |
| `liveVocals` | string | required |  |
| `endpoints` | map of string | required | Every request path of the public API. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `counts` — `series` (number), `tours` (number), `performances` (number), `songs` (number), `setlistShows` (number), `producers` (number), `cities` (number)
2. `modes` — `show` (string), `event` (string)
3. `filters` — `series` (string), `year` (string), `character` (string), `producer` (string), `broadcast` (string), `medley` (string)
4. `names` — `song` (array of string), `performance` (array of string), `series` (array of string), `venue` (array of string or null), `city` (array of string), `character` (string), `fallback` (string)

**Example response** (illustrative, fields change as data updates)

```json
{
  "site": "初音未来演唱会曲目播放统计",
  "baseUrl": "https://mcs.rjiazhen.top",
  "generatedAt": "2027-01-01T01:16:09.999Z",
  "catalogVersion": "d7e8accd81ca6330",
  "apiVersion": 1,
  "counts": {
    "series": 18,
    "tours": 96,
    "performances": 240,
    "songs": 581,
    "setlistShows": 478,
    "producers": 286,
    "cities": 74
  },
  "modes": {
    "show": "按场次：一天算一场，日场与夜场各算一场；没有场次的演出不计。",
    "event": "按演出：每个演出（一个城市站）最多算一次。"
  },
  "filters": {
    "series": "series={id}",
    "year": "yearFrom={yyyy}&yearTo={yyyy}",
    "character": "character={name}",
    "producer": "producer={name}",
    "broadcast": "includeBroadcast=1",
    "medley": "includeMedleyComponents=1"
  },
  "names": {
    "song": [],
    "performance": [],
    "series": [],
    "venue": [],
    "city": [],
    "character": "filters.json characters[]: name (canonical), nameZh, nameEn",
    "fallback": "missing translation: use the reader language, else nameEn when the Japanese title is katakana-only, else the Japanese title (nameJa, then name); series, venue, city, and character names keep the catalog spelling"
  },
  "showtimeLocal": "Local start time (HH:MM) on performance summaries and individual shows, using the performance timezone, null when unknown.",
  "medleyPart": "Grouped song rows include a medley id, printed programme number and one-based position within the medley.",
  "liveVocals": "Performance setlist items: singer names for this rendition, [] for instrumental, omitted when unverified.",
  "endpoints": {}
}
```

- The index omits itself from `endpoints`.
- Every field changes with each data update, so quote the live response rather than a stored copy.

## How to answer with it

- Read `endpoints` to pick the path, then read the matching reference file for its parameters.
- Read `modes` to label a number as 按场次 or 按演出, and `names` to pick the field of the reader's language.

## Common mistakes

- Treating the index as catalogue data; it is a table of contents, not an answer.
- Storing a copy of the index and quoting its counts later; the counts move with every data update.
