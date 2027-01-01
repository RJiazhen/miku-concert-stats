import { z } from 'zod'
import type { PublicContract } from '../../../shared/public-contract.ts'
import { createError, defineEventHandler, getQuery } from 'h3'
import toursFile from '../../../data/tours.json'
import { emptySongVariantIndex } from '../../../shared/song-variants.ts'
import { buildTimeline, type TimelineOptions } from '../../../shared/timeline.ts'
import { parseTours, tourPathForPerformanceId } from '../../../shared/tours.ts'
import { API_BASE_URL, nameList } from '../../utils/api-songs.ts'
import { includeList, invalidQuery, yearValue, wire } from '../../utils/api-params.ts'

/** Tour registry for performance site URLs in timeline responses. */
const tours = parseTours(toursFile)

/** Absolute site URL for one timeline performance row. */
const performanceUrl = (performanceId: number): string => {
  const path = tourPathForPerformanceId(tours, performanceId) ?? `/shows/${performanceId}`
  return `${API_BASE_URL}${path}`
}

/** Series ids one request may filter by. */
const MAX_SERIES = 20

/** City, character, or producer names one request may filter by. */
const MAX_NAMES = 20

/**
 * Cuts `include` may select.
 *
 * Every cut is part of the default response; naming a subset returns only those cuts, so an
 * agent that needs one chart does not have to read the whole payload. The axis (`years`),
 * the totals, and the excluded counts always travel with the response.
 */
const CUTS = [
  'byYear',
  'seriesByYear',
  'songByYear',
  'characterSongByYear',
  'characterShareByYear',
  'characterTotals',
  'seriesSpans',
  'cityByYear',
  'citySpans',
  'performances',
] as const

/** Reads a flag that defaults to on: only `0` / `false` turn it off. */
const flagDefaultOn = (raw: unknown): boolean => raw !== '0' && raw !== 'false'

/** Reads the opt-in boolean flag: `1` / `true` turn it on. */
const flagOff = (raw: unknown): boolean => raw === '1' || raw === 'true'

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

const baselineSchema = z.enum(['catalog', 'filtered'], {
  error: invalidQuery('baseline', 'newSongBaseline 只能是 catalog 或 filtered'),
})
const weightSchema = z.enum(['per-song', 'split'], {
  error: invalidQuery('characterSongWeight', 'characterSongWeight 只能是 per-song 或 split'),
})
const querySchema = z.object({
  series: wire
    .optional()
    .transform((raw) => seriesFilter(raw))
    .meta({
      description: 'Comma-separated series ids.',
      examples: ['81,82'],
    }),
  yearFrom: yearValue('yearFrom')
    .optional()
    .transform((value) => value ?? null)
    .meta({
      description: 'Four-digit first calendar year; it clips the axis and drops 演出 outside it.',
      examples: ['2015'],
    }),
  yearTo: yearValue('yearTo')
    .optional()
    .transform((value) => value ?? null)
    .meta({
      description: 'Four-digit last calendar year.',
      examples: ['2025'],
    }),
  city: wire
    .optional()
    .transform((raw) => nameList(raw, 'city', MAX_NAMES))
    .meta({
      description: 'Comma-separated Chinese city names, as in `cities.json`.',
      examples: ['东京'],
    }),
  character: wire
    .optional()
    .transform((raw) => nameList(raw, 'character', MAX_NAMES))
    .meta({
      description: 'Comma-separated base character names.',
      examples: ['初音ミク'],
    }),
  producer: wire
    .optional()
    .transform((raw) => nameList(raw, 'producer', MAX_NAMES))
    .meta({
      description: 'Comma-separated producer names.',
      examples: ['kz'],
    }),
  includeBroadcast: wire
    .default('1')
    .transform((raw) => flagDefaultOn(raw))
    .meta({
      description: '`0` or `false` counts live 演出 only.',
      examples: ['0'],
    }),
  mergeVariants: wire
    .default('0')
    .transform((raw) => flagOff(raw))
    .meta({
      description: '`1` folds remixes, remasters, and covers into one song.',
      examples: ['1'],
    }),
  includeSongIds: wire
    .default('0')
    .transform((raw) => flagOff(raw))
    .meta({
      description: '`1` adds the song ids behind every year plus a `songs` name list.',
      examples: ['1'],
    }),
  includePerformances: wire
    .default('1')
    .transform((raw) => flagDefaultOn(raw))
    .meta({
      description: '`0` drops the per-演出 list.',
      examples: ['0'],
    }),
  newSongBaseline: baselineSchema.default('catalog').meta({
    description: '`catalog` or `filtered`.',
    examples: ['filtered'],
  }),
  characterSongWeight: weightSchema.default('per-song').meta({
    description:
      '`per-song` (each song adds 1 to every credited role) or `split` (a chorus song gives each role 1 / number of roles).',
    examples: ['split'],
  }),
  include: wire
    .optional()
    .transform((raw) => includeList(raw, CUTS))
    .meta({
      description:
        'Names the cuts to return: `byYear`, `seriesByYear`, `songByYear`, `characterSongByYear`, `characterShareByYear`, `characterTotals`, `seriesSpans`, `cityByYear`, `citySpans`, `performances`. Omitted returns every cut; naming a subset leaves the other cuts out of the response.',
      examples: ['byYear,cityByYear'],
    }),
})

