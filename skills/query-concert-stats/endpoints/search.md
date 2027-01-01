---
name: query-concert-stats-search
description: "Valid series ids, character names, producer names, and the catalogue year range. Songs, producers, and series matching a name; `type` narrows it, `limit` bounds it"
---

# Search

Base URL: `https://mcs.rjiazhen.top`

Valid series ids, character names, producer names, and the catalogue year range. Read it before building a filtered request, and never guess a series id, character name, or producer name.

Encode `q` before sending it. Raw Japanese or Chinese in the query string gets **400 with an empty body** from the CDN, before this endpoint runs — that is an encoding failure, not "no match". Use `?q=%E3%83%A1%E3%83%AB%E3%83%88`, `curl -G --data-urlencode 'q=メルト' https://mcs.rjiazhen.top/api/v1/search`, or an ASCII title (`?q=Melt`; the encoded Chinese title works the same way). The row that comes back tells you which title matched through `name` / `nameEn` / `nameZh`.

## Request

### `GET /api/v1/filters.json`

```http
GET https://mcs.rjiazhen.top/api/v1/filters.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `series` | array of object | required | One row per series with `id`, `name`, `nameEn`, `nameZh`, `performanceCount`, `showCount`. |
| `characters` | array of object | required | One row per character with the canonical `name` (the `character=` filter value) plus `nameZh` and `nameEn`. |
| `producers` | array of object | required | One row per producer with `id`, `name`, `roles`, `songCount`. |
| `yearFrom` | number | required | First year the catalogue records. |
| `yearTo` | number | required | Last year the catalogue records. |
| `modes` | array of string | required | The counting modes a filter accepts. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `series[]` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null), `performanceCount` (number), `showCount` (number)
2. `characters[]` — `name` (string), `nameZh` (string or null), `nameEn` (string or null), `count` (number)
3. `producers[]` — `id` (string), `name` (string), `roles` (array of string), `songCount` (number)

**Example response** (illustrative, fields change as data updates)

```json
{
  "series": [
    {
      "id": 81,
      "name": "初音ミク「マジカルミライ」",
      "nameEn": "Magical Mirai",
      "nameZh": "魔法未来",
      "performanceCount": 28,
      "showCount": 133
    }
  ],
  "characters": [
    {
      "name": "初音ミク",
      "nameZh": "初音未来",
      "nameEn": "Hatsune Miku",
      "count": 385
    }
  ],
  "producers": [
    {
      "id": "a45",
      "name": "DECO*27",
      "roles": [],
      "songCount": 37
    }
  ],
  "yearFrom": 2009,
  "yearTo": 2027,
  "modes": [
    "show"
  ]
}
```

### `GET /api/v1/search?q={title}`

```http
GET https://mcs.rjiazhen.top/api/v1/search?q=Melt
```

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `q` | string | required | Text to look for, 1 to 80 characters. min length 1, max length 80 | `Melt` |
| `type` | all / songs / producers / series / song / producer | all | Which kinds to search: `all`, `songs`, `producers`, `series`. The singular `song` and `producer` are accepted as aliases. | `songs` |
| `limit` | string or array of string | 10 | Rows kept per kind. A larger value is clamped to the maximum. Invalid limits use the default. Maximum 25. | `25` |

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `query` | string | required | The trimmed query as it was received. |
| `type` | all / songs / producers / series | required | The kind that was searched, in its canonical spelling. |
| `counts` | object | required | How many songs, producers, and series matched, before the limit. |
| `songs` | array of object | required | Song rows with the four title fields, `characters`, `producers`, `showCount`, `eventCount`, `firstYear`, and `url`. |
| `producers` | array of object | required | Producer rows with `id`, `name`, `roles`, `songCount`, and `url`. |
| `series` | array of object | required | Series rows with `id`, `name`, `nameEn`, `nameZh`, `showCount`, and `url`. |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `counts` — `songs` (number), `producers` (number), `series` (number)
2. `songs[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `nameZhAliases` (array of string), `aliases` (array of string), `producer` (string or null), `approximate` (boolean), `url` (string), `characters` (array of string), `producers` (array of string), `showCount` (number), `eventCount` (number), `firstYear` (number or null)
3. `producers[]` — `id` (string), `name` (string), `roles` (array of string), `songCount` (number), `url` (string)
4. `series[]` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null), `performanceCount` (number), `showCount` (number), `url` (string)

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | `q` is empty or longer than 80 characters, or `type` is not a known kind. | Send a shorter query, or one of `all` / `songs` / `producers` / `series`. |

