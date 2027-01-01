---
name: query-concert-stats-performances
description: "All 演出 as a flat index; use it to find an id. One 演出: one ordered setlist per 場次, plus attribution. One 演出's setlist, trimmed by show, song count, and shape"
---

# Performances

Base URL: `https://mcs.rjiazhen.top`

## Request

### `GET /api/v1/performances.json`

```http
GET https://mcs.rjiazhen.top/api/v1/performances.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `performances` | array of object | required | One row per 演出, newest first, with `id`, the four name fields, `series`, `seriesNumber`, `startDate`, `endDate`, `venue`, `venueEn`, `showCount`, `hasSetlist`, `broadcast`, `status`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `performances[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `series` (object), `seriesNumber` (number or null), `seriesSuffix` (string or null), `venue` (string or null), `venueEn` (string or null), `countryCode` (string or null), `startDate` (string or null), `endDate` (string or null), `showtimeLocal` (string or null), `timezone` (string or null), `role` (string), `broadcast` (boolean), `showCount` (number), `hasSetlist` (boolean), `status` (string or null), `sourceUrl` (string or null), `url` (string)
2. `performances[].series` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null)

**Example response** (illustrative, fields change as data updates)

```json
{
  "performances": [
    {
      "id": 13210,
      "name": "初音ミクシンフォニー 2027 featuring 39ch 東京",
      "nameJa": "初音ミクシンフォニー 2027 featuring 39ch 東京",
      "nameEn": "Hatsune Miku Symphony 2027 featuring 39ch Tokyo",
      "nameZh": "初音未来交响乐 2027 featuring 39ch 东京",
      "series": {
        "id": 256,
        "name": "初音ミクシンフォニー",
        "nameEn": "Hatsune Miku Symphony",
        "nameZh": "初音未来交响乐"
      },
      "seriesNumber": 2027,
      "seriesSuffix": null,
      "venue": "東京オペラシティ コンサートホール",
      "venueEn": "Tokyo Opera City Concert Hall",
      "countryCode": "JP",
      "startDate": "2027-04-10",
      "endDate": null,
      "showtimeLocal": null,
      "timezone": null,
      "role": "show",
      "broadcast": false,
      "showCount": 1,
      "hasSetlist": false,
      "status": null,
      "sourceUrl": "https://vocadb.net/E/13210",
      "url": "https://mcs.rjiazhen.top/tours/hatsune-miku-symphony-2027#p-13210"
    }
  ]
}
```

### `GET /api/v1/performances/{id}.json`