const response = z.strictObject({
  generatedAt: z.string(),
  catalogVersion: z.string(),
  options: z
    .strictObject({
      includeBroadcast: z.boolean(),
      series: z.array(z.number()).nullable(),
      city: z.array(z.string()),
      character: z.array(z.string()),
      producer: z.array(z.string()),
      yearFrom: z.number().nullable(),
      yearTo: z.number().nullable(),
      mergeVariants: z.boolean(),
      characterSongWeight: weightSchema,
      newSongBaseline: baselineSchema,
    })
    .describe('The filters that were applied, echoed back.'),
  years: z
    .array(z.number())
    .describe('The continuous axis: gap years keep zero values, empty years at either end are omitted.'),
  catalogYears: z
    .strictObject({
      from: z.number().nullable(),
      to: z.number().nullable(),
    })
    .nullable()
    .describe('The catalogue-wide span before the year filter.'),
  totals: z
    .strictObject({
      shows: z.number(),
      performances: z.number(),
    })
    .describe('The 場次 and 演出 totals of the filtered dataset.'),
  excluded: z
    .strictObject({
      undated: z.number(),
      byYear: z.number(),
      unknownCityPerformances: z.number(),
      unknownCityShows: z.number(),
    })
    .describe(
      '演出 dropped for having no usable date, for falling outside the year bounds, and how many 演出 / 場次 have no recognised city.',
    ),
  url: z.string(),
  byYear: z
    .array(
      z.strictObject({
        year: z.number(),
        shows: z.number(),
        performances: z.number(),
      }),
    )
    .optional()
    .describe('One row per year with `shows` (場次) and `performances` (演出).'),
  seriesByYear: z
    .array(
      z.strictObject({
        year: z.number(),
        seriesId: z.number(),
        shows: z.number(),
        performances: z.number(),
        series: z.string(),
        seriesNameEn: z.string(),
        seriesNameZh: z.string(),
      }),
    )
    .optional()
    .describe('One row per series and year, with the series name in three languages.'),
  characterSongByYear: z
    .array(
      z.strictObject({
        year: z.number(),
        name: z.string(),
        count: z.number(),
      }),
    )
    .optional()
    .describe('Distinct-song count per character bucket and year.'),
  characterShareByYear: z
    .array(
      z.strictObject({
        year: z.number(),
        name: z.string(),
        share: z.number(),
      }),
    )
    .optional()
    .describe("Each character bucket's share of that year's character songs."),
  characterTotals: z
    .array(
      z.strictObject({
        name: z.string(),
        count: z.number(),
      }),
    )
    .optional()
    .describe('The character buckets ranked over the whole filtered dataset.'),
  songByYear: z
    .array(
      z.strictObject({
        year: z.number(),
        newSongs: z.number(),
        returning: z.number(),
        distinctSongs: z.number(),
        newRatio: z.number().nullable(),
        newSongIds: z.array(z.number()).optional(),
        returningSongIds: z.array(z.number()).optional(),
      }),
    )
    .optional()
    .describe('One row per year with `newSongs`, `returning`, `distinctSongs`, and `newRatio`.'),
  seriesSpans: z
    .array(
      z.strictObject({
        seriesId: z.number(),
        firstYear: z.number().nullable(),
        lastYear: z.number().nullable(),
        performances: z.number(),
        shows: z.number(),
        series: z.string(),
        seriesNameEn: z.string(),
        seriesNameZh: z.string(),
      }),
    )
    .optional()
    .describe("Each series' first and last year."),
  cityByYear: z
    .array(
      z.strictObject({
        year: z.number(),
        cities: z.number(),
        newCities: z.number(),
        domestic: z.number(),
        overseas: z.number(),
        online: z.number(),
        unknownCountry: z.number(),
        overseasRatio: z.number().nullable(),
      }),
    )
    .optional()
    .describe('Japan / abroad / unknown country per year, with `newCities` and `overseasRatio`.'),
  citySpans: z
    .array(
      z.strictObject({
        city: z.string(),
        firstYear: z.number().nullable(),
        lastYear: z.number().nullable(),
        performances: z.number(),
        shows: z.number(),
      }),
    )
    .optional()
    .describe('Per-city first and last year.'),
  performances: z
    .array(
      z.strictObject({
        id: z.number(),
        year: z.number(),
        seriesId: z.number(),
        startDate: z.string().nullable(),
        shows: z.number(),
        name: z.string(),
        nameJa: z.string().nullable(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        series: z.string(),
        seriesNameEn: z.string(),
        seriesNameZh: z.string(),
        url: z.string(),
      }),
    )
    .optional()
    .describe('Every included 演出, oldest first, with its year, series, dates, 場次 count, and page `url`.'),
  songs: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameJa: z.string().nullable(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
      }),
    )
    .optional(),
})

