/**
 * Registry of the public read-only JSON API.
 *
 * One entry per reference file under `skills/query-concert-stats/endpoints/`, each listing the
 * request paths it documents, their parameters, the response fields worth naming, the errors an
 * agent can hit, and the prose that explains the endpoint.
 *
 * `scripts/build-skill-docs.ts` renders the reference files from this registry, and
 * `scripts/build-api.ts` publishes the path list of `index.json` from it, so the skill, the
 * self-describing index, and the reference files cannot drift apart.
 *
 * Every default named here is the default the route really uses. Where a parameter means
 * different things on two endpoints, the endpoint says so in its own row.
 */

/** One query parameter of a public endpoint. */
export type ApiParam = {
  /** Parameter name as it appears in the query string. */
  name: string
  /** Value type in words. */
  type: string
  /** Documented default, or `required` when the caller must pass the parameter. */
  default: string
  /** What the parameter changes. */
  description: string
  /** One realistic value. */
  example: string
}

/** One response field worth naming. */
export type ApiField = {
  /** Field name as it appears in the JSON. */
  name: string
  /** What the field holds. */
  meaning: string
}

/** One error an agent can hit. */
export type ApiError = {
  /** HTTP status, or an empty string for a wrong-answer trap that is not a status code. */
  status: string
  /** Why the request fails. */
  cause: string
  /** What the agent should do instead. */
  fix: string
}

/** One published request path. */
export type ApiPath = {
  /** Key under `endpoints` in `index.json`. */
  key: string
  /** Request path with `{placeholders}`; published verbatim in `index.json`. */
  path: string
  /** One-line summary for the skill's endpoint table. */
  summary: string
  /** Whether `index.json` lists this path under `endpoints`. */
  published: boolean
  /** Query parameters, in the order a caller should read them. */
  params: ApiParam[]
  /** Response fields worth naming. */
  fields: ApiField[]
  /** Errors this path can answer with. */
  errors: ApiError[]
}

/** One reference file and the request paths it documents. */
export type ApiEndpoint = {
  /** Reference file name under `skills/query-concert-stats/endpoints/`. */
  reference: string
  /** Frontmatter `name` of the reference file. */
  skillName: string
  /** Frontmatter `description` of the reference file. */
  description: string
  /** Heading of the reference file. */
  title: string
  /** Paths this file documents. */
  paths: ApiPath[]
  /** Prose that explains the endpoint; rendered under the file's own headings. */
  notes: string[]
  /** The answer recipe; rendered under "How to answer with it". */
  answer: string[]
  /** The mistakes an agent makes here; rendered under "Common mistakes". */
  mistakes: string[]
}

