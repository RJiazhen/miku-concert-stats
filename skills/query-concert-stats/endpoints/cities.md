---
name: query-concert-stats-cities
description: "City ranking"
---

# Cities

Base URL: `https://mcs.rjiazhen.top`

## Request

### `GET /api/v1/cities.json`

```http
GET https://mcs.rjiazhen.top/api/v1/cities.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `cities` | array of object | required | One row per city with `city`, `cityEn`, `originalNames`, `concerts`, `shows`, `firstYear`, `lastYear`, `url`, and the `performances[]` behind it. |
| `unknown` | object | required | The 演出 whose label names no checked city: `concerts`, `shows`, `performanceIds`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `cities[]` — `city` (string), `cityEn` (string), `originalNames` (array of string), `concerts` (number), `shows` (number), `firstYear` (number or null), `lastYear` (number or null), `url` (string), `performances` (array of object)
2. `cities[].performances[]` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null), `nameJa` (string or null), `startDate` (string or null), `seriesId` (number), `url` (string)
3. `unknown` — `concerts` (number), `shows` (number), `performanceIds` (array of number)

**Example response** (illustrative, fields change as data updates)

```json
{
  "cities": [
    {
      "city": "东京",
      "cityEn": "Tokyo",
      "originalNames": [],
      "concerts": 39,
      "shows": 129,
      "firstYear": 2009,
      "lastYear": 2027,
      "url": "https://mcs.rjiazhen.top/cities",
      "performances": []
    }
  ],
  "unknown": {
    "concerts": 0,
    "shows": 0,
    "performanceIds": []
  }
}
```

- `cities.json` ranks cities by 場次; each row carries `city` (the Chinese name), `cityEn` (the English name; the Chinese name when no checked Latin spelling exists), `originalNames` (other spellings in the catalogue), `concerts` (演出), `shows`, the year range, and the 演出 behind it.
- Each 演出 inside a city row carries `name` / `nameJa` / `nameEn` / `nameZh`, so the label is ready in the user's language.
- `unknown` holds the 演出 whose label names no checked city, so do not invent one.
- The `city=` filter on `timeline` takes the Chinese `city` value, never `cityEn`.
- There is no per-city page; the link to share is the city ranking page `https://mcs.rjiazhen.top/cities`.
- 演出 and 場次 are different numbers; mention which one the user is comparing.

## How to answer with it

**"Which cities hosted the most shows?"**

- `GET /api/v1/cities.json`, then quote the top rows with both `concerts` and `shows` when the distinction matters.
- Mention `unknown.concerts` when it is non-zero, so the ranking is not presented as complete.
- Show `city` in Chinese, `cityEn` in English, and the catalog spelling in Japanese; `originalNames` is only for disambiguation or for searching elsewhere.

## Common mistakes

- Naming a city for the `unknown` bucket.
- Treating `concerts` (演出) as 場次.
- Building a per-city URL; there is no such page.