/** Publish the same query transforms and response schema used by the handler. */
export const publicApi = {
  summary:
    'Year-by-year 场次 / 演出, series stacking, character appearances, new vs returning songs, series spans, city coverage',
  reference: 'timeline',
  errors: {
    '400': {
      cause:
        'An unknown series id or character name, a year bound that is not four digits, a reversed year range, or an invalid `characterSongWeight` / `newSongBaseline`.',
      fix: 'Resolve series ids and character names with `series.json` / `filters.json` first.',
    },
  },
  queryTemplate: 'mode=show&yearFrom=2015&yearTo=2025',
  query: querySchema,
  response,
  example: {
    generatedAt: '2027-01-01T01:16:09.999Z',
    catalogVersion: 'd7e8accd81ca6330',
    options: {
      includeBroadcast: true,
      series: null,
      city: [],
      character: [],
      producer: [],
      yearFrom: null,
      yearTo: null,
      mergeVariants: false,
      characterSongWeight: 'per-song',
      newSongBaseline: 'catalog',
    },
    years: [2009],
    catalogYears: { from: 2009, to: 2027 },
    totals: { shows: 488, performances: 227 },
    excluded: { undated: 13, byYear: 0, unknownCityPerformances: 0, unknownCityShows: 0 },
    url: 'https://mcs.rjiazhen.top/timeline',
    byYear: [{ year: 2009, shows: 1, performances: 1 }],
  },
} satisfies PublicContract

/**
 * `GET /api/v1/timeline` — the annual series drawn by `/timeline`, aggregated with the
 * page's own `buildTimeline` so both give the same numbers.
 *
 * Unlike the song ranking, the page counts livestream / online / VR 演出 by default, so
 * `includeBroadcast` defaults to on here; pass `includeBroadcast=0` to count live shows only.
 * Every filter is optional; an omitted filter keeps every row, exactly like the page.
 *
 * `include` names the cuts the caller needs (`byYear`, `seriesByYear`, `songByYear`,
 * `characterSongByYear`, `characterShareByYear`, `characterTotals`, `seriesSpans`, `cityByYear`,
 * `citySpans`, `performances`). Omitting it returns every cut; naming a subset returns only
 * those, so one chart does not cost the whole payload.
 */
