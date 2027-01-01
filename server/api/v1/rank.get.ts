import { z } from 'zod'
import type { PublicContract } from '../../../shared/public-contract.ts'
import { createError, defineEventHandler, getQuery } from 'h3'
import type { ApiSongRow } from '../../../shared/api-types.ts'
import { boundedLimit, loadApiSongs, nameList, songSummary, songSummarySchema } from '../../utils/api-songs.ts'
import { includeList, offsetParameter, invalidQuery, yearValue, wire } from '../../utils/api-params.ts'

const modes = z.enum(['show', 'event'], { error: invalidQuery('mode', 'mode 只能是 show 或 event') })
const sortColumns = ['count', 'show', 'event', 'firstYear', 'lastYear', 'id', 'name'] as const
const sortKeys = z.enum(sortColumns, { error: invalidQuery('sort', 'sort 只能是 ' + sortColumns.join(' / ')) })
const orders = z.enum(['asc', 'desc'], { error: invalidQuery('order', 'order 只能是 asc 或 desc') })
type RankingMode = z.output<typeof modes>
type SortKey = z.output<typeof sortKeys>

/** Page size when the caller does not pass `limit`. */
const DEFAULT_LIMIT = 20

/** Largest ranking page a caller may request. */
const MAX_LIMIT = 100

/** Series ids one request may filter by. */
const MAX_SERIES = 20

/** Character or producer names one request may filter by. */
const MAX_NAMES = 20

/** Row sections `include` may keep; every other row field is always returned. */
const ROW_SECTIONS = ['characters', 'producers'] as const

/** Reads a boolean flag: `1` / `true` turn it on, anything else off. */
const flag = (raw: unknown): boolean => raw === '1' || raw === 'true'

/** Reads `series=81,82` into unique positive ids, or null when omitted. */
const seriesFilter = (raw: unknown): number[] | null => {
  if (raw === undefined) return null
  if (typeof raw !== 'string' || raw.trim() === '') return null
  const ids = raw.split(',').map((part) => Number(part.trim()))
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid series', message: 'series 必须是逗号分隔的系列 id' })
  }
  if (ids.length > MAX_SERIES) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid series', message: `series 最多 ${MAX_SERIES} 个` })
  }
  return [...new Set(ids)]
}

/** Numbers of one song under the active broadcast filter and the active series or year filter. */
type Counts = {
  count: number
  show: number
  event: number
  firstYear: number | null
  lastYear: number | null
}

/** Sums `[showCount, eventCount]` pairs over the requested series. */
const seriesCounts = (song: ApiSongRow, series: readonly number[], alt: boolean): [number, number] => {
  const source = alt && song.withBroadcast !== undefined ? song.withBroadcast.series : song.series
  let show = 0
  let event = 0
  for (const id of series) {
    const pair = source[String(id)]
    if (pair === undefined) continue
    show += pair[0]
    event += pair[1]
  }
  return [show, event]
}

/** Sums `[showCount, eventCount]` pairs over a calendar-year range. */
const yearCounts = (song: ApiSongRow, from: number | null, to: number | null, alt: boolean): [number, number] => {
  const source = alt && song.withBroadcast !== undefined ? song.withBroadcast.year : song.year
  let show = 0
  let event = 0
  for (const [key, pair] of Object.entries(source)) {
    const year = Number(key)
    if (from !== null && year < from) continue
    if (to !== null && year > to) continue
    show += pair[0]
    event += pair[1]
  }
  return [show, event]
}

/** Counts and year range of one song under the active filters. */
const countsOf = (input: {
  song: ApiSongRow
  mode: RankingMode
  series: readonly number[] | null
  yearFrom: number | null
  yearTo: number | null
  alt: boolean
}): Counts => {
  const { song, mode, series, yearFrom, yearTo, alt } = input
  const index = mode === 'show' ? 0 : 1
  const totals = alt && song.withBroadcast !== undefined ? song.withBroadcast : song
  let pair: [number, number]
  if (series !== null) pair = seriesCounts(song, series, alt)
  else if (yearFrom !== null || yearTo !== null) pair = yearCounts(song, yearFrom, yearTo, alt)
  else pair = [totals.show, totals.event]
  return {
    count: pair[index] ?? 0,
    show: pair[0],
    event: pair[1],
    firstYear: totals.firstYear,
    lastYear: totals.lastYear,
  }
}

