---
name: query-concert-stats-tours
description: "Tour index (one run / grouping of 演出). One tour and its 演出 stops"
---

# Tours

Base URL: `https://mcs.rjiazhen.top`

A tour is one named run of 演出. The index lists every run, and one detail file adds its stops.

Field values change as the catalogue updates; treat the shape as stable, not the counts.

## Request

### `GET /api/v1/tours.json`

```http
GET https://mcs.rjiazhen.top/api/v1/tours.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `tours` | array of object | required | One row per tour with `id`, `name`, `series`, `sourceUrl`, `note`, `performanceCount`, `showCount`, `firstDate`, `lastDate`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `tours[]` — `id` (string), `name` (string), `series` (object), `sourceUrl` (string or null), `note` (string or null), `performanceCount` (number), `showCount` (number), `firstDate` (string or null), `lastDate` (string or null), `url` (string)
2. `tours[].series` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null)

**Example response** (illustrative, fields change as data updates)

```json
{
  "tours": [
    {
      "id": "hatsune-miku-symphony-2027",
      "name": "初音ミクシンフォニー 2027 featuring 39ch",
      "series": {
        "id": 256,
        "name": "初音ミクシンフォニー",
        "nameEn": "Hatsune Miku Symphony",
        "nameZh": "初音未来交响乐"
      },
      "sourceUrl": "https://sp.wmg.jp/mikusymphony/2027featuring39ch/",
      "note": "Yokohama 2027-03-13 at Pacifico Yokohama National Grand Hall (conductor 栗田博文) and Tokyo 2027-04-10 at Tokyo Opera City Concert Hall (conductor 佐々木新平), both with the Tokyo Philharmonic Orchestra. Tokyo is a full-orchestra performance with no Miku singing, screen production, or pipe organ. Further stops to be announced.",
      "performanceCount": 2,
      "showCount": 2,
      "firstDate": "2027-03-13",
      "lastDate": "2027-04-10",
      "url": "https://mcs.rjiazhen.top/tours/hatsune-miku-symphony-2027"
    }
  ]
}
```

### `GET /api/v1/tours/{id}.json`

```http
GET https://mcs.rjiazhen.top/api/v1/tours/decomiku-live-2026.json
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `id (path)` | string | required | Catalogue identifier from the list response. | `decomiku-live-2026` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `tour` | object | required | The tour row, plus `performances[]` — the stops in chronological order. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `tour` — `id` (string), `name` (string), `series` (object), `sourceUrl` (string or null), `note` (string or null), `performanceCount` (number), `showCount` (number), `firstDate` (string or null), `lastDate` (string or null), `url` (string), `performances` (array of object)
2. `tour.series` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null)
3. `tour.performances[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `series` (object), `seriesNumber` (number or null), `seriesSuffix` (string or null), `venue` (string or null), `venueEn` (string or null), `countryCode` (string or null), `startDate` (string or null), `endDate` (string or null), `showtimeLocal` (string or null), `timezone` (string or null), `role` (string), `broadcast` (boolean), `showCount` (number), `hasSetlist` (boolean), `status` (string or null), `sourceUrl` (string or null), `url` (string)
4. `tour.performances[].series` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `404` | No tour has that id. | Take the id from `tours.json`; tour ids are lowercase ASCII slugs. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "tour": {
    "id": "decomiku-live-2026",
    "name": "デコミク LIVE starring 初音ミク『Hello』",
    "series": {
      "id": 900000000,
      "name": "デコミク LIVE starring 初音ミク",
      "nameEn": "Dekomiku LIVE starring Hatsune Miku",
      "nameZh": "DECOMIKU LIVE starring 初音未来"
    },
    "sourceUrl": "https://otoiro.co.jp/live/decomikulive2026",
    "note": null,
    "performanceCount": 1,
    "showCount": 2,
    "firstDate": "2026-02-14",
    "lastDate": "2026-02-14",
    "url": "https://mcs.rjiazhen.top/tours/decomiku-live-2026",
    "performances": []
  }
}
```

- Tours are a hand registry on top of the catalogue (`data/tours.json`), not a VocaDB entity. Every 演出 belongs to exactly one tour; a one-city or one-off event is a tour of a single stop. Prefer these endpoints when the user asks about a named run / tour as a whole; use `series` when they mean the whole franchise across years, and `performances` when they need one stop's setlist.
- `tours.json` lists every tour with `performanceCount` (stops), `showCount` (場次 across those stops), `firstDate` / `lastDate`, series link, optional `sourceUrl` / `note`, and site `url`.
- `tours/{id}.json` wraps the same row as `tour` and adds `performances` (same shape as the flat performance index), ordered chronologically.
- Tour ids are lowercase ASCII slugs (`magical-mirai-2024`, `miku-expo-asia-2024`). Paths never need encoding.
- Tour `name` is the catalog Japanese title. There is no separate `nameEn` / `nameZh` on the tour itself — localize through `series.nameEn` / `series.nameZh` plus each stop's `nameEn` / `nameZh` (those already translate the series label and place names).
- `url` is the site tour page (`/tours/{id}`). Each stop still carries its own deep-link `url` (`/tours/{id}#p-{performanceId}`).
- Field values change as the catalogue updates; treat the shape as stable, not the counts.

## How to answer with it

**"List the stops of tour X."**

1. Find the tour id in `tours.json` (match `name`, or match a stop from `performances.json` / a song's `url` deep-link).
2. `GET /api/v1/tours/{id}.json`.
3. Report each `performances[]` stop: date, venue, `showCount`, `hasSetlist`, `status`, and the stop `url`.
4. Close with the tour page `url`.

**"How big was this tour?"** — quote `performanceCount` (演出 / city stops) and `showCount` (場次) as different numbers, and say which one you are giving.

**"Setlist for a stop on this tour."** — take the stop id from `performances[]`, then open `endpoints/performances.md` (`/api/v1/performances/{id}.json`). Do not invent a setlist from the tour index alone.

## Common mistakes

- Treating a tour as a series: one series (e.g. マジカルミライ) has many year tours; one tour is one run.
- Merging every stop into one show; each stop is its own 演出 with its own setlist file.
- Inventing English or Chinese tour titles instead of using `series` / stop localized fields.
- Printing the tour slug or performance id in the prose; keep ids inside links only.
