---
name: query-concert-stats-index
description: Read the machine-readable table of contents of the public JSON API with GET /api/v1/index.json: catalogue counts, counting modes, supported filters, name fields, and every endpoint path. Use it first when an agent does not know which endpoint answers a question.
---

# Index

Base URL: `https://mcs.rjiazhen.top`

`GET /api/v1/index.json` is a machine-readable table of contents: the catalogue counts, the two counting modes, the filter each site filter is passed with, the name fields of every payload, and the path of every endpoint. It does not list itself.

<!-- generated:requests:start -->
## Request

### `GET /api/v1/index.json`

**Response fields**

| Field | Meaning |
| --- | --- |
| `site` | Site name in Chinese. |
| `baseUrl` | Absolute origin every link in the payloads points at. |
| `generatedAt` | When the API build ran. |
| `catalogVersion` | Content hash of the catalogue the payloads were built from. |
| `counts` | Number of series, tours, 演出, songs, setlist 場次, producers, and cities. |
| `modes` | The two counting modes in Chinese, so a reader can label a number. |
| `filters` | The query parameter each site filter is passed with. |
| `names` | Which field carries which language, and the fallback order for a missing translation. |
| `endpoints` | Every request path of the public API. |

<!-- generated:requests:end -->

<!-- generated:notes:start -->
- The index does not list itself under `endpoints`; this file is the one place that documents it.
- Every field changes with each data update, so quote the live response rather than a stored copy.
<!-- generated:notes:end -->

<!-- generated:answer:start -->
## How to answer with it

- Read `endpoints` to pick the path, then read the matching reference file for its parameters.
- Read `modes` to label a number as 按场次 or 按演出, and `names` to pick the field of the reader's language.
<!-- generated:answer:end -->

<!-- generated:mistakes:start -->
## Common mistakes

- Treating the index as catalogue data; it is a table of contents, not an answer.
- Storing a copy of the index and quoting its counts later; the counts move with every data update.
<!-- generated:mistakes:end -->
