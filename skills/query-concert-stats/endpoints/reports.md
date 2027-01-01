---
name: query-concert-stats-reports
description: "Data-quality report (missing PVs, album fallbacks, doubts). Setlist difference report by series year"
---

# Reports

Base URL: `https://mcs.rjiazhen.top`

Two reports describe the catalogue itself: what is missing or doubtful, and how two setlists of the same series year differ.

## Request

### `GET /api/v1/reports/quality.json`

```http
GET https://mcs.rjiazhen.top/api/v1/reports/quality.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `generatedAt` | string | required |  |
| `catalogVersion` | string | required |  |
| `summary` | object | required | Counts of every gap the report lists. |
| `songsWithoutVideo` | array of object | required | Songs with no PV record. |
| `incompletePerformances` | array of object | required | 演出 with no setlist or no date. |
| `albumFallbackPerformances` | array of object | required | 演出 whose setlist is a release tracklist. |
| `listsWithoutAnnouncement` | array of object | required |  |
| `uncertainLines` | object | required | Setlist lines whose 場次 attribution is still open, with samples. |
| `mismatchedShows` | array of object | required | 場次 whose attribution disagrees with the schedule. |
| `duplicateCandidates` | array of object | required | Songs whose titles look like duplicates. |
| `medleyQuarantine` | array of object | required |  |
| `pendingReview` | array of object | required | 演出 whose setlist attribution is still open. |
| `note` | string or null | required |  |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `summary` — `songs` (number), `performances` (number), `songLists` (number), `videos` (number), `mergedVariants` (number), `mergedSetlistGroups` (number), `songsWithoutVideo` (number), `incompletePerformances` (number), `albumFallbackPerformances` (number), `uncertainLines` (number), `duplicateCandidates` (number), `pendingReview` (number)
2. `songsWithoutVideo[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null), `url` (string)
3. `incompletePerformances[]` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null), `seriesId` (number), `url` (string), `reason` (string)
4. `albumFallbackPerformances[]` — `id` (number), `name` (string), `nameEn` (string or null), `nameZh` (string or null), `seriesId` (number), `url` (string), `albumId` (number), `albumName` (string), `albumUrl` (string), `medium` (string), `notice` (string)
5. `listsWithoutAnnouncement[]` — `id` (number), `name` (string)
6. `uncertainLines` — `count` (number), `samples` (array of object)
7. `uncertainLines.samples[]` — `songListId` (number), `position` (number), `notes` (string or null), `performanceIds` (array of number), `reasons` (array of string)
8. `mismatchedShows[]` — `performanceId` (number), `songListId` (number), `count` (number), `expected` (number), `reasons` (array of string), `name` (string), `nameEn` (string or null), `nameZh` (string or null)
9. `duplicateCandidates[]` — `key` (string), `songs` (array of object)
10. `duplicateCandidates[].songs[]` — `id` (number), `name` (string)
11. `medleyQuarantine[]` — `songListId` (number), `position` (number), `listedSongId` (number), `reason` (string)
12. `pendingReview[]` — `performanceId` (number), `name` (string), `nameEn?` (string), `nameZh?` (string), `status` (string), `resolution` (string)

**Example response** (illustrative, fields change as data updates)

```json
{
  "generatedAt": "2027-01-01T01:16:09.999Z",
  "catalogVersion": "d7e8accd81ca6330",
  "summary": {
    "songs": 600,
    "performances": 240,
    "songLists": 80,
    "videos": 1737,
    "mergedVariants": 19,
    "mergedSetlistGroups": 22,
    "songsWithoutVideo": 118,
    "incompletePerformances": 18,
    "albumFallbackPerformances": 26,
    "uncertainLines": 151,
    "duplicateCandidates": 8,
    "pendingReview": 0
  },
  "songsWithoutVideo": [],
  "incompletePerformances": [],
  "albumFallbackPerformances": [],
  "listsWithoutAnnouncement": [],
  "uncertainLines": {
    "count": 151,
    "samples": []
  },
  "mismatchedShows": [],
  "duplicateCandidates": [],
  "medleyQuarantine": [],
  "pendingReview": [],
  "note": "缺失数据不会补造：songsWithoutVideo 只列 VocaDB 曲目，播放量快照为空时不估算。"
}
```

### `GET /api/v1/reports/setlist-differences.json`

```http
GET https://mcs.rjiazhen.top/api/v1/reports/setlist-differences.json
```

**Response fields**

