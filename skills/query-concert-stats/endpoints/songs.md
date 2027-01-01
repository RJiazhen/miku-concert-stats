---
name: query-concert-stats-songs
description: "Every song summary in one payload; large, so prefer search or rank. One song: counts, breakdowns, every 演出, coverage, variants, PVs"
---

# Songs

Base URL: `https://mcs.rjiazhen.top`

## Request

### `GET /api/v1/songs.json`

```http
GET https://mcs.rjiazhen.top/api/v1/songs.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `songs` | array of object | required | One row per song with `id`, the four title fields, `producer`, `category`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `approximate`, `characters`, `producers`, `firstPerformance`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `songs[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `producer` (string or null), `producers` (array of string), `characters` (array of string), `category` (string), `categoryLabel` (string), `publishDate` (string or null), `showCount` (number), `eventCount` (number), `performanceCount` (number), `seriesCount` (number), `firstYear` (number or null), `lastYear` (number or null), `approximate` (boolean), `firstPerformance` (object or null), `variantCount` (number), `sourceUrl` (string or null), `url` (string)
2. `songs[].firstPerformance` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `startDate` (string or null)

**Example response** (illustrative, fields change as data updates)

```json
{
  "songs": [
    {
      "id": 8395,
      "name": "Tell Your World",
      "nameJa": null,
      "nameEn": "Tell Your World",
      "nameZh": null,
      "producer": "kz",
      "producers": [],
      "characters": [],
      "category": "vocaloid",
      "categoryLabel": "VOCALOID 歌曲",
      "publishDate": "2012-01-18",
      "showCount": 236,
      "eventCount": 112,
      "performanceCount": 112,
      "seriesCount": 12,
      "firstYear": 2012,
      "lastYear": 2026,
      "approximate": false,
      "firstPerformance": {
        "id": 3000000011,
        "name": "初音ミクコンサート 最後のミクの日感謝祭",
        "nameJa": "初音ミクコンサート 最後のミクの日感謝祭",
        "nameEn": "初音ミクコンサート 最後のミクの日感謝祭",
        "nameZh": "初音未来演唱会 最后的未来之日感谢祭",
        "startDate": "2012-03-09"
      },
      "variantCount": 0,
      "sourceUrl": "https://vocadb.net/S/8395",
      "url": "https://mcs.rjiazhen.top/songs/8395"
    }
  ]
}
```

### `GET /api/v1/songs/{id}.json`

```http
GET https://mcs.rjiazhen.top/api/v1/songs/1322.json
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `id (path)` | integer | required | Catalogue identifier from the list response. min -9007199254740991, max 9007199254740991 | `1322` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `song` | object | required | The song summary, with `category` and `firstPerformance` added. |
| `counts` | object | required | `show` and `event` totals, the number of 演出 and series, the year range, `approximate` with its `reasons`, and `withBroadcast`. |
| `bySeries` | array of object | required | One row per series with `seriesId`, the three series names, `showCount`, `eventCount`, and the first and last series number. |
| `byYear` | array of object | required | One row per year with `year`, `showCount`, and `eventCount`. |
| `performances` | array of object | required | Every 演出 the song appeared in, with `showKeys`, `showCount`, `coverage`, `approximate`, and `url`. |
| `variants` | array of object | required | Remixes, remasters, voicebank versions, covers, or language versions already folded into this song. |
| `videos` | array of object | required | PVs with `platform`, `title`, `publishDate`, and `latestSnapshot`. |
| `sourceUrl` | string or null | required | Where the catalogue took the song from. |
| `url` | string | required | The song page on this site. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `song` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `producer` (string or null), `producers` (array of string), `characters` (array of string), `category` (string), `categoryLabel` (string), `publishDate` (string or null), `showCount` (number), `eventCount` (number), `performanceCount` (number), `seriesCount` (number), `firstYear` (number or null), `lastYear` (number or null), `approximate` (boolean), `firstPerformance` (object or null), `variantCount` (number), `sourceUrl` (string or null), `url` (string)
2. `song.firstPerformance` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `startDate` (string or null)
3. `counts` — `show` (number), `event` (number), `performanceCount` (number), `seriesCount` (number), `firstYear` (number or null), `lastYear` (number or null), `approximate` (boolean), `reasons` (array of string), `withBroadcast` (object or null)
4. `counts.withBroadcast` — `show` (number), `event` (number)
5. `bySeries[]` — `seriesId` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null), `url` (string), `showCount` (number), `eventCount` (number), `firstSeriesNumber` (number or null), `lastSeriesNumber` (number or null)
6. `byYear[]` — `year` (number), `showCount` (number), `eventCount` (number)
7. `performances[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `startDate` (string or null), `seriesId` (number), `seriesNumber` (number or null), `url` (string), `showKeys` (array of string), `showCount` (number), `coverage` (object or null), `approximate` (boolean), `reasons` (array of string)
8. `performances[].coverage` — `total` (number), `covered` (number), `labels` (array of string)
9. `variants[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `kind` (string or null), `note` (string or null)
10. `videos[]` — `vocadbPvId` (number), `songId` (number), `platform` (string), `url` (string), `title` (string or null), `author` (string or null), `pvType` (string), `publishDate` (string or null), `disabled` (boolean)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `404` | No song has that id. | Resolve the id with `search` or `filters.json`; never build one yourself. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "song": {
    "id": 1322,
    "name": "メルト",
    "nameJa": "メルト",
    "nameEn": "Melt",
    "nameZh": "融化",
    "producer": "ryo",
    "producers": [],
    "characters": [],
    "category": "vocaloid",
    "categoryLabel": "VOCALOID 歌曲",
    "publishDate": "2007-12-07",
    "showCount": 105,
    "eventCount": 67,
    "performanceCount": 67,
    "seriesCount": 9,
    "firstYear": 2009,
    "lastYear": 2026,
    "approximate": false,
    "firstPerformance": {
      "id": 3000000002,
      "name": "ミクFES '09（夏）",
      "nameJa": "ミクFES '09（夏）",
      "nameEn": "MikuFES '09（夏）",
      "nameZh": "初音未来FES '09（夏）",
      "startDate": "2009-08-31"
    },
    "variantCount": 0,
    "sourceUrl": "https://vocadb.net/S/1322",
    "url": "https://mcs.rjiazhen.top/songs/1322"
  },
  "counts": {
    "show": 105,
    "event": 67,
    "performanceCount": 67,
    "seriesCount": 9,
    "firstYear": 2009,
    "lastYear": 2026,
    "approximate": false,
    "reasons": [],
    "withBroadcast": null
  },
  "bySeries": [
    {
      "seriesId": 82,
      "name": "MIKU EXPO",
      "nameEn": "MIKU EXPO",
      "nameZh": "MIKU EXPO",
      "url": "https://mcs.rjiazhen.top/series/82",
      "showCount": 35,
      "eventCount": 29,
      "firstSeriesNumber": 2014,
      "lastSeriesNumber": 2025
    }
  ],
  "byYear": [
    {
      "year": 2026,
      "showCount": 3,
      "eventCount": 2
    }
  ],
  "performances": [
    {
      "id": 12940,
      "name": "初音ミク×鼓童スペシャルライブ～響演～",
      "nameJa": "初音ミク×鼓童スペシャルライブ～響演～",
      "nameEn": "Hatsune Miku × Kodoスペシャルライブ～響演～",
      "nameZh": "初音未来×鼓童スペシャルライブ～響演～",
      "startDate": "2026-11-20",
      "seriesId": 255,
      "seriesNumber": 2026,
      "url": "https://mcs.rjiazhen.top/tours/hatsune-miku-x-kodo-2026#p-12940",
      "showKeys": [],
      "showCount": 2,
      "coverage": {
        "total": 2,
        "covered": 2,
        "labels": []
      },
      "approximate": false,
      "reasons": []
    }
  ],
  "variants": [],
  "videos": [
    {
      "vocadbPvId": 106710,
      "songId": 1322,
      "platform": "niconico",
      "url": "http://www.nicovideo.jp/watch/sm1715919",
      "title": "初音ミク　が　オリジナル曲を歌ってくれたよ「メルト」",
      "author": "ryo",
      "pvType": "Original",
      "publishDate": "2007-12-07",
      "disabled": false
    }
  ],
  "sourceUrl": "https://vocadb.net/S/1322",
  "url": "https://mcs.rjiazhen.top/songs/1322"
}
```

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

1. `GET /api/v1/search?q=<X>` and pick the song.
2. Read `showCount` and `eventCount`. Quote both, or state the chosen mode.
3. For a breakdown, read `bySeries` / `byYear` from `songs/{id}.json`.
4. If `approximate` is true, report it and its reasons.

**"Which shows did it play, and was it at every 場次?"**

1. `GET /api/v1/songs/{id}.json`.
2. Read `performances[]`: `id`, `name` (plus `nameEn` / `nameZh` for the user's language), `startDate`, `showCount`, `coverage`.
3. `coverage` is `{ total, covered, labels }` or `null`; say `N 场中 M 场` with the labels only when `0 < covered < total`. Full coverage needs no note, and `covered === 0` still reads `N 场中 0 场`.
4. Link each 演出 with the payload `url` (tour detail deep-link `/tours/{tourId}#p-{id}`), labelled with its name.

## Common mistakes

- Adding up printed setlist lines to "correct" a count, or treating `showCount: 0` as "never performed".
- Quoting a variant's numbers separately as if it were a different song; `variants` are already folded into the canonical song.
- Presenting `videos[].latestSnapshot: null` as zero views.
