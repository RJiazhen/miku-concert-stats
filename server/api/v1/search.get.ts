import { invalidQuery, wire } from '../../utils/api-params.ts'
import { z } from 'zod'
import type { PublicContract } from '../../../shared/public-contract.ts'
import { defineEventHandler, getQuery } from 'h3'
import type { ApiProducerOption, ApiSongRow, ApiSeriesOption } from '../../../shared/api-types.ts'
import { API_BASE_URL, boundedLimit, loadApiRank, songSummary, songSummarySchema } from '../../utils/api-songs.ts'

/** Page size when the caller does not pass `limit`. */
const DEFAULT_LIMIT = 10

/** Largest search page a caller may request. */
const MAX_LIMIT = 25

/** Folds a title for case-insensitive Latin matching; Japanese and Chinese are unaffected. */
const normalizeTitle = (value: string): string => value.trim().toLowerCase()

/**
 * Scores a song against one query.
 * 0 exact title, 1 title starts with the query, 2 title contains it or an alias matches, null no match.
 * Aliases never outrank a primary title, so a search shows the canonical Chinese name first.
 */
const scoreSong = (song: ApiSongRow, query: string): number | null => {
  const titles = [song.name, song.nameJa, song.nameEn, song.nameZh]
  let best: number | null = null
  for (const title of titles) {
    if (title === null) continue
    const value = normalizeTitle(title)
    if (value === query) return 0
    if (value.startsWith(query)) {
      if (best === null || best > 1) best = 1
      continue
    }
    if (value.includes(query) && best === null) best = 2
  }
  for (const alias of song.nameZhAliases ?? []) {
    if (normalizeTitle(alias).includes(query) && best === null) best = 2
  }
  for (const alias of song.aliases ?? []) {
    if (normalizeTitle(alias).includes(query) && best === null) best = 2
  }
  return best
}

/** Whether a producer or series name matches the query, exact matches first. */
const nameScore = (name: string, query: string): number | null => {
  const value = normalizeTitle(name)
  if (value === query) return 0
  if (value.startsWith(query)) return 1
  if (value.includes(query)) return 2
  return null
}

/** Best score across a row's name and its checked translations, so a Chinese or English series name matches. */
const translatedNameScore = (names: readonly (string | null | undefined)[], query: string): number | null => {
  let best: number | null = null
  for (const name of names) {
    if (name === null || name === undefined) continue
    const score = nameScore(name, query)
    if (score === null) continue
    if (score === 0) return 0
    if (best === null || score < best) best = score
  }
  return best
}

/** Producer hit with its page on this site. */
const producerHit = (row: ApiProducerOption): ApiProducerOption & { url: string } => ({
  ...row,
  url: `${API_BASE_URL}/producers/${encodeURIComponent(row.name)}`,
})

/** Series hit with its page on this site. */
const seriesHit = (row: ApiSeriesOption): ApiSeriesOption & { url: string } => ({
  ...row,
  url: `${API_BASE_URL}/series/${row.id}`,
})

const textError = invalidQuery('query', 'q 必须是 1 到 80 个字符')
const searchKinds = z.enum(['all', 'songs', 'producers', 'series', 'song', 'producer'], {
  error: invalidQuery('type', 'type 只能是 all / songs / producers / series'),
})
const querySchema = z.object({
  q: z
    .string({ error: textError })
    .trim()
    .min(1, { error: textError })
    .max(80, { error: textError })
    .meta({
      description: 'Text to look for, 1 to 80 characters.',
      examples: ['Melt'],
    }),
  type: searchKinds
    .default('all')
    .transform((raw) => (raw === 'song' ? 'songs' : raw === 'producer' ? 'producers' : raw))
    .meta({
      description:
        'Which kinds to search: `all`, `songs`, `producers`, `series`. The singular `song` and `producer` are accepted as aliases.',
      examples: ['songs'],
    }),
  limit: wire
    .default(String(DEFAULT_LIMIT))
    .transform((raw) => boundedLimit(raw, DEFAULT_LIMIT, MAX_LIMIT))
    .meta({
      description: `Rows kept per kind. A larger value is clamped to the maximum. Invalid limits use the default. Maximum ${MAX_LIMIT}.`,
      examples: ['25'],
    }),
})

const response = z.strictObject({
  query: z.string().describe('The trimmed query as it was received.'),
  type: searchKinds.exclude(['song', 'producer']).describe('The kind that was searched, in its canonical spelling.'),
  counts: z
    .strictObject({
      songs: z.number(),
      producers: z.number(),
      series: z.number(),
    })
    .describe('How many songs, producers, and series matched, before the limit.'),
  songs: z
    .array(
      songSummarySchema.extend({
        characters: z.array(z.string()),
        producers: z.array(z.string()),
        showCount: z.number(),
        eventCount: z.number(),
        firstYear: z.number().nullable(),
      }),
    )
    .describe(
      'Song rows with the four title fields, `characters`, `producers`, `showCount`, `eventCount`, `firstYear`, and `url`.',
    ),
  producers: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        roles: z.array(z.string()),
        songCount: z.number(),
        url: z.string(),
      }),
    )
    .describe('Producer rows with `id`, `name`, `roles`, `songCount`, and `url`.'),
  series: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        performanceCount: z.number(),
        showCount: z.number(),
        url: z.string(),
      }),
    )
    .describe('Series rows with `id`, `name`, `nameEn`, `nameZh`, `showCount`, and `url`.'),
})