```http
GET https://mcs.rjiazhen.top/api/v1/performances/7215.json
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `id (path)` | integer | required | Catalogue identifier from the list response. min -9007199254740991, max 9007199254740991 | `7215` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `id` | number | required | The 演出 id. |
| `name` | string | required | The 演出 name in all four name fields. |
| `nameJa` | string or null | required |  |
| `nameEn` | string or null | required |  |
| `nameZh` | string or null | required |  |
| `series` | object | required | The series with `id`, `name`, `nameEn`, and `nameZh`. |
| `seriesNumber` | number or null | required |  |
| `seriesSuffix` | string or null | required |  |
| `venue` | string or null | required | The venue with `venueEn`. |
| `venueEn` | string or null | required |  |
| `countryCode` | string or null | required |  |
| `startDate` | string or null | required |  |
| `endDate` | string or null | required |  |
| `showtimeLocal` | string or null | required |  |
| `timezone` | string or null | required |  |
| `role` | string | required |  |
| `broadcast` | boolean | required |  |
| `showCount` | number | required | How many 場次 the 演出 has. |
| `hasSetlist` | boolean | required | Whether the catalogue holds a setlist for it. |
| `status` | string or null | required |  |
| `sourceUrl` | string or null | required |  |
| `url` | string | required | The 演出 page on this site. |
| `setlist` | object or null | required | Attribution: `sourceKind`, `change`, `status`, `resolution`, `pendingReview`, `conflict`, `pageNote`. |
| `albumFallback` | object or null | required | Set when the list is a Blu-ray/CD/DVD tracklist instead of the event's own. |
| `shows` | array of object | required | One 場次 each, with `showKey`, `date`, `half`, `label`, `itemCount`, `uncertain`, `reasons`, and `items[]`. |
| `sources` | array of object | required | Where the list came from, with `url`, `title`, `accessedAt`, `confidence`, and `note`. |
| `links` | array of object | required | Other pages of the same 演出. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `series` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null)
2. `setlist` — `sourceKind` (string), `change` (string), `status` (string), `resolution` (string), `pendingReview` (boolean), `conflict` (boolean), `pageNote` (string or null)
3. `albumFallback` — `albumId` (number), `albumName` (string), `albumUrl` (string), `medium` (string), `notice` (string)
4. `shows[]` — `showKey` (string), `date` (string or null), `half` (string or null), `programmeId` (string or null), `showtimeLocal` (string or null), `label` (string), `itemCount` (number), `uncertain` (boolean), `reasons` (array of string), `items` (array of object)
5. `shows[].items[]` — `position` (number), `evidence` (string), `notes` (string or null), `encore` (number) — 0 for the main programme, then the encore number, `liveVocals?` (array of string), `medleyPart?` (object), `songId` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `performedTitle?` (string)
6. `shows[].items[].medleyPart` — `id` (number), `number` (string), `position` (number)
7. `shows[].items[]` — `position` (number), `evidence` (string), `notes` (string or null), `encore` (number) — 0 for the main programme, then the encore number, `liveVocals?` (array of string), `medleyPart?` (object), `medleyId` (number or null), `medleyName` (string or null), `songIds` (array of number), `songs` (array of object)
8. `shows[].items[].medleyPart` — `id` (number), `number` (string), `position` (number)
9. `shows[].items[].songs[]` — `songId` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null)
10. `sources[]` — `url` (string), `title` (string or null), `accessedAt` (string), `confidence` (string), `note` (string or null), `conflict` (boolean)
11. `links[]` — `url` (string), `description` (string)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `404` | No 演出 has that id. | Resolve the id with `performances.json`, `series/{id}.json`, `tours/{id}.json`, or a song's `performances[]`. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "id": 7215,
  "name": "初音ミク「マジカルミライ 2024」in TOKYO",
  "nameJa": "初音ミク「マジカルミライ 2024」in TOKYO",
  "nameEn": "Magical Mirai 2024 in Tokyo",
  "nameZh": "魔法未来 2024 东京",
  "series": {
    "id": 81,
    "name": "初音ミク「マジカルミライ」",
    "nameEn": "Magical Mirai",
    "nameZh": "魔法未来"
  },
  "seriesNumber": 2024,
  "seriesSuffix": null,
  "venue": "幕張メッセ",
  "venueEn": "Makuhari Messe",
  "countryCode": "JP",
  "startDate": "2024-08-30",
  "endDate": "2024-09-01",
  "showtimeLocal": null,
  "timezone": null,
  "role": "show",
  "broadcast": false,
  "showCount": 6,
  "hasSetlist": true,
  "status": null,
  "sourceUrl": "https://vocadb.net/E/7215",
  "url": "https://mcs.rjiazhen.top/tours/magical-mirai-2024#p-7215",
  "setlist": {
    "sourceKind": "wiki",
    "change": "curated",
    "status": "complete",
    "resolution": "external",
    "pendingReview": false,
    "conflict": false,
    "pageNote": null
  },
  "albumFallback": null,
  "shows": [
    {
      "showKey": "7215:2024-08-30:day",
      "date": "2024-08-30",
      "half": "day",
      "programmeId": null,
      "showtimeLocal": null,
      "label": "2024-08-30 日场",
      "itemCount": 24,
      "uncertain": false,
      "reasons": [],
      "items": []
    }
  ],
  "sources": [
    {
      "url": "https://magicalmirai.com/2024/tokyo_ticket.html",
      "title": "マジカルミライ 2024 TOKYO チケット",
      "accessedAt": "2026-11-05",
      "confidence": "high",
      "note": null,
      "conflict": false
    }
  ],
  "links": [
    {
      "url": "https://magicalmirai.com/2024/tokyo_ticket_en.html",
      "description": "Website (EN)"
    }
  ]
}
```

### `GET /api/v1/setlist?id={performanceId}&show={index|key|all}&limit=40&format=tuple`

