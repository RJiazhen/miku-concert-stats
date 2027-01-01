Base URL: `{{origin}}`

{{content}}

- Songs whose first recorded appearance was that year. "Debut" here means the first performance recorded in this catalogue, not the song's release date.
- Without `series`: the first appearance anywhere (`firstYear`).
- With `series=81`: the first appearance inside that series, using its series year (`firstSeriesYear`), which is not always the calendar year.
- `count` is the total number of matches; the page holds at most `limit` rows.
- Each song row carries `name` / `nameJa` / `nameEn` / `nameZh`; list it in the user's language from those fields.

## How to answer with it

- `GET {{path:debuts}}?year=<year>`, adding `series=<id>` for a series-year debut.
- Say that "debut" means first appearance in this catalogue's recorded setlists. If the user means a release date, the API cannot answer that part — use an outside source and mark it.
- When the list is longer than `limit`, report `count` and say how many you are printing.

## Common mistakes

- Presenting a catalogue first appearance as the song's release date.
- Using the calendar year for a series-year question; with `series`, the year is the series year.
- Treating a song absent from `debuts` as having never been performed — it may have debuted earlier.