**Example response** (illustrative, fields change as data updates)

```json
{
  "query": "1",
  "type": "all",
  "counts": {
    "songs": 9,
    "producers": 3,
    "series": 1
  },
  "songs": [
    {
      "id": 8246,
      "name": "1/6 -out of the gravity-",
      "nameJa": null,
      "nameEn": "1/6 -out of the gravity-",
      "nameZh": "六分之一",
      "nameZhAliases": [],
      "aliases": [],
      "producer": "ぼーかりおどP",
      "approximate": false,
      "url": "https://mcs.rjiazhen.top/songs/8246",
      "characters": [],
      "producers": [],
      "showCount": 47,
      "eventCount": 11,
      "firstYear": 2010
    }
  ],
  "producers": [
    {
      "id": "a126",
      "name": "19's Sound Factory",
      "roles": [],
      "songCount": 1,
      "url": "https://mcs.rjiazhen.top/producers/19's%20Sound%20Factory"
    }
  ],
  "series": [
    {
      "id": 900000007,
      "name": "初音ミク×TOUCH！WOWOW2014 スペシャルライブ",
      "nameEn": "Hatsune Miku × TOUCH! WOWOW 2014 Special Live",
      "nameZh": "初音未来×TOUCH！WOWOW2014 特别演唱会",
      "performanceCount": 1,
      "showCount": 1,
      "url": "https://mcs.rjiazhen.top/series/900000007"
    }
  ]
}
```

- `series[]` rows carry `name` / `nameEn` / `nameZh`, so the Chinese or English series name maps back to its id.
- `characters[]` rows carry the canonical `name` (the `character=` filter value) with `nameZh` and `nameEn` beside it. Rank and timeline rows keep the canonical name, so map them through this list before printing a character in the reader's language.
- The filter values themselves stay canonical: `series=` takes the id, `character=` and `producer=` take `name`, never `nameZh` / `nameEn`.
- Song titles match the original, Japanese, English, and Chinese names, plus the recorded Chinese and alternate titles (`data/song-aliases.json`); producers and series match their name as a case-insensitive substring, and a series also matches `nameEn` / `nameZh`, so 魔法未来 and Magical Mirai find the same row.
- Songs are ordered exact title first, then prefix, then substring; popularity breaks ties. If several different songs match and none is an exact title match, name the candidates and ask which one the user means.
- Search matches `nameZh` and the Chinese aliases recorded for it, but every response carries only the canonical `nameZh` — read that field for the title you show. When it is `null`, use the front-door fallback: `nameEn` if the Japanese title is katakana-only, else `nameJa` / `name` (秘密警察 stays kanji, ステラ → Stella, `Tell Your World` stays as-is). Traditional-character spellings and translations nobody has recorded are not indexed: when such a query returns no song, retry once with the primary Chinese title or the original/Japanese name before telling the user the catalogue has no record of it.
- Ids follow VocaDB where a matching entry exists, but a local entry can carry a reserved id instead, so never assume an id is valid on VocaDB. Series ids of `900000000` and above are local placeholders for one-off lives with no VocaDB series (ミクFES, 夏祭初音鑑, GALAXY LIVE, …); songs and 演出 can likewise use a local id when VocaDB has no entry.
- Never build an id yourself; take it from `search`, `filters.json`, or a payload you already received, and never print an id in prose. An id may appear only inside a link target.

## How to answer with it

1. Search once with the name the user gave you. If they used a Chinese alias, search that wording first; the API already indexes registered aliases.
2. When two plausible songs come back, name both (in the user's language) and ask which one they mean instead of picking silently.
3. When nothing matches and the wording may be traditional characters, an unrecorded translation, or an English rendering, retry once with the original/Japanese title or `type=songs`.
4. Still nothing: say the catalogue has no record of it, then answer what you can from other sources, marked as outside the catalogue.

## Common mistakes

- Sending raw Japanese or Chinese in `q`; the CDN rejects the URI with an empty `400` before the search code sees the query. Encode it or search `nameEn` / `nameZh`.
- Reading that empty `400` as "no such song" and switching to a web search. It is an encoding failure; retry encoded once before concluding anything.
- Reporting a search result count as "how many times it was performed" — `counts.songs` is the number of matching songs.
- Using a Chinese alias as the answer title. Show `nameZh` and add the alias once in parentheses at most.
- Retrying the same query many times in different languages. One retry is enough.
