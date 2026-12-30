---
name: query-concert-stats-rank
description: Rank the most performed songs with GET /api/v1/rank, filtered by series, year range, character, or producer, in 按场次 or 按演出 mode. Use for "top songs of 魔法未来", "most played songs of 2024", "what does 初音ミク sing most", or any ranking / leaderboard question.
---

# Song ranking

Base URL: `https://mcs.rjiazhen.top`

Most performed songs, with the same filters as the site's ranking page.

```json
{
  "mode": "show",
  "series": [81],
  "character": [],
  "producer": [],
  "includeBroadcast": false,
  "sort": "count",
  "order": "desc",
  "count": 235,
  "songs": [
    { "id": 89726, "name": "Hand in Hand", "nameJa": "Hand in Hand", "nameEn": "Hand in Hand", "nameZh": "Hand in Hand", "count": 25, "showCount": 25, "eventCount": 9, "characters": ["初音ミク"], "producers": ["kz"], "url": "..." }
  ]
}
```

`count` in the response is the number of matching songs; the `songs` array holds at most `limit`.

<!-- generated:requests:start -->
## Request

### `GET /api/v1/rank?mode=show&limit=20`

| Parameter | Type | Default | Meaning | Example |
| --- | --- | --- | --- | --- |
| `mode` | string | `show` | `show` counts every 場次, `event` counts every 演出 at most once. | `event` |
| `series` | string | all | Comma-separated series ids. Cannot be combined with the year bounds. | `81,82` |
| `yearFrom` | number | open | Four-digit first calendar year. | `2015` |
| `yearTo` | number | open | Four-digit last calendar year. | `2025` |
| `character` | string | all | Comma-separated canonical character names, as in `filters.json`. | `初音ミク,KAITO` |
| `producer` | string | all | Comma-separated producer names, as in `filters.json`. | `kz` |
| `includeBroadcast` | boolean | off | `1` counts livestream / online / VR 演出 as well. | `1` |
| `includeMedleyComponents` | boolean | off | Accepted for parity; it changes nothing today. | `1` |
| `sort` | string | `count` | `count` / `show` / `event` / `firstYear` / `lastYear` / `id` / `name`. | `firstYear` |
| `order` | string | `desc` | `asc` or `desc`. | `asc` |
| `limit` | number | `20` (maximum `100`) | Rows in the page. A larger value is clamped to the maximum. | `50` |
| `include` | string | both row sections | Names the row sections to keep: `characters`, `producers`. Omitted keeps both; naming one leaves the other out of every row. | `characters` |
| `offset` | number | `0` | Rows skipped before the page starts, so a caller can walk a long ranking without asking for a bigger page. | `20` |

**Response fields**

| Field | Meaning |
| --- | --- |
| `mode` | The counting mode the numbers use. |
| `series` | The series filter as ids, or `null`. |
| `character` | The character filter as canonical names. |
| `producer` | The producer filter as names. |
| `includeBroadcast` | Whether broadcast 演出 were counted. |
| `sort` | The sort column. |
| `order` | The sort direction. |
| `limit` | The page size that was used. |
| `offset` | How many rows were skipped before the page. |
| `count` | How many songs matched the filter, before the page. |
| `songs[]` | One row per song with the four title fields, `count`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `characters`, `producers`, and `url`. |

**Errors**

| Status | Cause | What to do |
| --- | --- | --- |
| `400` | `series` is combined with `yearFrom` / `yearTo`, the year bounds run backwards, or a value is not a valid mode, sort, order, series id, or year. | Send one filter at a time and check the value against the table above. |

<!-- generated:requests:end -->

<!-- generated:notes:start -->
- `series` cannot be combined with `yearFrom` / `yearTo`; request one filter at a time.
- `character` and `producer` only filter which songs appear; they never change a song's count.
- `includeMedleyComponents` is accepted for parity but changes nothing today: the catalogue records no unsplit medley, and medley rows are already expanded into their parts.
- `include` names the row sections to keep. Its default differs from the timeline's: here every row carries both `characters` and `producers` unless the parameter says otherwise, while `timeline` returns every cut.
- `count` is the count under the requested filter. `showCount` / `eventCount` are the same filtered numbers; use `count` for the requested mode.
- Rows with a count of 0 never enter the ranking.
- Every row carries `name` / `nameJa` / `nameEn` / `nameZh`, so the top songs can be printed in the user's language without translating them. `characters` stays canonical: map the names through `filters.json` → `characters[]` (`nameZh` / `nameEn`) before writing them. The `character=` filter also takes the canonical `name`.
<!-- generated:notes:end -->

<!-- generated:answer:start -->
## How to answer with it

**"What were the top songs in a series / year / for a character or producer?"**

- `GET /api/v1/rank?mode=show&series=<id>&limit=...`, using `yearFrom` / `yearTo`, `character`, or `producer` as needed.
- Resolve the series id with `series.json` or `filters.json` and the character / producer names with `filters.json`; never guess them.
- Never mix `series` with year bounds in one request — issue two requests if the user asks for both.
- Report the mode and the filters, because the same song legitimately has a different number under `show` and `event`.
- When the ranking is meant as "the most popular songs" rather than an exhaustive list, say how many songs matched (`count`) versus how many you printed.
<!-- generated:answer:end -->

<!-- generated:mistakes:start -->
## Common mistakes

- Reading `count` (number of matching songs) as a song's performance count; each row also has its own `count`.
- Filtering by a producer and then claiming the ranking is of all songs the producer wrote — it only ranks songs recorded in this catalogue's setlists.
- Leaving `includeBroadcast` on when comparing against a page that excludes livestreams (the ranking page excludes them by default).
<!-- generated:mistakes:end -->
