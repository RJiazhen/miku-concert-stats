import { invalidQuery, wire, yearValue } from '../../utils/api-params.ts'
import { z } from 'zod'
import type { PublicContract } from '../../../shared/public-contract.ts'
import { defineEventHandler, getQuery } from 'h3'
import { boundedLimit, loadApiSongs, songSummary, songSummarySchema } from '../../utils/api-songs.ts'

/** Page size when the caller does not pass `limit`. */
const DEFAULT_LIMIT = 100

/** Largest debut list a caller may request. */
const MAX_LIMIT = 200

const seriesError = invalidQuery('series', 'series 必须是系列 id')
const querySchema = z.object({
  year: yearValue('year').meta({
    description: 'Four-digit year to look for.',
    examples: ['2024'],
  }),
  series: z
    .string({ error: seriesError })
    .trim()
    .regex(/^\d+$/, { error: seriesError })
    .optional()
    .transform((raw) => (raw === undefined ? null : Number(raw)))
    .meta({
      description: "Series id; the year is then read as that series' year, not the calendar year.",
      examples: ['81'],
    }),
  limit: wire
    .default(String(DEFAULT_LIMIT))
    .transform((raw) => boundedLimit(raw, DEFAULT_LIMIT, MAX_LIMIT))
    .meta({
      description: `Rows in the page. A larger value is clamped to the maximum. Invalid limits use the default. Maximum ${MAX_LIMIT}.`,
      examples: ['200'],
    }),
})

const response = z.strictObject({
  year: z.number().describe('The year that was asked for.'),
  series: z.number().nullable().describe('The series id that was asked for, or `null`.'),
  count: z.number().describe('How many songs matched, before the page.'),
  songs: z
    .array(
      songSummarySchema.extend({
        showCount: z.number(),
        eventCount: z.number(),
        firstYear: z.number().nullable(),
        firstSeriesYear: z.number().nullable(),
      }),
    )
    .describe(
      'One row per song with the four title fields, `showCount`, `eventCount`, `firstYear`, `firstSeriesYear`, and `url`.',
    ),
})

/** Publish the same query transforms and response schema used by the handler. */
export const publicApi = {
  summary: 'Songs first performed in a year or a series year',
  reference: 'debuts',
  errors: {
    '400': {
      cause: '`year` is missing or is not a four-digit year, or `series` is not a series id.',
      fix: 'Send a four-digit year, and resolve the series id with `series.json` or `filters.json`.',
    },
  },
  queryTemplate: 'year=2024',
  query: querySchema,
  response,
  example: {
    year: 2024,
    series: null,
    count: 34,
    songs: [
      {
        id: 540085,
        name: 'M@GICAL☆CURE! LOVE ♥ SHOT!',
        nameJa: null,
        nameEn: 'M@GICAL☆CURE! LOVE ♥ SHOT!',
        nameZh: null,
        nameZhAliases: [],
        aliases: [],
        producer: 'SAWTOWNE',
        approximate: false,
        url: 'https://mcs.rjiazhen.top/songs/540085',
        showCount: 76,
        eventCount: 63,
        firstYear: 2024,
        firstSeriesYear: null,
      },
    ],
  },
} satisfies PublicContract

/**
 * `GET /api/v1/debuts?year=` — songs whose first recorded appearance was that year.
 * With `series=81`, the first appearance inside that series uses its series year (`seriesNumber`).
 */
export const debutsResponse = async (params: Record<string, unknown>) => {
  const { year, series, limit } = publicApi.query.parse(params)

  const songs = await loadApiSongs()
  const matches = songs.filter((song) => {
    if (series !== null) return song.firstSeries[String(series)] === year
    return song.firstYear === year
  })
  matches.sort((left, right) => right.show - left.show || left.id - right.id)
  return response.parse({
    year,
    series,
    count: matches.length,
    songs: matches.slice(0, limit).map((song) => ({
      ...songSummary(song),
      showCount: song.show,
      eventCount: song.event,
      firstYear: song.firstYear,
      firstSeriesYear: series === null ? null : (song.firstSeries[String(series)] ?? null),
    })),
  })
}

export default defineEventHandler((event) => debutsResponse(getQuery(event)))