| Field | Type | Presence | Meaning |
| --- | --- | --- | --- |
| `generatedAt` | string | required |  |
| `catalogVersion` | string | required |  |
| `summary` | object | required | How many pairs were compared and how many differ. |
| `pairCount` | number | required |  |
| `mergedPairCount` | number | required |  |
| `editions` | array of object | required | One entry per same-series-year pair, with `severity`, the LCS ratio, and the songs only one side performed. |
| `adjacentEditions` | array of object | required | The same comparison between consecutive series years, for reference only. |
| `note` | string or null | required |  |

**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)

1. `summary` — `segment-differs` (number), `count-differs` (number), `probably-different-program` (number), `order-only` (number), `identical` (number)
2. `editions[]` — `scope` (string), `seriesId` (number), `seriesName` (string), `seriesNumber` (number or null), `leftId` (number), `rightId` (number), `left` (object), `right` (object), `countDelta` (number), `shared` (number), `onlyLeft` (array of object), `onlyRight` (array of object), `lcsRatio` (number), `mainDelta` (number), `encoreDelta` (number), `daySpecificDelta` (number), `orderChanged` (boolean), `merged` (boolean), `severity` (string), `suggestion` (string)
3. `editions[].left` — `songListId` (number), `itemCount` (number), `uniqueSongs` (number), `notedCount` (number), `encoreStart` (number or null), `mainCount` (number), `encoreCount` (number), `daySpecific` (number)
4. `editions[].right` — `songListId` (number), `itemCount` (number), `uniqueSongs` (number), `notedCount` (number), `encoreStart` (number or null), `mainCount` (number), `encoreCount` (number), `daySpecific` (number)
5. `editions[].onlyLeft[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null)
6. `editions[].onlyRight[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null)
7. `adjacentEditions[]` — `scope` (string), `seriesId` (number), `seriesName` (string), `seriesNumber` (number or null), `leftId` (number), `rightId` (number), `left` (object), `right` (object), `countDelta` (number), `shared` (number), `onlyLeft` (array of object), `onlyRight` (array of object), `lcsRatio` (number), `mainDelta` (number), `encoreDelta` (number), `daySpecificDelta` (number), `orderChanged` (boolean), `merged` (boolean), `severity` (string), `suggestion` (string)
8. `adjacentEditions[].left` — `songListId` (number), `itemCount` (number), `uniqueSongs` (number), `notedCount` (number), `encoreStart` (number or null), `mainCount` (number), `encoreCount` (number), `daySpecific` (number)
9. `adjacentEditions[].right` — `songListId` (number), `itemCount` (number), `uniqueSongs` (number), `notedCount` (number), `encoreStart` (number or null), `mainCount` (number), `encoreCount` (number), `daySpecific` (number)
10. `adjacentEditions[].onlyLeft[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null)
11. `adjacentEditions[].onlyRight[]` — `id` (number), `name` (string), `nameJa` (string or null), `nameEn` (string or null), `nameZh` (string or null)

**Example response** (illustrative, fields change as data updates)

```json
{
  "generatedAt": "2027-01-01T01:16:09.999Z",
  "catalogVersion": "d7e8accd81ca6330",
  "summary": {
    "segment-differs": 6,
    "count-differs": 12,
    "probably-different-program": 63,
    "order-only": 0,
    "identical": 10
  },
  "pairCount": 33,
  "mergedPairCount": 17,
  "editions": [],
  "adjacentEditions": [],
  "note": "同一系列年度的歌单两两对比，分级见 summary；相邻系列年度只作参考。"
}
```

- `summary` counts, plus `songsWithoutVideo`, `incompletePerformances`, `albumFallbackPerformances`, `uncertainLines`, `mismatchedShows`, `duplicateCandidates`, `pendingReview`.
- Use it when the user asks "what data is missing or doubtful?"; do not call a gap an error on its own.
- `albumFallbackPerformances` lists 演出 whose setlist is a Blu-ray/CD/DVD tracklist; `incompletePerformances` lists 演出 with no setlist or no date; `uncertainLines` gives sample setlist lines whose 場次 attribution is open.
- Report gaps in plain words (「某场演出还没有歌单」), not with field names or file names.
- Every same-series-year pair of setlists, with `severity` (`identical` / `order-only` / `count-differs` / `segment-differs` / `probably-different-program`), the LCS ratio, and the songs only one side performed. `adjacentEditions` compares consecutive series years for reference only.

## How to answer with it

1. Pick the matching report and quote its counts.
2. Name the 演出 / song with the `name` fields in the payload — `nameEn` / `nameZh` when the user is not reading Japanese — and link their `url`; never print an id.
3. Do not turn "no snapshot" or "no setlist" into "does not exist", and do not treat `pendingReview` as "the number is wrong" — it means the attribution is still open.

## Common mistakes

- Presenting a quality gap as a data error.
- Printing the report's internal sample keys instead of plain descriptions.
- Using `adjacentEditions` as if the pairs were the same programme.
