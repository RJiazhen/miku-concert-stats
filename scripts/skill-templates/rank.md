Base URL: `{{origin}}`

`count` in the response is the number of matching songs; the `songs` array holds at most `limit`.

{{content}}

- `series` cannot be combined with `yearFrom` / `yearTo`; request one filter at a time.
- `character` and `producer` only filter which songs appear; they never change a song's count.
- `includeMedleyComponents` is accepted for parity but changes nothing today: the catalogue records no unsplit medley, and medley rows are already expanded into their parts.
- `count` is the count under the requested filter. `showCount` / `eventCount` are the same filtered numbers; use `count` for the requested mode.
- Rows with a count of 0 never enter the ranking.
- Every row carries `name` / `nameJa` / `nameEn` / `nameZh`, so the top songs can be printed in the user's language without translating them. `characters` stays canonical: map the names through `filters.json` → `characters[]` (`nameZh` / `nameEn`) before writing them. The `character=` filter also takes the canonical `name`.

## How to answer with it

**"What were the top songs in a series / year / for a character or producer?"**

- `GET {{path:rank}}?mode=show&series=<id>&limit=...`, using `yearFrom` / `yearTo`, `character`, or `producer` as needed.
- Resolve the series id with `series.json` or `filters.json` and the character / producer names with `filters.json`; never guess them.
- Never mix `series` with year bounds in one request — issue two requests if the user asks for both.
- Report the mode and the filters, because the same song legitimately has a different number under `show` and `event`.
- When the ranking is meant as "the most popular songs" rather than an exhaustive list, say how many songs matched (`count`) versus how many you printed.

## Common mistakes

- Reading `count` (number of matching songs) as a song's performance count; each row also has its own `count`.
- Filtering by a producer and then claiming the ranking is of all songs the producer wrote — it only ranks songs recorded in this catalogue's setlists.
- Leaving `includeBroadcast` on when comparing against a page that excludes livestreams (the ranking page excludes them by default).