```http
GET https://mcs.rjiazhen.top/api/v1/setlist?id=7215&show=1&limit=40&format=tuple
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `id` | string | required | 演出 id from performances.json. `^\d+$` | `7215` |
| `show` | string | omitted | 1-based 場次 index, show key or all. Omit to list shows without songs. min length 1 | `1` |
| `limit` | string | 100 | Songs per selected show, capped at 200. `^0*[1-9]\d*$` | `40` |
| `format` | tuple / object | tuple | Tuple rows follow itemFields. Object rows use named fields. | `object` |
| `notes` | string | true | 0 or false drops wiki notes from each row. | `0` |
| `include` | string | omitted | Comma-separated performance and shows sections. Omit to keep both. | `shows` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `performanceId` | number | required | The requested 演出 id. |
| `performance` | object | optional | 演出 summary, omitted when performance is excluded. |
| `showsTotal` | number | optional | Number of 場次, omitted together with shows. |
| `itemFields` | array of string | required | Column order for tuple items. |
| `shows` | array of object | optional | One row per 場次 with items only for selected shows. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `performance` — `name` (string), `nameEn` (string or null), `nameZh` (string or null), `venue` (string), `startDate` (string or null), `endDate` (string or null), `url` (string)
2. `shows[]` — `key` (string), `label` (string), `date` (string or null), `itemCount` (number), `truncated?` (boolean), `items?` (array of object or [number, string, string or null] or [number, string, string or null, string or null])
3. `shows[].items[]` — `position` (number), `name` (string), `nameZh` (string or null), `notes?` (string or null)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | Invalid id, show, limit, format or include. | Check performances.json and shows[].key, then verify the query options. |
| `404` | No 演出 has that id. | Resolve the id with performances.json. |
| `503` | Setlist data unavailable. | Retry later. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "performanceId": 1584,
  "showsTotal": 1,
  "itemFields": [
    "position",
    "name",
    "nameZh",
    "notes"
  ],
  "shows": [
    {
      "key": "1584:2017-12-16",
      "label": "2017-12-16",
      "date": "2017-12-16",
      "itemCount": 27,
      "truncated": true,
      "items": [
        [
          1,
          "千本桜",
          "千本樱",
          null
        ]
      ]
    }
  ]
}
```

- `performances.json` is a flat index of every 演出, newest first — the fastest way to turn "2024 Tokyo show" into an id.
- Names are already localized. The 演出 carries `name` / `nameJa` / `nameEn` / `nameZh` (the translated ones also replace the series label and checked place names), `series` carries `name` / `nameEn` / `nameZh`, `venue` carries `venueEn`, and every setlist item and medley part carries all four song titles. Read the field for the user's language instead of translating the catalog Japanese.
- `shows[].label` is Chinese (`2023-08-11 日场`). Answering in another language, write the date plus `half` (`morning` → morning, `day` → matinee, `night` → evening) yourself instead of quoting the label.
- Each object in `shows` is exactly one 場次. A three-day run normally has three; a day with a daytime and a night-time show has two.
- `items` is already in printed order. Medley rows use `medleyId`, `medleyName`, and `songs` instead of `songId`; list the medley as one item unless the user asks for its parts. `medleyName` is catalog text, while each entry in `songs` still carries its own localized titles.
- `items[].encore` marks the encore: `0` in the main programme, `1` in the first encore, `2` in the second. The encore marker is not a song remark, so it lives in this field instead of `notes`.
- **场替 (slot substitutions) live across `shows[]`, not in a separate field.** Compare items by `position` across every 場次 of the same 演出. When two or more different songs (or medleys) occupy the same `position` on different 場次, those songs are 场替 of one slot — the same printed 序号, different nights. Songs that appear in every 場次 at the same position are fixed programme rows, not 场替.
- `albumFallback` is non-null when the setlist is a Blu-ray/CD/DVD tracklist instead of the event's own list. Use its `notice` text and `albumUrl`, and never present it as an upstream event setlist.
- `setlist.status`, `resolution`, `pendingReview`, `shows[].uncertain`, and `shows[].reasons` carry the attribution quality. State them when they are not clean.
- `broadcast: true` marks a livestream / online / VR 演出; `status` is only set for a hand-checked outcome such as `cancelled` or `upcoming`.
- Every 演出 with a recorded setlist is counted: per-場次 rows come from whichever source recorded the list, including 演出 whose only list is a transcribed wiki table with no upstream VocaDB entry. `hasSetlist` and the counts agree.
- `performances/{id}.json` always returns every 場次 with every song, which is expensive when only one is needed. `GET /api/v1/setlist` serves the same recorded data for one 演出, trimmed by parameters.
- The compact endpoint's `include` names the sections to return — `performance` (the 演出 summary) and `shows` (the 場次 rows). A section left out is absent from the response, not emptied, so `include=shows` still says which 演出 it answered for through `performanceId`.
- Rows keep printed order, and the tuple's `nameZh` / `notes` may be `null`.
- `itemFields` states the tuple order, so never guess it: read the field for the caller's language from the tuple positions it names.
- Songs only — medley rows are expanded into their parts exactly as in the detail file.
- Use the detail file when you need `sources`, `setlist` attribution, `albumFallback`, or `shows[].uncertain` / `reasons`; the compact endpoint returns the performance summary, the show labels, and the songs.

