---
name: query-concert-stats-tours
description: List official tours and their stop counts with GET /api/v1/tours.json, or read one tour and every 演出 stop with GET /api/v1/tours/{id}.json. Use for "which cities did Magical Mirai 2024 visit", "how many stops did MIKU EXPO Asia have", or "open the tour page for a named concert run".
---

# Tours

Base URL: `https://miku-concert-stats.rjiazhen.top`

Tours are a hand registry on top of the catalogue (`data/tours.json`), not a VocaDB entity. Every 演出 belongs to exactly one tour; a one-city or one-off event is a tour of a single stop. Prefer these endpoints when the user asks about a named run / tour as a whole; use `series` when they mean the whole franchise across years, and `performances` when they need one stop's setlist.

- `tours.json` lists every tour with `performanceCount` (stops), `showCount` (場次 across those stops), `firstDate` / `lastDate`, series link, optional `sourceUrl` / `note`, and site `url`.
- `tours/{id}.json` wraps the same row as `tour` and adds `performances` (same shape as the flat performance index), ordered chronologically.
- Tour ids are lowercase ASCII slugs (`magical-mirai-2024`, `miku-expo-asia-2024`). Paths never need encoding.
- Tour `name` is the catalog Japanese title. There is no separate `nameEn` / `nameZh` on the tour itself — localize through `series.nameEn` / `series.nameZh` plus each stop's `nameEn` / `nameZh` (those already translate the series label and place names).
- `url` is the site tour page (`/tours/{id}`). Each stop still carries its own deep-link `url` (`/tours/{id}#p-{performanceId}`).

```json
{
  "tours": [
    {
      "id": "magical-mirai-2024",
      "name": "初音ミク「マジカルミライ 2024」",
      "series": { "id": 81, "name": "初音ミク「マジカルミライ」", "nameEn": "Magical Mirai", "nameZh": "魔法未来" },
      "sourceUrl": "https://magicalmirai.com/2024/",
      "note": null,
      "performanceCount": 3,
      "showCount": 16,
      "firstDate": "2024-08-17",
      "lastDate": "2024-10-12",
      "url": "https://miku-concert-stats.rjiazhen.top/tours/magical-mirai-2024"
    }
  ]
}
```

Field values change as the catalogue updates; treat the shape as stable, not the counts.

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