export const timelineResponse = async (params: Record<string, unknown>) => {
  const {
    series,
    yearFrom,
    yearTo,
    city: cityNames,
    character: characters,
    producer: producers,
    includeBroadcast,
    mergeVariants,
    includeSongIds,
    includePerformances,
    newSongBaseline: baseline,
    characterSongWeight: songWeight,
    include: cuts,
  } = publicApi.query.parse(params)

  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid year range', message: 'yearFrom 不能大于 yearTo' })
  }

  const { loadTimelineApi } = await import('../../utils/api-timeline.ts')
  const data = await loadTimelineApi()
  const knownSeries = new Set(data.asset.series.map((row) => row.id))
  const unknownSeries = (series ?? []).filter((id) => !knownSeries.has(id))
  if (unknownSeries.length > 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Unknown series',
      message: `未知系列 id：${unknownSeries.join(', ')}；先用 /api/v1/series.json 查询`,
    })
  }
  const knownCharacters = new Set(data.characters.map((rule) => rule.name))
  const unknownCharacters = characters.filter((name) => !knownCharacters.has(name))
  if (unknownCharacters.length > 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Unknown character',
      message: `未知角色：${unknownCharacters.join(', ')}；角色名见 /api/v1/filters.json`,
    })
  }

  const options: TimelineOptions = {
    includeBroadcast,
    seriesIds: series ?? [],
    cityNames,
    producers,
    characters,
    yearFrom,
    yearTo,
    variants: mergeVariants ? data.variants : emptySongVariantIndex(),
    characterRules: data.characters,
    characterSongWeight: songWeight,
    cityIndex: data.cityIndex,
    newSongBaseline: baseline,
  }
  const current = buildTimeline(data.catalog, options)
  const seriesById = new Map(data.asset.series.map((row) => [row.id, row]))
  const nameOf = (id: number): string => seriesById.get(id)?.name ?? String(id)
  /** English and Chinese series name of one id, for rows that only carry the catalog spelling. */
  const seriesNamesOf = (id: number): { seriesNameEn: string; seriesNameZh: string } => {
    const row = seriesById.get(id)
    return { seriesNameEn: row?.nameEn ?? nameOf(id), seriesNameZh: row?.nameZh ?? nameOf(id) }
  }
  const performanceById = new Map(data.asset.performances.map((row) => [row.id, row]))

  /** Whether one cut travels with the response; an omitted `include` keeps every cut. */
  const keeps = (cut: (typeof CUTS)[number]): boolean => cuts === null || cuts.includes(cut)

  const payload: Record<string, unknown> = {
    generatedAt: data.asset.generatedAt,
    catalogVersion: data.asset.catalogVersion,
    options: {
      includeBroadcast,
      series,
      city: cityNames,
      character: characters,
      producer: producers,
      yearFrom,
      yearTo,
      mergeVariants,
      characterSongWeight: songWeight,
      newSongBaseline: baseline,
    },
    years: current.years,
    catalogYears: current.catalogYears,
    totals: current.totals,
    excluded: {
      undated: current.excludedUndated,
      byYear: current.excludedByYear,
      unknownCityPerformances: current.unknownCityPerformances,
      unknownCityShows: current.unknownCityShows,
    },
    url: `${API_BASE_URL}/timeline`,
  }

  if (keeps('byYear')) payload.byYear = current.byYear
  if (keeps('seriesByYear')) {
    payload.seriesByYear = current.seriesByYear.map((row) => ({
      ...row,
      series: nameOf(row.seriesId),
      ...seriesNamesOf(row.seriesId),
    }))
  }
  if (keeps('characterSongByYear')) payload.characterSongByYear = current.characterSongByYear
  if (keeps('characterShareByYear')) payload.characterShareByYear = current.characterShareByYear
  if (keeps('characterTotals')) payload.characterTotals = current.characterTotals
  if (keeps('songByYear')) {
    payload.songByYear = current.songByYear.map((row) =>
      includeSongIds
        ? row
        : {
            year: row.year,
            newSongs: row.newSongs,
            returning: row.returning,
            distinctSongs: row.distinctSongs,
            newRatio: row.newRatio,
          },
    )
  }
  if (keeps('seriesSpans')) {
    payload.seriesSpans = current.seriesSpans.map((row) => ({
      ...row,
      series: nameOf(row.seriesId),
      ...seriesNamesOf(row.seriesId),
    }))
  }
  if (keeps('cityByYear')) payload.cityByYear = current.cityByYear
  if (keeps('citySpans')) payload.citySpans = current.citySpans
  if (keeps('performances') && includePerformances) {
    payload.performances = current.performances.map((row) => {
      const performance = performanceById.get(row.id)
      return {
        ...row,
        name: performance?.name ?? String(row.id),
        nameJa: performance?.nameJa ?? null,
        nameEn: performance?.nameEn ?? performance?.name ?? String(row.id),
        nameZh: performance?.nameZh ?? performance?.name ?? String(row.id),
        series: nameOf(row.seriesId),
        ...seriesNamesOf(row.seriesId),
        url: performanceUrl(row.id),
      }
    })
  }

  if (includeSongIds && keeps('songByYear')) {
    const referenced = new Set<number>()
    for (const row of current.songByYear) {
      for (const id of row.newSongIds) referenced.add(id)
      for (const id of row.returningSongIds) referenced.add(id)
    }
    payload.songs = [...referenced]
      .sort((left, right) => left - right)
      .flatMap((id) => {
        const song = data.songNames.get(id)
        return song === undefined ? [] : [{ id, ...song }]
      })
  }

  return response.parse(payload)
}

export default defineEventHandler((event) => timelineResponse(getQuery(event)))