## How to answer with it

**"Give me the setlist for show / performance X."**

1. Find the id in `performances.json`, `series/{id}.json`, or a song's `performances[]`.
2. `GET /api/v1/setlist?id={id}` first: it lists the 場次 without songs and is much smaller than the detail file. Then `GET /api/v1/setlist?id={id}&show={n}` for the night you need.
3. Use `GET /api/v1/performances/{id}.json` instead when the answer needs `sources`, the setlist attribution, `albumFallback`, or per-場次 `uncertain` / `reasons`.
4. List each `shows[]` entry separately; that is the real 場次-level setlist. Keep printed order.
5. Clarify 演出 vs 場次 when the user says "show": a 演出 can contain several 場次, so name which 場次 each list belongs to.
6. **Always surface 场替 when any exist.** Before writing the list, scan every `position` across `shows[]`. For each position that holds more than one song or medley, mark the substitution in the answer — do not print only one night's song as if the whole run shared it, and do not leave the reader to notice the difference themselves.
7. Link the 演出 with the payload `url` (tour detail deep-link `/tours/{tourId}#p-{performanceId}`). Legacy `/shows/{id}` redirects there.

### How to write 场替

Put the alternate title in parentheses right after the song (or medley) name. Prefer the short form the user already understands:

| Answer language | Pattern | Example |
| --- | --- | --- |
| Chinese | `曲名（场替：另一曲）` | `爱之诗（场替：只做喜欢的事就好）` |
| English | `Song (rotation: Other Song)` | `Ai no Uta (rotation: Suki na Koto dake Yattereba Ii)` |
| Japanese | `曲名（場替：もう一曲）` | `愛の詩（場替：好きなことだけしてればいい）` |

Rules:

- **One slot, several alternatives.** Name one song first, then put every other song at that `position` inside the parentheses, separated by `、` / `,` / `、` as fits the language. Example: `爱之诗（场替：只做喜欢的事就好）`. Do not invent a third title that no 場次 played at that position.
- **Merged / "the setlist of this 演出" answers.** Prefer one programme line per printed slot. Fixed songs stay plain; every 场替 slot uses the parenthesis form above. Optionally add which 場次 played which alternative when the user cares about nights (`爱之诗（场替：只做喜欢的事就好；8/30、9/1 爱之诗 / 8/31 只做喜欢的事就好）`), but the parenthesis mark itself is mandatory whenever 场替 exist.
- **Single-場次 answers.** Still mark a song that is part of a 场替 slot: list that 場次's song, then put the other nights' song(s) in the parentheses so the reader knows it was not a fixed number. Example when answering only the 8/30 matinee: `爱之诗（场替：只做喜欢的事就好）`.
- **No 场替 → no mark.** Do not attach empty `（场替）` notes, and do not call a medley's internal parts 场替.
- Titles still come from `nameZh` / `nameEn` / `nameJa` for the answer language; the parenthesis only adds the alternate song name(s), never an id or a field name.

**"Which night played this song?"** — a song that appears in some but not all `shows[]` is a 场替 / replacement; say which 場次 had it and which did not instead of implying the whole run played it. When the same `position` holds a different song on the other nights, name that alternate with the parenthesis form above.

## Common mistakes

- Presenting a setlist as the event's own when `albumFallback` is non-null.
- Claiming a setlist exists when `hasSetlist` is false or `shows` is empty; say the catalogue has no record of that list.
- Dropping `uncertain` / `approximate` flags or the `reasons` behind them.
- Listing only one 場次's song at a 场替 slot without the parenthesis alternate, or implying every night shared that song.
- Counting `items` to produce a different "total songs performed" number than the API reports.

## Live setlist credits

In performance details, shows[].items[].medleyPart groups individually credited songs. Its id identifies the group, number is the printed programme number (including E1), and position starts at 1 inside each group. Count each song row once.

On /api/v1/performances/{id}.json, shows[].items[].liveVocals lists confirmed singers for that rendition. An empty array means instrumental. An omitted field means unverified. Never infer live singers from the recording credits. The compact setlist endpoint omits this field. Use shows[].showtimeLocal (HH:MM) with the performance timezone. A performance with multiple start times has a null summary showtimeLocal.

On /api/v1/performances/{id}.json, shows[].items[].encore marks the encore: 0 in the main programme, 1 in the first encore, 2 in the second. The encore is not a song remark, so it never appears in `notes`.