/** Comparator for one sort column. */
const compareBy = (key: SortKey, order: 'asc' | 'desc') => {
  const direction = order === 'asc' ? 1 : -1
  return (left: { song: ApiSongRow; counts: Counts }, right: { song: ApiSongRow; counts: Counts }): number => {
    let primary: number
    if (key === 'name') {
      return left.song.name.localeCompare(right.song.name, 'ja') * direction
    }
    if (key === 'id') primary = left.song.id - right.song.id
    else if (key === 'firstYear') primary = (left.counts.firstYear ?? 9999) - (right.counts.firstYear ?? 9999)
    else if (key === 'lastYear') primary = (left.counts.lastYear ?? 0) - (right.counts.lastYear ?? 0)
    else primary = left.counts[key] - right.counts[key]
    return primary * direction || left.song.id - right.song.id
  }
}

const querySchema = z.object({
  mode: modes.default('show').meta({
    description: '`show` counts every 場次, `event` counts every 演出 at most once.',
    examples: ['event'],
  }),
  series: wire
    .optional()
    .transform((raw) => seriesFilter(raw))
    .meta({
      description: 'Comma-separated series ids. Cannot be combined with the year bounds.',
      examples: ['81,82'],
    }),
  yearFrom: yearValue('yearFrom')
    .optional()
    .transform((value) => value ?? null)
    .meta({
      description: 'Four-digit first calendar year.',
      examples: ['2015'],
    }),
  yearTo: yearValue('yearTo')
    .optional()
    .transform((value) => value ?? null)
    .meta({
      description: 'Four-digit last calendar year.',
      examples: ['2025'],
    }),
  character: wire
    .optional()
    .transform((raw) => nameList(raw, 'character', MAX_NAMES))
    .meta({
      description: 'Comma-separated canonical character names, as in `filters.json`.',
      examples: ['初音ミク,KAITO'],
    }),
  producer: wire
    .optional()
    .transform((raw) => nameList(raw, 'producer', MAX_NAMES))
    .meta({
      description: 'Comma-separated producer names, as in `filters.json`.',
      examples: ['kz'],
    }),
  includeBroadcast: wire
    .default('0')
    .transform((raw) => flag(raw))
    .meta({
      description: '`1` counts livestream / online / VR 演出 as well.',
      examples: ['1'],
    }),
  includeMedleyComponents: wire
    .default('0')
    .transform((raw) => flag(raw))
    .meta({
      description: 'Accepted for parity; it changes nothing today.',
      examples: ['1'],
    }),
  sort: sortKeys.default('count').meta({
    description: '`count` / `show` / `event` / `firstYear` / `lastYear` / `id` / `name`.',
    examples: ['firstYear'],
  }),
  order: orders.default('desc').meta({
    description: '`asc` or `desc`.',
    examples: ['asc'],
  }),
  include: wire
    .optional()
    .transform((raw) => includeList(raw, ROW_SECTIONS))
    .meta({
      description:
        'Names the row sections to keep: `characters`, `producers`. Omitted keeps both; naming one leaves the other out of every row.',
      examples: ['characters'],
    }),
  offset: wire
    .default('0')
    .transform((raw) => offsetParameter(raw))
    .meta({
      description:
        'Rows skipped before the page starts, so a caller can walk a long ranking without asking for a bigger page.',
      examples: ['20'],
    }),
  limit: wire
    .default(String(DEFAULT_LIMIT))
    .transform((raw) => boundedLimit(raw, DEFAULT_LIMIT, MAX_LIMIT))
    .meta({
      description: `Rows in the page. A larger value is clamped to the maximum. Invalid limits use the default. Maximum ${MAX_LIMIT}.`,
      examples: ['50'],
    }),
})

const response = z.strictObject({
  mode: modes.describe('The counting mode the numbers use.'),
  series: z.array(z.number()).nullable().describe('The series filter as ids, or `null`.'),
  yearFrom: z.number().nullable(),
  yearTo: z.number().nullable(),
  character: z.array(z.string()).describe('The character filter as canonical names.'),
  producer: z.array(z.string()).describe('The producer filter as names.'),
  includeBroadcast: z.boolean().describe('Whether broadcast 演出 were counted.'),
  includeMedleyComponents: z.boolean(),
  sort: sortKeys.describe('The sort column.'),
  order: orders.describe('The sort direction.'),
  limit: z.number().describe('The page size that was used.'),
  offset: z.number().describe('How many rows were skipped before the page.'),
  count: z.number().describe('How many songs matched the filter, before the page.'),
  songs: z
    .array(
      songSummarySchema.extend({
        characters: z.array(z.string()).optional(),
        producers: z.array(z.string()).optional(),
        count: z.number(),
        showCount: z.number(),
        eventCount: z.number(),
        firstYear: z.number().nullable(),
        lastYear: z.number().nullable(),
      }),
    )
    .describe(
      'One row per song with the four title fields, `count`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `characters`, `producers`, and `url`.',
    ),
})