/** Every public endpoint, in the order the skill's endpoint table lists them. */
export const API_ENDPOINTS: ApiEndpoint[] = [
  {
    reference: 'index.md',
    skillName: 'query-concert-stats-index',
    description:
      'Read the machine-readable table of contents of the public JSON API with GET /api/v1/index.json: catalogue counts, counting modes, supported filters, name fields, and every endpoint path. Use it first when an agent does not know which endpoint answers a question.',
    title: 'Index',
    paths: [
      {
        key: 'index',
        path: '/api/v1/index.json',
        summary: 'Machine-readable table of contents: counts, counting modes, filters, and every endpoint path',
        published: false,
        params: [],
        fields: [
          { name: 'site', meaning: 'Site name in Chinese.' },
          { name: 'baseUrl', meaning: 'Absolute origin every link in the payloads points at.' },
          { name: 'generatedAt', meaning: 'When the API build ran.' },
          { name: 'catalogVersion', meaning: 'Content hash of the catalogue the payloads were built from.' },
          { name: 'counts', meaning: 'Number of series, tours, 演出, songs, setlist 場次, producers, and cities.' },
          { name: 'modes', meaning: 'The two counting modes in Chinese, so a reader can label a number.' },
          { name: 'filters', meaning: 'The query parameter each site filter is passed with.' },
          { name: 'names', meaning: 'Which field carries which language, and the fallback order for a missing translation.' },
          { name: 'endpoints', meaning: 'Every request path of the public API.' },
        ],
        errors: [],
      },
    ],
    notes: [
      'The index does not list itself under `endpoints`; this file is the one place that documents it.',
      'Every field changes with each data update, so quote the live response rather than a stored copy.',
    ],
    answer: [
      '- Read `endpoints` to pick the path, then read the matching reference file for its parameters.',
      '- Read `modes` to label a number as 按场次 or 按演出, and `names` to pick the field of the reader\'s language.',
    ],
    mistakes: [
      'Treating the index as catalogue data; it is a table of contents, not an answer.',
      'Storing a copy of the index and quoting its counts later; the counts move with every data update.',
    ],
  },
  {
    reference: 'search.md',
    skillName: 'query-concert-stats-search',
    description:
      'Resolve song, producer, series, and character names to catalogue entries with GET /api/v1/search and /api/v1/filters.json before answering a concert-stats question. Use whenever a query names a song, producer, series, or character and you need the id, the canonical title, or the exact character name; also use it to decide what to do when nothing matches.',
    title: 'Search and id resolution',
    paths: [
      {
        key: 'filters',
        path: '/api/v1/filters.json',
        summary: 'Valid series ids, character names, producer names, and the catalogue year range',
        published: true,
        params: [],
        fields: [
          { name: 'series[]', meaning: 'One row per series with `id`, `name`, `nameEn`, `nameZh`, `performanceCount`, `showCount`.' },
          { name: 'characters[]', meaning: 'One row per character with the canonical `name` (the `character=` filter value) plus `nameZh` and `nameEn`.' },
          { name: 'producers[]', meaning: 'One row per producer with `id`, `name`, `roles`, `songCount`.' },
          { name: 'yearFrom', meaning: 'First year the catalogue records.' },
          { name: 'yearTo', meaning: 'Last year the catalogue records.' },
          { name: 'modes', meaning: 'The counting modes a filter accepts.' },
        ],
        errors: [],
      },
      {
        key: 'search',
        path: '/api/v1/search?q={title}',
        summary: 'Songs, producers, and series matching a name; `type` narrows it, `limit` bounds it',
        published: true,
        params: [
          {
            name: 'q',
            type: 'string',
            default: 'required',
            description: 'Text to look for, 1 to 80 characters.',
            example: 'Melt',
          },
          {
            name: 'type',
            type: 'string',
            default: '`all`',
            description: 'Which kinds to search: `all`, `songs`, `producers`, `series`. The singular `song` and `producer` are accepted as aliases.',
            example: 'songs',
          },
          {
            name: 'limit',
            type: 'number',
            default: '`10` (maximum `25`)',
            description: 'Rows kept per kind. A larger value is clamped to the maximum.',
            example: '25',
          },
        ],
        fields: [
          { name: 'query', meaning: 'The trimmed query as it was received.' },
          { name: 'type', meaning: 'The kind that was searched, in its canonical spelling.' },
          { name: 'counts', meaning: 'How many songs, producers, and series matched, before the limit.' },
          { name: 'songs[]', meaning: 'Song rows with the four title fields, `characters`, `producers`, `showCount`, `eventCount`, `firstYear`, and `url`.' },
          { name: 'producers[]', meaning: 'Producer rows with `id`, `name`, `roles`, `songCount`, and `url`.' },
          { name: 'series[]', meaning: 'Series rows with `id`, `name`, `nameEn`, `nameZh`, `showCount`, and `url`.' },
        ],
        errors: [
          {
            status: '400',
            cause: '`q` is empty or longer than 80 characters, or `type` is not a known kind.',
            fix: 'Send a shorter query, or one of `all` / `songs` / `producers` / `series`.',
          },
        ],
      },
    ],
    notes: [
      '`series[]` rows carry `name` / `nameEn` / `nameZh`, so the Chinese or English series name maps back to its id.',
      '`characters[]` rows carry the canonical `name` (the `character=` filter value) with `nameZh` and `nameEn` beside it. Rank and timeline rows keep the canonical name, so map them through this list before printing a character in the reader\'s language.',
      'The filter values themselves stay canonical: `series=` takes the id, `character=` and `producer=` take `name`, never `nameZh` / `nameEn`.',
      'Song titles match the original, Japanese, English, and Chinese names, plus the recorded Chinese and alternate titles (`data/song-aliases.json`); producers and series match their name as a case-insensitive substring, and a series also matches `nameEn` / `nameZh`, so 魔法未来 and Magical Mirai find the same row.',
      'Songs are ordered exact title first, then prefix, then substring; popularity breaks ties. If several different songs match and none is an exact title match, name the candidates and ask which one the user means.',
      'Search matches `nameZh` and the Chinese aliases recorded for it, but every response carries only the canonical `nameZh` — read that field for the title you show. When it is `null`, use the front-door fallback: `nameEn` if the Japanese title is katakana-only, else `nameJa` / `name` (秘密警察 stays kanji, ステラ → Stella, `Tell Your World` stays as-is). Traditional-character spellings and translations nobody has recorded are not indexed: when such a query returns no song, retry once with the primary Chinese title or the original/Japanese name before telling the user the catalogue has no record of it.',
      'Ids follow VocaDB where a matching entry exists, but a local entry can carry a reserved id instead, so never assume an id is valid on VocaDB. Series ids of `900000000` and above are local placeholders for one-off lives with no VocaDB series (ミクFES, 夏祭初音鑑, GALAXY LIVE, …); songs and 演出 can likewise use a local id when VocaDB has no entry.',
      'Never build an id yourself; take it from `search`, `filters.json`, or a payload you already received, and never print an id in prose. An id may appear only inside a link target.',
    ],
    answer: [
      '1. Search once with the name the user gave you. If they used a Chinese alias, search that wording first; the API already indexes registered aliases.',
      '2. When two plausible songs come back, name both (in the user\'s language) and ask which one they mean instead of picking silently.',
      '3. When nothing matches and the wording may be traditional characters, an unrecorded translation, or an English rendering, retry once with the original/Japanese title or `type=songs`.',
      '4. Still nothing: say the catalogue has no record of it, then answer what you can from other sources, marked as outside the catalogue.',
    ],
    mistakes: [
      'Sending raw Japanese or Chinese in `q`; the CDN rejects the URI with an empty `400` before the search code sees the query. Encode it or search `nameEn` / `nameZh`.',
      'Reading that empty `400` as "no such song" and switching to a web search. It is an encoding failure; retry encoded once before concluding anything.',
      'Reporting a search result count as "how many times it was performed" — `counts.songs` is the number of matching songs.',
      'Using a Chinese alias as the answer title. Show `nameZh` and add the alias once in parentheses at most.',
      'Retrying the same query many times in different languages. One retry is enough.',
    ],
  },
  {
    reference: 'rank.md',
    skillName: 'query-concert-stats-rank',
    description:
      'Rank the most performed songs with GET /api/v1/rank, filtered by series, year range, character, or producer, in 按场次 or 按演出 mode. Use for "top songs of 魔法未来", "most played songs of 2024", "what does 初音ミク sing most", or any ranking / leaderboard question.',
    title: 'Song ranking',
    paths: [
      {
        key: 'rank',
        path: '/api/v1/rank?mode=show&limit=20',
        summary: 'Most performed songs; every site filter is supported',
        published: true,
        params: [
          {
            name: 'mode',
            type: 'string',
            default: '`show`',
            description: '`show` counts every 場次, `event` counts every 演出 at most once.',
            example: 'event',
          },
          {
            name: 'series',
            type: 'string',
            default: 'all',
            description: 'Comma-separated series ids. Cannot be combined with the year bounds.',
            example: '81,82',
          },
          {
            name: 'yearFrom',
            type: 'number',
            default: 'open',
            description: 'Four-digit first calendar year.',
            example: '2015',
          },
          {
            name: 'yearTo',
            type: 'number',
            default: 'open',
            description: 'Four-digit last calendar year.',
            example: '2025',
          },
          {
            name: 'character',
            type: 'string',
            default: 'all',
            description: 'Comma-separated canonical character names, as in `filters.json`.',
            example: '初音ミク,KAITO',
          },
          {
            name: 'producer',
            type: 'string',
            default: 'all',
            description: 'Comma-separated producer names, as in `filters.json`.',
            example: 'kz',
          },
          {
            name: 'includeBroadcast',
            type: 'boolean',
            default: 'off',
            description: '`1` counts livestream / online / VR 演出 as well.',
            example: '1',
          },
          {
            name: 'includeMedleyComponents',
            type: 'boolean',
            default: 'off',
            description: 'Accepted for parity; it changes nothing today.',
            example: '1',
          },
          {
            name: 'sort',
            type: 'string',
            default: '`count`',
            description: '`count` / `show` / `event` / `firstYear` / `lastYear` / `id` / `name`.',
            example: 'firstYear',
          },
          {
            name: 'order',
            type: 'string',
            default: '`desc`',
            description: '`asc` or `desc`.',
            example: 'asc',
          },
          {
            name: 'limit',
            type: 'number',
            default: '`20` (maximum `100`)',
            description: 'Rows in the page. A larger value is clamped to the maximum.',
            example: '50',
          },
          {
            name: 'include',
            type: 'string',
            default: 'both row sections',
            description: 'Names the row sections to keep: `characters`, `producers`. Omitted keeps both; naming one leaves the other out of every row.',
            example: 'characters',
          },
          {
            name: 'offset',
            type: 'number',
            default: '`0`',
            description: 'Rows skipped before the page starts, so a caller can walk a long ranking without asking for a bigger page.',
            example: '20',
          },
        ],
        fields: [
          { name: 'mode', meaning: 'The counting mode the numbers use.' },
          { name: 'series', meaning: 'The series filter as ids, or `null`.' },
          { name: 'character', meaning: 'The character filter as canonical names.' },
          { name: 'producer', meaning: 'The producer filter as names.' },
          { name: 'includeBroadcast', meaning: 'Whether broadcast 演出 were counted.' },
          { name: 'sort', meaning: 'The sort column.' },
          { name: 'order', meaning: 'The sort direction.' },
          { name: 'limit', meaning: 'The page size that was used.' },
          { name: 'offset', meaning: 'How many rows were skipped before the page.' },
          { name: 'count', meaning: 'How many songs matched the filter, before the page.' },
          { name: 'songs[]', meaning: 'One row per song with the four title fields, `count`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `characters`, `producers`, and `url`.' },
        ],
        errors: [
          {
            status: '400',
            cause: '`series` is combined with `yearFrom` / `yearTo`, the year bounds run backwards, or a value is not a valid mode, sort, order, series id, or year.',
            fix: 'Send one filter at a time and check the value against the table above.',
          },
        ],
      },
    ],
    notes: [
      '`series` cannot be combined with `yearFrom` / `yearTo`; request one filter at a time.',
      '`character` and `producer` only filter which songs appear; they never change a song\'s count.',
      '`includeMedleyComponents` is accepted for parity but changes nothing today: the catalogue records no unsplit medley, and medley rows are already expanded into their parts.',
      '`include` names the row sections to keep. Its default differs from the timeline\'s: here every row carries both `characters` and `producers` unless the parameter says otherwise, while `timeline` returns every cut.',
      '`count` is the count under the requested filter. `showCount` / `eventCount` are the same filtered numbers; use `count` for the requested mode.',
      'Rows with a count of 0 never enter the ranking.',
      'Every row carries `name` / `nameJa` / `nameEn` / `nameZh`, so the top songs can be printed in the user\'s language without translating them. `characters` stays canonical: map the names through `filters.json` → `characters[]` (`nameZh` / `nameEn`) before writing them. The `character=` filter also takes the canonical `name`.',
    ],
    answer: [
      '**"What were the top songs in a series / year / for a character or producer?"**',
      '',
      '- `GET /api/v1/rank?mode=show&series=<id>&limit=...`, using `yearFrom` / `yearTo`, `character`, or `producer` as needed.',
      '- Resolve the series id with `series.json` or `filters.json` and the character / producer names with `filters.json`; never guess them.',
      '- Never mix `series` with year bounds in one request — issue two requests if the user asks for both.',
      '- Report the mode and the filters, because the same song legitimately has a different number under `show` and `event`.',
      '- When the ranking is meant as "the most popular songs" rather than an exhaustive list, say how many songs matched (`count`) versus how many you printed.',    ],
    mistakes: [
      'Reading `count` (number of matching songs) as a song\'s performance count; each row also has its own `count`.',
      'Filtering by a producer and then claiming the ranking is of all songs the producer wrote — it only ranks songs recorded in this catalogue\'s setlists.',
      'Leaving `includeBroadcast` on when comparing against a page that excludes livestreams (the ranking page excludes them by default).',
    ],
  },
  {
    reference: 'debuts.md',
    skillName: 'query-concert-stats-debuts',
    description:
      'List songs whose first recorded performance was a given year, or a given series year, with GET /api/v1/debuts?year=&series=. Use for "which songs debuted in 2024", "new songs of 魔法未来 2023", or "when did this song first appear in the catalogue".',
    title: 'Debuts',
    paths: [
      {
        key: 'debuts',
        path: '/api/v1/debuts?year=2024',
        summary: 'Songs first performed in a year or a series year',
        published: true,
        params: [
          {
            name: 'year',
            type: 'number',
            default: 'required',
            description: 'Four-digit year to look for.',
            example: '2024',
          },
          {
            name: 'series',
            type: 'number',
            default: 'all',
            description: 'Series id; the year is then read as that series\' year, not the calendar year.',
            example: '81',
          },
          {
            name: 'limit',
            type: 'number',
            default: '`100` (maximum `200`)',
            description: 'Rows in the page. A larger value is clamped to the maximum.',
            example: '200',
          },
        ],
        fields: [
          { name: 'year', meaning: 'The year that was asked for.' },
          { name: 'series', meaning: 'The series id that was asked for, or `null`.' },
          { name: 'count', meaning: 'How many songs matched, before the page.' },
          { name: 'songs[]', meaning: 'One row per song with the four title fields, `showCount`, `eventCount`, `firstYear`, `firstSeriesYear`, and `url`.' },
        ],
        errors: [
          {
            status: '400',
            cause: '`year` is missing or is not a four-digit year, or `series` is not a series id.',
            fix: 'Send a four-digit year, and resolve the series id with `series.json` or `filters.json`.',
          },
        ],
      },
    ],
    notes: [
      'Songs whose first recorded appearance was that year. "Debut" here means the first performance recorded in this catalogue, not the song\'s release date.',
      'Without `series`: the first appearance anywhere (`firstYear`).',
      'With `series=81`: the first appearance inside that series, using its series year (`firstSeriesYear`), which is not always the calendar year.',
      '`count` is the total number of matches; the page holds at most `limit` rows.',
      'Each song row carries `name` / `nameJa` / `nameEn` / `nameZh`; list it in the user\'s language from those fields.',
    ],
    answer: [
      '- `GET /api/v1/debuts?year=<year>`, adding `series=<id>` for a series-year debut.',
      '- Say that "debut" means first appearance in this catalogue\'s recorded setlists. If the user means a release date, the API cannot answer that part — use an outside source and mark it.',
      '- When the list is longer than `limit`, report `count` and say how many you are printing.',
    ],
    mistakes: [
      'Presenting a catalogue first appearance as the song\'s release date.',
      'Using the calendar year for a series-year question; with `series`, the year is the series year.',
      'Treating a song absent from `debuts` as having never been performed — it may have debuted earlier.',
    ],
  },
  {
    reference: 'songs.md',
    skillName: 'query-concert-stats-songs',
    description:
      'Read one song\'s performance counts, per-series and per-year breakdowns, every 演出 it appeared in with 場次 coverage, its merged variants, and its PVs from GET /api/v1/songs/{id}.json, or list every song summary with GET /api/v1/songs.json. Use for "how many times was song X performed", "which shows played it", "did it play every 場次", or "how many versions exist".',
    title: 'Songs',
    paths: [
      {
        key: 'songs',
        path: '/api/v1/songs.json',
        summary: 'Every song summary in one payload; large, so prefer search or rank',
        published: true,
        params: [],
        fields: [
          { name: 'songs[]', meaning: 'One row per song with `id`, the four title fields, `producer`, `category`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `approximate`, `characters`, `producers`, `firstPerformance`, and `url`.' },
        ],
        errors: [],
      },
      {
        key: 'song',
        path: '/api/v1/songs/{id}.json',
        summary: 'One song: counts, breakdowns, every 演出, coverage, variants, PVs',
        published: true,
        params: [],
        fields: [
          { name: 'song', meaning: 'The song summary, with `category` and `firstPerformance` added.' },
          { name: 'counts', meaning: '`show` and `event` totals, the number of 演出 and series, the year range, `approximate` with its `reasons`, and `withBroadcast`.' },
          { name: 'bySeries[]', meaning: 'One row per series with `seriesId`, the three series names, `showCount`, `eventCount`, and the first and last series number.' },
          { name: 'byYear[]', meaning: 'One row per year with `year`, `showCount`, and `eventCount`.' },
          { name: 'performances[]', meaning: 'Every 演出 the song appeared in, with `showKeys`, `showCount`, `coverage`, `approximate`, and `url`.' },
          { name: 'variants[]', meaning: 'Remixes, remasters, voicebank versions, covers, or language versions already folded into this song.' },
          { name: 'videos[]', meaning: 'PVs with `platform`, `title`, `publishDate`, and `latestSnapshot`.' },
          { name: 'sourceUrl', meaning: 'Where the catalogue took the song from.' },
          { name: 'url', meaning: 'The song page on this site.' },
        ],
        errors: [
          {
            status: '404',
            cause: 'No song has that id.',
            fix: 'Resolve the id with `search` or `filters.json`; never build one yourself.',
          },
        ],
      },
    ],
    notes: [
      '`search` already returns `showCount` / `eventCount`, so open the detail payload only when the answer needs `bySeries`, `byYear`, `performances[]`, `variants`, or `videos`. A failed detail request does not invalidate counts you already read from `search`; say which part is missing instead of dropping the whole answer.',
      'Names are already localized: `song`, every `bySeries[]` row, every `performances[]` row, `firstPerformance`, and `variants[]` carry `name` / `nameJa` / `nameEn` / `nameZh`; series rows carry `name` / `nameEn` / `nameZh`. Use the field for the user\'s language (`nameZh` for Chinese, `nameEn` for English, `name` for Japanese) instead of translating the catalog Japanese.',
      'When that field is `null` (193 of 571 songs have no `nameZh`), follow the front-door order: `nameZh` → `nameEn` when the Japanese title is katakana-only (ノヴァ → Nova) → `nameJa` → `name`. So 秘密警察 keeps its kanji while ステラ becomes Stella, and a Latin title such as `Tell Your World` is used as-is. Never invent a title.',
      '`counts.show` counts each 場次; `counts.event` counts each 演出 at most once. `counts.withBroadcast` holds the livestream-inclusive pair when it differs from the default.',
      '`bySeries` / `byYear` use the same two modes; `firstSeriesNumber` / `lastSeriesNumber` are series years, not always the calendar year.',
      '`performances[].coverage` answers "did it appear in every 場次 of that 演出?": `covered` of `total`, with the 場次 labels. `null` when the 演出 has no date or no 場次. The labels are Chinese (`12/20 日场`); when answering in another language, write the date plus the morning, daytime or evening slot yourself instead of quoting `日场` / `夜场`.',
      '`approximate: true` means some setlist lines could not be pinned to one 場次. Quote it and its `reasons` instead of presenting a flat number.',
      '`videos[].latestSnapshot` is `null` when no dated view count exists. Never estimate, interpolate, or extrapolate a view count; look it up elsewhere and mark it as an outside source.',
      '`withBroadcast: null` means the two counting modes coincide for this song, not that broadcast data is missing.',
      '`songs.json` lists every song summary ordered by `showCount`. It is large — prefer `search` or `rank` unless the question really needs the whole list. `showCount: 0` rows are part of the response; they are songs the catalogue has a setlist row for, not a discography.',
    ],
    answer: [
      '**"How many times was song X performed?"**',
      '',
      '1. `GET /api/v1/search?q=<X>` and pick the song.',
      '2. Read `showCount` and `eventCount`. Quote both, or state the chosen mode.',
      '3. For a breakdown, read `bySeries` / `byYear` from `songs/{id}.json`.',
      '4. If `approximate` is true, report it and its reasons.',
      '',
      '**"Which shows did it play, and was it at every 場次?"**',
      '',
      '1. `GET /api/v1/songs/{id}.json`.',
      '2. Read `performances[]`: `id`, `name` (plus `nameEn` / `nameZh` for the user\'s language), `startDate`, `showCount`, `coverage`.',
      '3. `coverage` is `{ total, covered, labels }` or `null`; say `N 场中 M 场` with the labels only when `0 < covered < total`. Full coverage needs no note, and `covered === 0` still reads `N 场中 0 场`.',
      '4. Link each 演出 with the payload `url` (tour detail deep-link `/tours/{tourId}#p-{id}`), labelled with its name.',
    ],
    mistakes: [
      'Adding up printed setlist lines to "correct" a count, or treating `showCount: 0` as "never performed".',
      'Quoting a variant\'s numbers separately as if it were a different song; `variants` are already folded into the canonical song.',
      'Presenting `videos[].latestSnapshot: null` as zero views.',
    ],
  },
  {
    reference: 'series.md',
    skillName: 'query-concert-stats-series',
    description:
      'List concert series and their year span with GET /api/v1/series.json, or read one series and every 演出 in it with GET /api/v1/series/{id}.json. Use for "how many 演出 did 魔法未来 have", "when did 未来有你 start and end", or "list a series\' shows".',
    title: 'Series',
    paths: [
      {
        key: 'series',
        path: '/api/v1/series.json',
        summary: 'Series index',
        published: true,
        params: [],
        fields: [
          { name: 'series[]', meaning: 'One row per series with `id`, `name`, `nameJa`, `nameEn`, `nameZh`, `performanceCount`, `showCount`, `firstYear`, `lastYear`, and `url`.' },
        ],
        errors: [],
      },
      {
        key: 'seriesDetail',
        path: '/api/v1/series/{id}.json',
        summary: 'One series and its 演出',
        published: true,
        params: [],
        fields: [
          { name: 'series', meaning: 'The series row, plus `performances[]` — one 演出 per city stop, same shape as the flat index.' },
        ],
        errors: [
          {
            status: '404',
            cause: 'No series has that id.',
            fix: 'Resolve the id with `series.json` or `filters.json`; never build one yourself.',
          },
        ],
      },
    ],
    notes: [
      '`series.json` lists series with `performanceCount`, `showCount`, and the year range.',
      '`series/{id}.json` adds its `performances` (same shape as the flat index).',
      'The range follows the calendar of recorded 演出, so it can reach into a future, not-yet-performed year (シンフォニー currently ends at 2027); a last year of 2027 is not evidence that 2027 songs were performed.',
      'Every series row carries `name` (catalog), `nameEn`, and `nameZh`; each of its `performances` carries `name` / `nameJa` / `nameEn` / `nameZh` with the series label and place names already translated. Read the field for the user\'s language instead of translating the Japanese (魔法未来 / Magical Mirai, 未来有你, 初音未来交响乐).',
      '`MIKU EXPO` has no checked Chinese row, so its `nameZh` is the official Latin spelling `MIKU EXPO` — keep that instead of inventing a Chinese name.',
      'Series ids of `900000000` and above are local placeholders for one-off lives with no VocaDB series. Never print one; name the series.',
    ],
    answer: [
      '**"List a series\' performances."**',
      '',
      '1. `GET /api/v1/series.json` to find the series id (or `filters.json`).',
      '2. `GET /api/v1/series/{id}.json`.',
      '3. Report date, venue, `showCount`, `hasSetlist`, `status`, and the payload `url` (tour detail deep-link), one 演出 per city stop.',
      '',
      '**"How big is a series?"** — quote `performanceCount` (演出, i.e. city stops) and `showCount` (場次) as different numbers, and say which one you are giving.',
    ],
    mistakes: [
      'Merging one series year\'s city stops into a single show; each stop is its own 演出.',
      'Reading a future year in the span as proof that those songs were already performed.',
      'Inventing a Chinese name for a series whose `nameZh` is officially Latin.',
      'Translating `nameEn` / `nameZh` yourself, or re-translating the series year: it is already in the field.',
    ],
  },
  {
    reference: 'tours.md',
    skillName: 'query-concert-stats-tours',
    description:
      'List official tours and their stop counts with GET /api/v1/tours.json, or read one tour and every 演出 stop with GET /api/v1/tours/{id}.json. Use for "which cities did Magical Mirai 2024 visit", "how many stops did MIKU EXPO Asia have", or "open the tour page for a named concert run".',
    title: 'Tours',
    paths: [
      {
        key: 'tours',
        path: '/api/v1/tours.json',
        summary: 'Tour index (one run / grouping of 演出)',
        published: true,
        params: [],
        fields: [
          { name: 'tours[]', meaning: 'One row per tour with `id`, `name`, `series`, `sourceUrl`, `note`, `performanceCount`, `showCount`, `firstDate`, `lastDate`, and `url`.' },
        ],
        errors: [],
      },
      {
        key: 'tour',
        path: '/api/v1/tours/{id}.json',
        summary: 'One tour and its 演出 stops',
        published: true,
        params: [],
        fields: [
          { name: 'tour', meaning: 'The tour row, plus `performances[]` — the stops in chronological order.' },
        ],
        errors: [
          {
            status: '404',
            cause: 'No tour has that id.',
            fix: 'Take the id from `tours.json`; tour ids are lowercase ASCII slugs.',
          },
        ],
      },
    ],
    notes: [
      'Tours are a hand registry on top of the catalogue (`data/tours.json`), not a VocaDB entity. Every 演出 belongs to exactly one tour; a one-city or one-off event is a tour of a single stop. Prefer these endpoints when the user asks about a named run / tour as a whole; use `series` when they mean the whole franchise across years, and `performances` when they need one stop\'s setlist.',
      '`tours.json` lists every tour with `performanceCount` (stops), `showCount` (場次 across those stops), `firstDate` / `lastDate`, series link, optional `sourceUrl` / `note`, and site `url`.',
      '`tours/{id}.json` wraps the same row as `tour` and adds `performances` (same shape as the flat performance index), ordered chronologically.',
      'Tour ids are lowercase ASCII slugs (`magical-mirai-2024`, `miku-expo-asia-2024`). Paths never need encoding.',
      'Tour `name` is the catalog Japanese title. There is no separate `nameEn` / `nameZh` on the tour itself — localize through `series.nameEn` / `series.nameZh` plus each stop\'s `nameEn` / `nameZh` (those already translate the series label and place names).',
      '`url` is the site tour page (`/tours/{id}`). Each stop still carries its own deep-link `url` (`/tours/{id}#p-{performanceId}`).',
      'Field values change as the catalogue updates; treat the shape as stable, not the counts.',
    ],
    answer: [
      '**"List the stops of tour X."**',
      '',
      '1. Find the tour id in `tours.json` (match `name`, or match a stop from `performances.json` / a song\'s `url` deep-link).',
      '2. `GET /api/v1/tours/{id}.json`.',
      '3. Report each `performances[]` stop: date, venue, `showCount`, `hasSetlist`, `status`, and the stop `url`.',
      '4. Close with the tour page `url`.',
      '',
      '**"How big was this tour?"** — quote `performanceCount` (演出 / city stops) and `showCount` (場次) as different numbers, and say which one you are giving.',
      '',
      '**"Setlist for a stop on this tour."** — take the stop id from `performances[]`, then open `endpoints/performances.md` (`/api/v1/performances/{id}.json`). Do not invent a setlist from the tour index alone.',
    ],
    mistakes: [
      'Treating a tour as a series: one series (e.g. マジカルミライ) has many year tours; one tour is one run.',
      'Merging every stop into one show; each stop is its own 演出 with its own setlist file.',
      'Inventing English or Chinese tour titles instead of using `series` / stop localized fields.',
      'Printing the tour slug or performance id in the prose; keep ids inside links only.',
    ],
  },
  {
    reference: 'performances.md',
    skillName: 'query-concert-stats-performances',
    description:
      'Read one 演出\'s ordered setlist per 場次, its attribution quality, album fallback, and sources from GET /api/v1/performances/{id}.json, or read the same setlist trimmed by 場次 and song count from GET /api/v1/setlist?id=&show=&limit=&format=, or find a 演出 id in the flat GET /api/v1/performances.json index. Use for "what was the setlist of X", "how many 場次 did the show have", "which night played which song", or to turn a show name into an id.',
    title: '演出 and setlists',
    paths: [
      {
        key: 'performances',
        path: '/api/v1/performances.json',
        summary: 'All 演出 as a flat index; use it to find an id',
        published: true,
        params: [],
        fields: [
          { name: 'performances[]', meaning: 'One row per 演出, newest first, with `id`, the four name fields, `series`, `seriesNumber`, `startDate`, `endDate`, `venue`, `venueEn`, `showCount`, `hasSetlist`, `broadcast`, `status`, and `url`.' },
        ],
        errors: [],
      },
      {
        key: 'performance',
        path: '/api/v1/performances/{id}.json',
        summary: 'One 演出: one ordered setlist per 場次, plus attribution',
        published: true,
        params: [],
        fields: [
          { name: 'id', meaning: 'The 演出 id.' },
          { name: 'name', meaning: 'The 演出 name in all four name fields.' },
          { name: 'series', meaning: 'The series with `id`, `name`, `nameEn`, and `nameZh`.' },
          { name: 'venue', meaning: 'The venue with `venueEn`.' },
          { name: 'showCount', meaning: 'How many 場次 the 演出 has.' },
          { name: 'hasSetlist', meaning: 'Whether the catalogue holds a setlist for it.' },
          { name: 'setlist', meaning: 'Attribution: `sourceKind`, `change`, `status`, `resolution`, `pendingReview`, `conflict`, `pageNote`.' },
          { name: 'albumFallback', meaning: 'Set when the list is a Blu-ray/CD/DVD tracklist instead of the event\'s own.' },
          { name: 'shows[]', meaning: 'One 場次 each, with `showKey`, `date`, `half`, `label`, `itemCount`, `uncertain`, `reasons`, and `items[]`.' },
          { name: 'items[].encore', meaning: 'The encore segment of the row: `0` in the main programme, `1` in the first encore, `2` in the second. The site prints that boundary as an encore node.' },
          { name: 'sources[]', meaning: 'Where the list came from, with `url`, `title`, `accessedAt`, `confidence`, and `note`.' },
          { name: 'links[]', meaning: 'Other pages of the same 演出.' },
          { name: 'url', meaning: 'The 演出 page on this site.' },
        ],
        errors: [
          {
            status: '404',
            cause: 'No 演出 has that id.',
            fix: 'Resolve the id with `performances.json`, `series/{id}.json`, `tours/{id}.json`, or a song\'s `performances[]`.',
          },
        ],
      },
      {
        key: 'setlist',
        path: '/api/v1/setlist?id={performanceId}&show={index|key|all}&limit=40&format=tuple',
        summary: 'One 演出\'s setlist, trimmed by show, song count, and shape',
        published: true,
        params: [
          {
            name: 'id',
            type: 'number',
            default: 'required',
            description: '演出 id.',
            example: '7215',
          },
          {
            name: 'show',
            type: 'string',
            default: 'omitted',
            description: '`1`, `2`, … (1-based 場次 index in the order the detail file lists them), a `showKey`, or `all`. Omitted returns the show labels without songs.',
            example: '7215:2024-08-30:day',
          },
          {
            name: 'limit',
            type: 'number',
            default: '`100` (maximum `200`)',
            description: 'Songs kept per returned show; `truncated` is `true` when songs were cut.',
            example: '40',
          },
          {
            name: 'format',
            type: 'string',
            default: '`tuple`',
            description: '`tuple` rows are `[position, name, nameZh, notes]`; `object` returns the same fields as an object.',
            example: 'object',
          },
          {
            name: 'notes',
            type: 'boolean',
            default: 'included',
            description: '`0` or `false` drops the wiki note from every song row.',
            example: '0',
          },
          {
            name: 'include',
            type: 'string',
            default: 'both sections',
            description: 'Names the sections to return: `performance` (the 演出 summary) and `shows` (the 場次 rows). Omitted returns both; naming a subset leaves the other section out of the response.',
            example: 'shows',
          },
        ],
        fields: [
          { name: 'performanceId', meaning: 'The 演出 id that was asked for.' },
          { name: 'performance', meaning: 'The 演出 summary: `name`, `nameEn`, `nameZh`, `venue`, `startDate`, `endDate`, `url`. Absent when the `performance` section was left out.' },
          { name: 'showsTotal', meaning: 'How many 場次 the 演出 has. Absent together with the `shows` section.' },
          { name: 'itemFields', meaning: 'The field order of a tuple row, so a caller never has to guess it.' },
          { name: 'shows[]', meaning: 'One 場次 each, with `key`, `label`, `date`, `itemCount`, `truncated`, and `items[]`. Absent when the `shows` section was left out.' },
        ],
        errors: [
          {
            status: '400',
            cause: '`id` is not a number, `show` is out of range or not a key of that 演出, `limit` is not a positive integer, or `format` is not `tuple` / `object`.',
            fix: 'Take the id from `performances.json` and the show key from `shows[].key`.',
          },
          {
            status: '404',
            cause: 'No 演出 has that id.',
            fix: 'Resolve the id with `performances.json`; never build one yourself.',
          },
        ],
      },
    ],
    notes: [
      '`performances.json` is a flat index of every 演出, newest first — the fastest way to turn "2024 Tokyo show" into an id.',
      'Names are already localized. The 演出 carries `name` / `nameJa` / `nameEn` / `nameZh` (the translated ones also replace the series label and checked place names), `series` carries `name` / `nameEn` / `nameZh`, `venue` carries `venueEn`, and every setlist item and medley part carries all four song titles. Read the field for the user\'s language instead of translating the catalog Japanese.',
      '`shows[].label` is Chinese (`2023-08-11 日场`). Answering in another language, write the date plus `half` (`morning` → morning, `day` → matinee, `night` → evening) yourself instead of quoting the label.',
      'Each object in `shows` is exactly one 場次. A three-day run normally has three; a day with a daytime and a night-time show has two.',
      '`items` is already in printed order. Medley rows use `medleyId`, `medleyName`, and `songs` instead of `songId`; list the medley as one item unless the user asks for its parts. `medleyName` is catalog text, while each entry in `songs` still carries its own localized titles.',
      '`items[].encore` marks the encore: `0` in the main programme, `1` in the first encore, `2` in the second. The encore marker is not a song remark, so it lives in this field instead of `notes`.',
      '**场替 (slot substitutions) live across `shows[]`, not in a separate field.** Compare items by `position` across every 場次 of the same 演出. When two or more different songs (or medleys) occupy the same `position` on different 場次, those songs are 场替 of one slot — the same printed 序号, different nights. Songs that appear in every 場次 at the same position are fixed programme rows, not 场替.',
      '`albumFallback` is non-null when the setlist is a Blu-ray/CD/DVD tracklist instead of the event\'s own list. Use its `notice` text and `albumUrl`, and never present it as an upstream event setlist.',
      '`setlist.status`, `resolution`, `pendingReview`, `shows[].uncertain`, and `shows[].reasons` carry the attribution quality. State them when they are not clean.',
      '`broadcast: true` marks a livestream / online / VR 演出; `status` is only set for a hand-checked outcome such as `cancelled` or `upcoming`.',
      'Every 演出 with a recorded setlist is counted: per-場次 rows come from whichever source recorded the list, including 演出 whose only list is a transcribed wiki table with no upstream VocaDB entry. `hasSetlist` and the counts agree.',
      '`performances/{id}.json` always returns every 場次 with every song, which is expensive when only one is needed. `GET /api/v1/setlist` serves the same recorded data for one 演出, trimmed by parameters.',
      'The compact endpoint\'s `include` names the sections to return — `performance` (the 演出 summary) and `shows` (the 場次 rows). A section left out is absent from the response, not emptied, so `include=shows` still says which 演出 it answered for through `performanceId`.',
      'Rows keep printed order, and the tuple\'s `nameZh` / `notes` may be `null`.',
      '`itemFields` states the tuple order, so never guess it: read the field for the caller\'s language from the tuple positions it names.',
      'Songs only — medley rows are expanded into their parts exactly as in the detail file.',
      'Use the detail file when you need `sources`, `setlist` attribution, `albumFallback`, or `shows[].uncertain` / `reasons`; the compact endpoint returns the performance summary, the show labels, and the songs.',
    ],
    answer: [
      '**"Give me the setlist for show / performance X."**',
      '',
      '1. Find the id in `performances.json`, `series/{id}.json`, or a song\'s `performances[]`.',
      '2. `GET /api/v1/setlist?id={id}` first: it lists the 場次 without songs and is much smaller than the detail file. Then `GET /api/v1/setlist?id={id}&show={n}` for the night you need.',
      '3. Use `GET /api/v1/performances/{id}.json` instead when the answer needs `sources`, the setlist attribution, `albumFallback`, or per-場次 `uncertain` / `reasons`.',
      '4. List each `shows[]` entry separately; that is the real 場次-level setlist. Keep printed order.',
      '5. Clarify 演出 vs 場次 when the user says "show": a 演出 can contain several 場次, so name which 場次 each list belongs to.',
      '6. **Always surface 场替 when any exist.** Before writing the list, scan every `position` across `shows[]`. For each position that holds more than one song or medley, mark the substitution in the answer — do not print only one night\'s song as if the whole run shared it, and do not leave the reader to notice the difference themselves.',
      '7. Link the 演出 with the payload `url` (tour detail deep-link `/tours/{tourId}#p-{performanceId}`). Legacy `/shows/{id}` redirects there.',
      '',
      '### How to write 场替',
      '',
      'Put the alternate title in parentheses right after the song (or medley) name. Prefer the short form the user already understands:',
      '',
      '| Answer language | Pattern | Example |',
      '| --- | --- | --- |',
      '| Chinese | `曲名（场替：另一曲）` | `爱之诗（场替：只做喜欢的事就好）` |',
      '| English | `Song (rotation: Other Song)` | `Ai no Uta (rotation: Suki na Koto dake Yattereba Ii)` |',
      '| Japanese | `曲名（場替：もう一曲）` | `愛の詩（場替：好きなことだけしてればいい）` |',
      '',
      'Rules:',
      '',
      '- **One slot, several alternatives.** Name one song first, then put every other song at that `position` inside the parentheses, separated by `、` / `,` / `、` as fits the language. Example: `爱之诗（场替：只做喜欢的事就好）`. Do not invent a third title that no 場次 played at that position.',
      '- **Merged / "the setlist of this 演出" answers.** Prefer one programme line per printed slot. Fixed songs stay plain; every 场替 slot uses the parenthesis form above. Optionally add which 場次 played which alternative when the user cares about nights (`爱之诗（场替：只做喜欢的事就好；8/30、9/1 爱之诗 / 8/31 只做喜欢的事就好）`), but the parenthesis mark itself is mandatory whenever 场替 exist.',
      '- **Single-場次 answers.** Still mark a song that is part of a 场替 slot: list that 場次\'s song, then put the other nights\' song(s) in the parentheses so the reader knows it was not a fixed number. Example when answering only the 8/30 matinee: `爱之诗（场替：只做喜欢的事就好）`.',
      '- **No 场替 → no mark.** Do not attach empty `（场替）` notes, and do not call a medley\'s internal parts 场替.',
      '- Titles still come from `nameZh` / `nameEn` / `nameJa` for the answer language; the parenthesis only adds the alternate song name(s), never an id or a field name.',
      '',
      '**"Which night played this song?"** — a song that appears in some but not all `shows[]` is a 场替 / replacement; say which 場次 had it and which did not instead of implying the whole run played it. When the same `position` holds a different song on the other nights, name that alternate with the parenthesis form above.',
    ],
    mistakes: [
      'Presenting a setlist as the event\'s own when `albumFallback` is non-null.',
      'Claiming a setlist exists when `hasSetlist` is false or `shows` is empty; say the catalogue has no record of that list.',
      'Dropping `uncertain` / `approximate` flags or the `reasons` behind them.',
      'Listing only one 場次\'s song at a 场替 slot without the parenthesis alternate, or implying every night shared that song.',
      'Counting `items` to produce a different "total songs performed" number than the API reports.',
    ],
  },
  {
    reference: 'producers.md',
    skillName: 'query-concert-stats-producers',
    description:
      'Read a producer\'s catalogue record — credited songs, performed songs, appearance and 場次 totals, year range, top songs, and every 演出 — with GET /api/v1/producers.json and /api/v1/producers/{id}.json. Use for "how did producer X do in concerts", "which DECO*27 songs were played", or a producer leaderboard.',
    title: 'Producers',
    paths: [
      {
        key: 'producers',
        path: '/api/v1/producers.json',
        summary: 'Producer ranking',
        published: true,
        params: [],
        fields: [
          { name: 'producers[]', meaning: 'One row per producer with `id`, `name`, `artistId`, `roles`, `songCount`, `performedSongCount`, `appearanceCount`, `performanceCount`, `showCount`, `firstYear`, `lastYear`, `topSongs`, and `url`.' },
        ],
        errors: [],
      },
      {
        key: 'producer',
        path: '/api/v1/producers/{id}.json',
        summary: 'One producer: credited songs and every 演出',
        published: true,
        params: [],
        fields: [
          { name: 'producer', meaning: 'The producer row, plus `songs[]` (each with `roles`, `publishYear`, `showCount`, `performanceCount`) and `performances[]`.' },
        ],
        errors: [
          {
            status: '404',
            cause: 'No producer has that id.',
            fix: 'Take the id from `producers.json` or `search`; never build one yourself.',
          },
        ],
      },
    ],
    notes: [
      'Producer pages (and these two endpoints) list **only the songs this catalogue has recorded**, i.e. songs credited to that producer that appear in this site\'s concert setlists, with their merged variants. They are **not** the producer\'s complete discography: a producer with a long career may show a handful of songs here, and one of their well-known works can be absent because no recorded setlist includes it. Say that plainly instead of implying the producer\'s other songs do not exist, and use outside sources for the full works list.',
      '`producers.json` ranks producers by credited songs.',
      '曲目数 (`songCount`) counts distinct credited songs **in this catalogue**, variants counted separately; it is not a discography total, and it includes songs with `showCount: 0` that never entered a counted 場次 (kz: 22 songs, 5 at zero).',
      '演出曲目 (`performedSongCount`) counts credited songs that appeared in at least one 場次. A gap between the two means some catalogued credits contributed no counted 場次 — never read it as songs missing from the producer\'s career.',
      '表演次数 (`appearanceCount`) sums each song\'s distinct 場次; 场次 (`showCount`) is the union across songs.',
      '`performanceCount` is the number of distinct 演出 credited.',
      'A song with two credited producers is counted for each, so summing `songCount` across producers exceeds the catalogue total; never present such a sum as a database total.',
      'A producer with no appearances is still listed, with `showCount: 0`.',
      '`topSongs` holds at most one song: the producer\'s most-performed 代表作 in the catalogued 場次, and an empty array when nothing was performed.',
      'Producer names follow the site rule: structured producer-side credits first, free text only for songs without them. Keep the official spelling (`DECO*27`, `kz`, `ryo`, `Mitchie M`) and do not translate a name.',
      'Songs and 演出 in both payloads are already localized: `topSongs[]`, `songs[]`, and `performances[]` carry the song name fields and the 演出 name fields, and `performances[].seriesNameEn` / `seriesNameZh` give the series in the user\'s language. Use those instead of translating the catalog Japanese.',
    ],
    answer: [
      '1. `GET /api/v1/search?q=<name>&type=producers`, or find the row in `producers.json`.',
      '2. `GET /api/v1/producers/{id}.json` for the per-song and per-演出 detail.',
      '3. Report `songCount`, `performedSongCount`, `appearanceCount`, `showCount`, the year range, and the top songs — in plain words, not field names.',
      '4. State that these are the producer\'s songs recorded in this catalogue\'s setlists, not their complete works. Do not present `songCount` as a discography total, and do not answer "not their song" when a favourite is missing.',
      '5. Link the producer page with the `url` from the payload (`/producers/{name}`), labelling it with the producer name.',
    ],
    mistakes: [
      'Calling `songCount` a discography total, or summing it across producers.',
      'Treating a missing well-known song as evidence the producer did not write it.',
      'Reporting `appearanceCount` and `showCount` as if they were the same number.',
    ],
  },
  {
    reference: 'cities.md',
    skillName: 'query-concert-stats-cities',
    description:
      'Rank cities by 演出 and 場次 with GET /api/v1/cities.json, including the original spellings of each city and the unrecognised-city bucket. Use for "which cities hosted the most shows", "was the tour in Europe", or a city total.',
    title: 'Cities',
    paths: [
      {
        key: 'cities',
        path: '/api/v1/cities.json',
        summary: 'City ranking',
        published: true,
        params: [],
        fields: [
          { name: 'cities[]', meaning: 'One row per city with `city`, `cityEn`, `originalNames`, `concerts`, `shows`, `firstYear`, `lastYear`, `url`, and the `performances[]` behind it.' },
          { name: 'unknown', meaning: 'The 演出 whose label names no checked city: `concerts`, `shows`, `performanceIds`.' },
        ],
        errors: [],
      },
    ],
    notes: [
      '`cities.json` ranks cities by 場次; each row carries `city` (the Chinese name), `cityEn` (the English name; the Chinese name when no checked Latin spelling exists), `originalNames` (other spellings in the catalogue), `concerts` (演出), `shows`, the year range, and the 演出 behind it.',
      'Each 演出 inside a city row carries `name` / `nameJa` / `nameEn` / `nameZh`, so the label is ready in the user\'s language.',
      '`unknown` holds the 演出 whose label names no checked city, so do not invent one.',
      'The `city=` filter on `timeline` takes the Chinese `city` value, never `cityEn`.',
      'There is no per-city page; the link to share is the city ranking page `https://mcs.rjiazhen.top/cities`.',
      '演出 and 場次 are different numbers; mention which one the user is comparing.',
    ],
    answer: [
      '**"Which cities hosted the most shows?"**',
      '',
      '- `GET /api/v1/cities.json`, then quote the top rows with both `concerts` and `shows` when the distinction matters.',
      '- Mention `unknown.concerts` when it is non-zero, so the ranking is not presented as complete.',
      '- Show `city` in Chinese, `cityEn` in English, and the catalog spelling in Japanese; `originalNames` is only for disambiguation or for searching elsewhere.',
    ],
    mistakes: [
      'Naming a city for the `unknown` bucket.',
      'Treating `concerts` (演出) as 場次.',
      'Building a per-city URL; there is no such page.',
    ],
  },
  {
    reference: 'timeline.md',
    skillName: 'query-concert-stats-timeline',
    description:
      'Read the year-by-year series behind the timeline page with GET /api/v1/timeline — 場次 and 演出 totals, series stacking, character song counts and their yearly shares, new vs returning songs, series spans, and city coverage — with the same filters as the page. Use for "how did the number of shows change", "were recent years mostly new songs", "which characters sing more over time", or any trend / chart question.',
    title: 'Timeline',
    paths: [
      {
        key: 'timeline',
        path: '/api/v1/timeline?mode=show&yearFrom=2015&yearTo=2025',
        summary: 'Year-by-year 场次 / 演出, series stacking, character appearances, new vs returning songs, series spans, city coverage',
        published: true,
        params: [
          {
            name: 'series',
            type: 'string',
            default: 'all',
            description: 'Comma-separated series ids.',
            example: '81,82',
          },
          {
            name: 'yearFrom',
            type: 'number',
            default: 'open',
            description: 'Four-digit first calendar year; it clips the axis and drops 演出 outside it.',
            example: '2015',
          },
          {
            name: 'yearTo',
            type: 'number',
            default: 'open',
            description: 'Four-digit last calendar year.',
            example: '2025',
          },
          {
            name: 'character',
            type: 'string',
            default: 'all',
            description: 'Comma-separated base character names.',
            example: '初音ミク',
          },
          {
            name: 'producer',
            type: 'string',
            default: 'all',
            description: 'Comma-separated producer names.',
            example: 'kz',
          },
          {
            name: 'city',
            type: 'string',
            default: 'all',
            description: 'Comma-separated Chinese city names, as in `cities.json`.',
            example: '东京',
          },
          {
            name: 'includeBroadcast',
            type: 'boolean',
            default: '**on**',
            description: '`0` or `false` counts live 演出 only.',
            example: '0',
          },
          {
            name: 'mergeVariants',
            type: 'boolean',
            default: 'off',
            description: '`1` folds remixes, remasters, and covers into one song.',
            example: '1',
          },
          {
            name: 'characterSongWeight',
            type: 'string',
            default: '`per-song`',
            description: '`per-song` (each song adds 1 to every credited role) or `split` (a chorus song gives each role 1 / number of roles).',
            example: 'split',
          },
          {
            name: 'newSongBaseline',
            type: 'string',
            default: '`catalog`',
            description: '`catalog` or `filtered`.',
            example: 'filtered',
          },
          {
            name: 'includeSongIds',
            type: 'boolean',
            default: 'off',
            description: '`1` adds the song ids behind every year plus a `songs` name list.',
            example: '1',
          },
          {
            name: 'includePerformances',
            type: 'boolean',
            default: '**on**',
            description: '`0` drops the per-演出 list.',
            example: '0',
          },
          {
            name: 'include',
            type: 'string',
            default: 'every cut',
            description: 'Names the cuts to return: `byYear`, `seriesByYear`, `songByYear`, `characterSongByYear`, `characterShareByYear`, `characterTotals`, `seriesSpans`, `cityByYear`, `citySpans`, `performances`. Omitted returns every cut; naming a subset leaves the other cuts out of the response.',
            example: 'byYear,cityByYear',
          },
        ],
        fields: [
          { name: 'options', meaning: 'The filters that were applied, echoed back.' },
          { name: 'years', meaning: 'The continuous axis: gap years keep zero values, empty years at either end are omitted.' },
          { name: 'catalogYears', meaning: 'The catalogue-wide span before the year filter.' },
          { name: 'byYear[]', meaning: 'One row per year with `shows` (場次) and `performances` (演出).' },
          { name: 'seriesByYear[]', meaning: 'One row per series and year, with the series name in three languages.' },
          { name: 'songByYear[]', meaning: 'One row per year with `newSongs`, `returning`, `distinctSongs`, and `newRatio`.' },
          { name: 'characterSongByYear[]', meaning: 'Distinct-song count per character bucket and year.' },
          { name: 'characterShareByYear[]', meaning: 'Each character bucket\'s share of that year\'s character songs.' },
          { name: 'characterTotals[]', meaning: 'The character buckets ranked over the whole filtered dataset.' },
          { name: 'seriesSpans[]', meaning: 'Each series\' first and last year.' },
          { name: 'cityByYear[]', meaning: 'Japan / abroad / unknown country per year, with `newCities` and `overseasRatio`.' },
          { name: 'citySpans[]', meaning: 'Per-city first and last year.' },
          { name: 'performances[]', meaning: 'Every included 演出, oldest first, with its year, series, dates, 場次 count, and page `url`.' },
          { name: 'excluded', meaning: '演出 dropped for having no usable date, for falling outside the year bounds, and how many 演出 / 場次 have no recognised city.' },
          { name: 'totals', meaning: 'The 場次 and 演出 totals of the filtered dataset.' },
        ],
        errors: [
          {
            status: '400',
            cause: 'An unknown series id or character name, a year bound that is not four digits, a reversed year range, or an invalid `characterSongWeight` / `newSongBaseline` / `includeBroadcast`.',
            fix: 'Resolve series ids and character names with `series.json` / `filters.json` first.',
          },
        ],
      },
    ],
    notes: [
      'The annual series drawn by <https://mcs.rjiazhen.top/timeline>: 場次 and 演出 totals per year, per-series stacking, character song counts and shares, new vs returning songs, series activity spans, and city coverage. The endpoint runs the page\'s own aggregation, so one request with the page\'s filters returns the page\'s numbers.',
      '**Its broadcast default differs from the ranking\'s.** The timeline page counts livestream, online, and VR 演出 by default so its totals agree with `/series`; unlike `rank`, omitting `includeBroadcast` here means they are **included**. Pass `includeBroadcast=0` for the song ranking\'s default. State which one you used.',
      '`include` names the cuts the answer needs. Its default differs from the ranking\'s: here every cut travels with the response unless the parameter says otherwise, while `rank` returns every row section.',
      '`years`, `catalogYears`, `options`, `totals`, and `excluded` always travel with the response, so a narrowed request still says which years it covers and what it left out.',
      '`includeSongIds=1` adds the song ids to `songByYear` and a `songs` name list; it only has an effect when the `songByYear` cut is included.',
      '`years` is the continuous axis: it starts and ends at the first and last year with an included 演出, so empty years at either end are omitted, while gap years in between keep zero values; `catalogYears` is the catalogue-wide span before the year filter.',
      '`byYear[].shows` counts 場次 and `byYear[].performances` counts 演出 rows.',
      '`seriesByYear` stacks one series per row; its `series` field is the catalog name, not an id, and `seriesId` sits beside it. Name the row in the user\'s language from `filters.json` → `series[]` (`nameZh` / `nameEn`) or `series.json`. `seriesSpans` gives each series\' first and last year.',
      'Character and city names here are the catalogue\'s canonical / Chinese spellings (`characterTotals`, `characterSongByYear`, `cityByYear`, `citySpans`). Translate them for display through `filters.json` → `characters[]` and `cities.json` → `cityEn`; the `character=` / `city=` parameters still take the canonical / Chinese values.',
      '`characterSongByYear` is the distinct-song count per character bucket, the chart\'s stacked bars; `characterShareByYear` gives each bucket\'s share of that year\'s character songs, the optional right-axis lines. Both use `characterSongWeight`, so a duet counts 0.5 per role under `split`. Only characters registered on the site appear; unmatched credits are dropped, not bucketed.',
      '`songByYear` gives `newSongs`, `returning`, `distinctSongs`, and `newRatio`. "New" means first appearance in this catalogue, never a release date. Ask for `includeSongIds=1` only when you need to name the songs.',
      '`cityByYear` splits 演出 into Japan (`domestic`), abroad (`overseas`), and `unknownCountry`, with `newCities` and `overseasRatio`; `citySpans` is per city.',
      '`characterTotals` ranks the character buckets over the whole filtered dataset; it is what the chart legend orders by.',
      '`excluded` reports 演出 dropped for having no usable date (`undated`), for falling outside the year bounds (`byYear`), and how many 演出 / 場次 have no recognised city. Mention them instead of presenting the totals as complete.',
      '`performances` lists every included 演出 (oldest first) with `year`, `series`, `startDate`, `shows`, and its page `url` — use it to name the 演出 behind a year\'s total. Each row carries `name` / `nameJa` / `nameEn` / `nameZh` plus `seriesNameEn` / `seriesNameZh`, so it can be quoted in the user\'s language without another request; `seriesByYear` and `seriesSpans` carry the same two series fields.',
      'The optional `songs` list (`includeSongIds=1`) carries `name` / `nameJa` / `nameEn` / `nameZh` per song.',
      'Every parameter is optional. An unknown `series` id or `character` name returns `400`, so resolve them with `series.json` / `filters.json` first.',
    ],
    answer: [
      '**"How did the number of shows change year by year?"**',
      '',
      '1. `GET /api/v1/timeline`, adding `series=<id>` for one series or `yearFrom` / `yearTo` to narrow the axis.',
      '2. Read `byYear`: `shows` is 場次 and `performances` is 演出. Use `seriesByYear` to say which series drove a year.',
      '3. To name the 演出 behind one year, filter `performances` on that `year`; do not add up setlist lines to build a total.',
      '4. Say whether 配信 / 线上 / VR 演出 were counted; the endpoint includes them unless you pass `includeBroadcast=0`.',
      '',
      '**"Were recent years mostly new songs or repeat performances?"**',
      '',
      '- Read `songByYear` (`newSongs`, `returning`, `distinctSongs`, `newRatio`).',
      '- `newSongs` is a catalogue first appearance, not a release date; `newRatio` is `newSongs / (newSongs + returning)` and is `null` when a year has nothing to classify.',
      '- Add `includeSongIds=1` (and read the returned `songs` list) only when the answer must name the songs; otherwise keep the response small.',
      '- `newSongBaseline=filtered` changes the baseline to the current filter set, so say which baseline you used when the numbers differ from the catalogue-wide view.',
      '',
      '**"Which characters and cities appear more or less often over time?"**',
      '',
      '- Read `characterSongByYear` (distinct songs per role), `characterShareByYear` (each role\'s share of that year), and `cityByYear` (Japan / abroad / unknown country, `newCities`, `overseasRatio`).',
      '- Say which `characterSongWeight` you used: `per-song` lets a duet count for every role, `split` divides it.',
      '- Only characters registered on the site are counted; producers, real singers, and choruses never become a character bucket.',
      '- Cities the place list does not recognise are only counted in `excluded`, so do not name a city for them.',
    ],
    mistakes: [
      'Adding up per-演出 numbers from other endpoints instead of reading `byYear`; the totals then disagree with the site.',
      'Forgetting that broadcast 演出 are included by default here.',
      'Treating `newSongs` as newly released songs, or `newRatio` as a percentage to be multiplied again.',
      'Presenting totals while ignoring non-zero `excluded` counts.',
    ],
  },
  {
    reference: 'reports.md',
    skillName: 'query-concert-stats-reports',
    description:
      'Read the catalogue\'s own data-quality report and setlist-difference report with GET /api/v1/reports/quality.json and /api/v1/reports/setlist-differences.json. Use for "what data is missing or doubtful", "which songs have no PV", "which shows lack a setlist", or to compare two setlists of the same series year.',
    title: 'Reports',
    paths: [
      {
        key: 'qualityReport',
        path: '/api/v1/reports/quality.json',
        summary: 'Data-quality report (missing PVs, album fallbacks, doubts)',
        published: true,
        params: [],
        fields: [
          { name: 'summary', meaning: 'Counts of every gap the report lists.' },
          { name: 'songsWithoutVideo[]', meaning: 'Songs with no PV record.' },
          { name: 'incompletePerformances[]', meaning: '演出 with no setlist or no date.' },
          { name: 'albumFallbackPerformances[]', meaning: '演出 whose setlist is a release tracklist.' },
          { name: 'uncertainLines', meaning: 'Setlist lines whose 場次 attribution is still open, with samples.' },
          { name: 'mismatchedShows[]', meaning: '場次 whose attribution disagrees with the schedule.' },
          { name: 'duplicateCandidates[]', meaning: 'Songs whose titles look like duplicates.' },
          { name: 'pendingReview[]', meaning: '演出 whose setlist attribution is still open.' },
        ],
        errors: [],
      },
      {
        key: 'setlistDifferences',
        path: '/api/v1/reports/setlist-differences.json',
        summary: 'Setlist difference report by series year',
        published: true,
        params: [],
        fields: [
          { name: 'summary', meaning: 'How many pairs were compared and how many differ.' },
          { name: 'editions[]', meaning: 'One entry per same-series-year pair, with `severity`, the LCS ratio, and the songs only one side performed.' },
          { name: 'adjacentEditions[]', meaning: 'The same comparison between consecutive series years, for reference only.' },
        ],
        errors: [],
      },
    ],
    notes: [
      '`summary` counts, plus `songsWithoutVideo`, `incompletePerformances`, `albumFallbackPerformances`, `uncertainLines`, `mismatchedShows`, `duplicateCandidates`, `pendingReview`.',
      'Use it when the user asks "what data is missing or doubtful?"; do not call a gap an error on its own.',
      '`albumFallbackPerformances` lists 演出 whose setlist is a Blu-ray/CD/DVD tracklist; `incompletePerformances` lists 演出 with no setlist or no date; `uncertainLines` gives sample setlist lines whose 場次 attribution is open.',
      'Report gaps in plain words (「某场演出还没有歌单」), not with field names or file names.',
      'Every same-series-year pair of setlists, with `severity` (`identical` / `order-only` / `count-differs` / `segment-differs` / `probably-different-program`), the LCS ratio, and the songs only one side performed. `adjacentEditions` compares consecutive series years for reference only.',
    ],
    answer: [
      '1. Pick the matching report and quote its counts.',
      '2. Name the 演出 / song with the `name` fields in the payload — `nameEn` / `nameZh` when the user is not reading Japanese — and link their `url`; never print an id.',
      '3. Do not turn "no snapshot" or "no setlist" into "does not exist", and do not treat `pendingReview` as "the number is wrong" — it means the attribution is still open.',
    ],
    mistakes: [
      'Presenting a quality gap as a data error.',
      'Printing the report\'s internal sample keys instead of plain descriptions.',
      'Using `adjacentEditions` as if the pairs were the same programme.',
    ],
  },
]

/** Every published path, keyed as `index.json` keys them. */
export const apiEndpointPaths = (): Record<string, string> => {
  const paths: Record<string, string> = {}
  for (const endpoint of API_ENDPOINTS) {
    for (const path of endpoint.paths) {
      if (!path.published) continue
      paths[path.key] = path.path
    }
  }
  return paths
}
