---
name: query-concert-stats-rank
description: "Most performed songs; every site filter is supported"
---

# Rank

Base URL: `https://mcs.rjiazhen.top`

`count` in the response is the number of matching songs; the `songs` array holds at most `limit`.

## Request

### `GET /api/v1/rank?mode=show&limit=20`

```http
GET https://mcs.rjiazhen.top/api/v1/rank?mode=show&limit=20
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `mode` | show / event | show | `show` counts every 場次, `event` counts every 演出 at most once. | `event` |
| `series` | string or array of string | omitted | Comma-separated series ids. Cannot be combined with the year bounds. | `81,82` |
| `yearFrom` | string | omitted | Four-digit first calendar year. `^\d{4}$` | `2015` |
| `yearTo` | string | omitted | Four-digit last calendar year. `^\d{4}$` | `2025` |
| `character` | string or array of string | omitted | Comma-separated canonical character names, as in `filters.json`. | `初音ミク,KAITO` |
| `producer` | string or array of string | omitted | Comma-separated producer names, as in `filters.json`. | `kz` |
| `includeBroadcast` | string or array of string | 0 | `1` counts livestream / online / VR 演出 as well. | `1` |
| `includeMedleyComponents` | string or array of string | 0 | Accepted for parity; it changes nothing today. | `1` |
| `sort` | count / show / event / firstYear / lastYear / id / name | count | `count` / `show` / `event` / `firstYear` / `lastYear` / `id` / `name`. | `firstYear` |
| `order` | asc / desc | desc | `asc` or `desc`. | `asc` |
| `include` | string or array of string | omitted | Names the row sections to keep: `characters`, `producers`. Omitted keeps both; naming one leaves the other out of every row. | `characters` |
| `offset` | string or array of string | 0 | Rows skipped before the page starts, so a caller can walk a long ranking without asking for a bigger page. | `20` |
| `limit` | string or array of string | 20 | Rows in the page. A larger value is clamped to the maximum. Invalid limits use the default. Maximum 100. | `50` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `mode` | show / event | required | The counting mode the numbers use. |
| `series` | array of number or null | required | The series filter as ids, or `null`. |
| `yearFrom` | number or null | required |  |
| `yearTo` | number or null | required |  |
| `character` | array of string | required | The character filter as canonical names. |
| `producer` | array of string | required | The producer filter as names. |
| `includeBroadcast` | boolean | required | Whether broadcast 演出 were counted. |
| `includeMedleyComponents` | boolean | required |  |
| `sort` | count / show / event / firstYear / lastYear / id / name | required | The sort column. |
| `order` | asc / desc | required | The sort direction. |
| `limit` | number | required | The page size that was used. |
| `offset` | number | required | How many rows were skipped before the page. |
| `count` | number | required | How many songs matched the filter, before the page. |
| `songs` | array of object | required | One row per song with the four title fields, `count`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `characters`, `producers`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `songs[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `nameZhAliases` (array of string), `aliases` (array of string), `producer` (string or null), `approximate` (boolean), `url` (string), `characters?` (array of string), `producers?` (array of string), `count` (number), `showCount` (number), `eventCount` (number), `firstYear` (number or null), `lastYear` (number or null)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | `series` is combined with `yearFrom` / `yearTo`, the year bounds run backwards, or a value is not a valid mode, sort, order, series id, or year. | Send one filter at a time and check the value against the table above. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "mode": "show",
  "series": null,
  "yearFrom": null,
  "yearTo": null,
  "character": [],
  "producer": [],
  "includeBroadcast": false,
  "includeMedleyComponents": false,
  "sort": "count",
  "order": "desc",
  "limit": 100,
  "offset": 0,
  "count": 549,
  "songs": [
    {
      "id": 8395,
      "name": "Tell Your World",
      "nameJa": null,
      "nameEn": "Tell Your World",
      "nameZh": null,
      "nameZhAliases": [],
      "aliases": [],
      "producer": "kz",
      "approximate": false,
      "url": "https://mcs.rjiazhen.top/songs/8395",
      "characters": [],
      "producers": [],
      "count": 236,
      "showCount": 236,
      "eventCount": 112,
      "firstYear": 2012,
      "lastYear": 2026
    }
  ]
}
```

- `series` cannot be combined with `yearFrom` / `yearTo`; request one filter at a time.
- `character` and `producer` only filter which songs appear; they never change a song's count.
- `includeMedleyComponents` is accepted for parity but changes nothing today: the catalogue records no unsplit medley, and medley rows are already expanded into their parts.
- `count` is the count under the requested filter. `showCount` / `eventCount` are the same filtered numbers; use `count` for the requested mode.
- Rows with a count of 0 never enter the ranking.
- Every row carries `name` / `nameJa` / `nameEn` / `nameZh`, so the top songs can be printed in the user's language without translating them. `characters` stays canonical: map the names through `filters.json` → `characters[]` (`nameZh` / `nameEn`) before writing them. The `character=` filter also takes the canonical `name`.

## How to answer with it

**"What were the top songs in a series / year / for a character or producer?"**

- `GET /api/v1/rank?mode=show&series=<id>&limit=...`, using `yearFrom` / `yearTo`, `character`, or `producer` as needed.
- Resolve the series id with `series.json` or `filters.json` and the character / producer names with `filters.json`; never guess them.
- Never mix `series` with year bounds in one request — issue two requests if the user asks for both.
- Report the mode and the filters, because the same song legitimately has a different number under `show` and `event`.
- When the ranking is meant as "the most popular songs" rather than an exhaustive list, say how many songs matched (`count`) versus how many you printed.

## Common mistakes

- Reading `count` (number of matching songs) as a song's performance count; each row also has its own `count`.
- Filtering by a producer and then claiming the ranking is of all songs the producer wrote — it only ranks songs recorded in this catalogue's setlists.
- Leaving `includeBroadcast` on when comparing against a page that excludes livestreams (the ranking page excludes them by default).
