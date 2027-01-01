Base URL: `{{origin}}`

A series is a concert series, e.g. マジカルミライ. `series.json` lists them all, and one detail file adds every 演出 of that series.

{{content}}

- The range follows the calendar of recorded 演出, so it can reach into a future, not-yet-performed year (シンフォニー currently ends at 2027); a last year of 2027 is not evidence that 2027 songs were performed.
- Every series row carries `name` (catalog), `nameEn`, and `nameZh`; each of its `performances` carries `name` / `nameJa` / `nameEn` / `nameZh` with the series label and place names already translated. Read the field for the user's language instead of translating the Japanese (魔法未来 / Magical Mirai, 未来有你, 初音未来交响乐).
- `MIKU EXPO` has no checked Chinese row, so its `nameZh` is the official Latin spelling `MIKU EXPO` — keep that instead of inventing a Chinese name.
- Series ids of `900000000` and above are local placeholders for one-off lives with no VocaDB series. Never print one; name the series.

## How to answer with it

**"List a series' performances."**

1. `GET {{path:series}}` to find the series id (or `filters.json`).
2. `GET {{path:seriesDetail}}`.
3. Report date, venue, `showCount`, `hasSetlist`, `status`, and the payload `url` (tour detail deep-link), one 演出 per city stop.

**"How big is a series?"** — quote `performanceCount` (演出, i.e. city stops) and `showCount` (場次) as different numbers, and say which one you are giving.

## Common mistakes

- Merging one series year's city stops into a single show; each stop is its own 演出.
- Reading a future year in the span as proof that those songs were already performed.
- Inventing a Chinese name for a series whose `nameZh` is officially Latin.
- Translating `nameEn` / `nameZh` yourself, or re-translating the series year: it is already in the field.