/** Publish the same query transforms and response schema used by the handler. */
export const publicApi = {
  summary: 'Songs, producers, and series matching a name; `type` narrows it, `limit` bounds it',
  reference: 'search',
  errors: {
    '400': {
      cause: '`q` is empty or longer than 80 characters, or `type` is not a known kind.',
      fix: 'Send a shorter query, or one of `all` / `songs` / `producers` / `series`.',
    },
  },
  queryTemplate: 'q={title}',
  query: querySchema,
  response,
  example: {
    query: '1',
    type: 'all',
    counts: { songs: 9, producers: 3, series: 1 },
    songs: [
      {
        id: 8246,
        name: '1/6 -out of the gravity-',
        nameJa: null,
        nameEn: '1/6 -out of the gravity-',
        nameZh: '六分之一',
        nameZhAliases: [],
        aliases: [],
        producer: 'ぼーかりおどP',
        approximate: false,
        url: 'https://mcs.rjiazhen.top/songs/8246',
        characters: [],
        producers: [],
        showCount: 47,
        eventCount: 11,
        firstYear: 2010,
      },
    ],
    producers: [
      {
        id: 'a126',
        name: "19's Sound Factory",
        roles: [],
        songCount: 1,
        url: "https://mcs.rjiazhen.top/producers/19's%20Sound%20Factory",
      },
    ],
    series: [
      {
        id: 900000007,
        name: '初音ミク×TOUCH！WOWOW2014 スペシャルライブ',
        nameEn: 'Hatsune Miku × TOUCH! WOWOW 2014 Special Live',
        nameZh: '初音未来×TOUCH！WOWOW2014 特别演唱会',
        performanceCount: 1,
        showCount: 1,
        url: 'https://mcs.rjiazhen.top/series/900000007',
      },
    ],
  },
} satisfies PublicContract

/**
 * `GET /api/v1/search?q=&type=all|songs|producers|series` — resolve a song, producer, or series.
 * Song titles match the original, Japanese, English, and Chinese names, plus the recorded Chinese and
 * alternate titles (`data/song-aliases.json`); producers and series match their names as a
 * case-insensitive substring.
 *
 * `type` narrows the search to one kind; the singular spellings `song` and `producer` are
 * accepted as aliases. `limit` bounds each result list (default 10, maximum 25).
 */
export const searchResponse = async (params: Record<string, unknown>) => {
  const { q: rawQuery, type, limit } = publicApi.query.parse(params)

  const query = normalizeTitle(rawQuery)
  const rank = await loadApiRank()

  const songMatches: { song: ApiSongRow; score: number }[] = []
  if (type === 'all' || type === 'songs') {
    for (const song of rank.songs) {
      const score = scoreSong(song, query)
      if (score !== null) songMatches.push({ song, score })
    }
    songMatches.sort((left, right) => {
      return left.score - right.score || right.song.show - left.song.show || left.song.id - right.song.id
    })
  }

  const producerMatches: { row: ApiProducerOption; score: number }[] = []
  if (type === 'all' || type === 'producers') {
    for (const row of rank.producers) {
      const score = nameScore(row.name, query)
      if (score !== null) producerMatches.push({ row, score })
    }
    producerMatches.sort((left, right) => {
      return (
        left.score - right.score ||
        right.row.songCount - left.row.songCount ||
        left.row.name.localeCompare(right.row.name, 'ja')
      )
    })
  }

  const seriesMatches: { row: ApiSeriesOption; score: number }[] = []
  if (type === 'all' || type === 'series') {
    for (const row of rank.series) {
      const score = row.id === Number(rawQuery) ? 0 : translatedNameScore([row.name, row.nameEn, row.nameZh], query)
      if (score !== null) seriesMatches.push({ row, score })
    }
    seriesMatches.sort((left, right) => {
      return left.score - right.score || right.row.showCount - left.row.showCount || left.row.id - right.row.id
    })
  }

  return response.parse({
    query: rawQuery,
    type,
    counts: {
      songs: songMatches.length,
      producers: producerMatches.length,
      series: seriesMatches.length,
    },
    songs: songMatches.slice(0, limit).map(({ song }) => ({
      ...songSummary(song),
      characters: song.characters,
      producers: song.producers,
      showCount: song.show,
      eventCount: song.event,
      firstYear: song.firstYear,
    })),
    producers: producerMatches.slice(0, limit).map(({ row }) => producerHit(row)),
    series: seriesMatches.slice(0, limit).map(({ row }) => seriesHit(row)),
  })
}

export default defineEventHandler((event) => searchResponse(getQuery(event)))
