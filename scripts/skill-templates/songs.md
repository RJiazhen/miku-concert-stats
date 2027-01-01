Base URL: `{{origin}}`

{{content}}

- `search` already returns `showCount` / `eventCount`, so open the detail payload only when the answer needs `bySeries`, `byYear`, `performances[]`, `variants`, or `videos`. A failed detail request does not invalidate counts you already read from `search`; say which part is missing instead of dropping the whole answer.
- Names are already localized: `song`, every `bySeries[]` row, every `performances[]` row, `firstPerformance`, and `variants[]` carry `name` / `nameJa` / `nameEn` / `nameZh`; series rows carry `name` / `nameEn` / `nameZh`. Use the field for the user's language (`nameZh` for Chinese, `nameEn` for English, `name` for Japanese) instead of translating the catalog Japanese.
- When that field is `null`, follow the front-door order: `nameZh` → `nameEn` when the Japanese title is katakana-only (ノヴァ → Nova) → `nameJa` → `name`. So 秘密警察 keeps its kanji while ステラ becomes Stella, and a Latin title such as `Tell Your World` is used as-is. Never invent a title.
- `counts.show` counts each 場次; `counts.event` counts each 演出 at most once. `counts.withBroadcast` holds the livestream-inclusive pair when it differs from the default.
- `bySeries` / `byYear` use the same two modes; `firstSeriesNumber` / `lastSeriesNumber` are series years, not always the calendar year.
- `performances[].coverage` answers "did it appear in every 場次 of that 演出?": `covered` of `total`, with the 場次 labels. `null` when the 演出 has no date or no 場次. The labels are Chinese (`12/20 日场`); when answering in another language, write the date plus the morning, daytime or evening slot yourself instead of quoting `日场` / `夜场`.
- `approximate: true` means some setlist lines could not be pinned to one 場次. Quote it and its `reasons` instead of presenting a flat number.
- `videos[].latestSnapshot` is `null` when no dated view count exists. Never estimate, interpolate, or extrapolate a view count; look it up elsewhere and mark it as an outside source.
- `withBroadcast: null` means the two counting modes coincide for this song, not that broadcast data is missing.
- `songs.json` lists every song summary ordered by `showCount`. It is large — prefer `search` or `rank` unless the question really needs the whole list. `showCount: 0` rows are part of the response; they are songs the catalogue has a setlist row for, not a discography.

## How to answer with it

**"How many times was song X performed?"**

1. `GET {{path:search}}?q=<X>` and pick the song.
2. Read `showCount` and `eventCount`. Quote both, or state the chosen mode.
3. For a breakdown, read `bySeries` / `byYear` from `songs/{id}.json`.
4. If `approximate` is true, report it and its reasons.

**"Which shows did it play, and was it at every 場次?"**

1. `GET {{path:song}}`.
2. Read `performances[]`: `id`, `name` (plus `nameEn` / `nameZh` for the user's language), `startDate`, `showCount`, `coverage`.
3. `coverage` is `{ total, covered, labels }` or `null`; say `N 场中 M 场` with the labels only when `0 < covered < total`. Full coverage needs no note, and `covered === 0` still reads `N 场中 0 场`.
4. Link each 演出 with the payload `url` (tour detail deep-link `/tours/{tourId}#p-{id}`), labelled with its name.

## Common mistakes

- Adding up printed setlist lines to "correct" a count, or treating `showCount: 0` as "never performed".
- Quoting a variant's numbers separately as if it were a different song; `variants` are already folded into the canonical song.
- Presenting `videos[].latestSnapshot: null` as zero views.