/** Publish the same query transforms and response schema used by the handler. */
export const publicApi = {
  summary: 'Most performed songs; every site filter is supported',
  reference: 'rank',
  errors: {
    '400': {
      cause:
        '`series` is combined with `yearFrom` / `yearTo`, the year bounds run backwards, or a value is not a valid mode, sort, order, series id, or year.',
      fix: 'Send one filter at a time and check the value against the table above.',
    },
  },
  queryTemplate: 'mode=show&limit=20',
  query: querySchema,
  response,
  example: {
    mode: 'show',
    series: null,
    yearFrom: null,
    yearTo: null,
    character: [],
    producer: [],
    includeBroadcast: false,
    includeMedleyComponents: false,
    sort: 'count',
    order: 'desc',
    limit: 100,
    offset: 0,
    count: 549,
    songs: [
      {
        id: 8395,
        name: 'Tell Your World',
        nameJa: null,
        nameEn: 'Tell Your World',
        nameZh: null,
        nameZhAliases: [],
        aliases: [],
        producer: 'kz',
        approximate: false,
        url: 'https://mcs.rjiazhen.top/songs/8395',
        characters: [],
        producers: [],
        count: 236,
        showCount: 236,
        eventCount: 112,
        firstYear: 2012,
        lastYear: 2026,
      },
    ],
  },
} satisfies PublicContract

/**
 * `GET /api/v1/rank` — most performed songs, with the same filters as the site's ranking page:
 * counting mode, series, calendar years, characters, producers, and whether to include
 * livestream / VR 演出. `includeMedleyComponents` is accepted for parity but changes nothing,
 * because the derived layer already expands every medley into its parts.
 *
 * `include` narrows each row to the named sections (`characters`, `producers`); `offset` skips
 * rows so a caller can page through a long ranking without asking for a bigger page.
 */
export const rankResponse = async (params: Record<string, unknown>) => {
  const {
    mode,
    series,
    yearFrom,
    yearTo,
    character: characters,
    producer: producers,
    includeBroadcast: alt,
    includeMedleyComponents,
    sort,
    order,
    include: sections,
    offset,
    limit,
  } = publicApi.query.parse(params)

  if (series !== null && (yearFrom !== null || yearTo !== null)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid filter',
      message: 'series 不能与 yearFrom / yearTo 同时使用',
    })
  }
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid year range', message: 'yearFrom 不能大于 yearTo' })
  }
  const songs = await loadApiSongs()
  const ranked = songs
    .filter((song) => characters.length === 0 || characters.some((name) => song.characters.includes(name)))
    .filter((song) => producers.length === 0 || producers.some((name) => song.producers.includes(name)))
    .map((song) => ({ song, counts: countsOf({ song, mode, series, yearFrom, yearTo, alt }) }))
    .filter((row) => row.counts.count > 0)
  ranked.sort(compareBy(sort, order))
  const keepCharacters = sections === null || sections.includes('characters')
  const keepProducers = sections === null || sections.includes('producers')
  return response.parse({
    mode,
    series,
    yearFrom,
    yearTo,
    character: characters,
    producer: producers,
    includeBroadcast: alt,
    includeMedleyComponents,
    sort,
    order,
    limit,
    offset,
    count: ranked.length,
    songs: ranked.slice(offset, offset + limit).map(({ song, counts }) => ({
      ...songSummary(song),
      ...(keepCharacters ? { characters: song.characters } : {}),
      ...(keepProducers ? { producers: song.producers } : {}),
      count: counts.count,
      showCount: counts.show,
      eventCount: counts.event,
      firstYear: counts.firstYear,
      lastYear: counts.lastYear,
    })),
  })
}

export default defineEventHandler((event) => rankResponse(getQuery(event)))
