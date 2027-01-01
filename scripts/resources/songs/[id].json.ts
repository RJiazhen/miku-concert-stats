import { songRow } from '../songs.json.ts'
import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const response = z.strictObject({
  song: songRow.describe('The song summary, with `category` and `firstPerformance` added.'),
  counts: z
    .strictObject({
      show: z.number(),
      event: z.number(),
      performanceCount: z.number(),
      seriesCount: z.number(),
      firstYear: z.number().nullable(),
      lastYear: z.number().nullable(),
      approximate: z.boolean(),
      reasons: z.array(z.string()),
      withBroadcast: z
        .strictObject({
          show: z.number(),
          event: z.number(),
        })
        .nullable(),
    })
    .describe(
      '`show` and `event` totals, the number of 演出 and series, the year range, `approximate` with its `reasons`, and `withBroadcast`.',
    ),
  bySeries: z
    .array(
      z.strictObject({
        seriesId: z.number(),
        name: z.string(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        url: z.string(),
        showCount: z.number(),
        eventCount: z.number(),
        firstSeriesNumber: z.number().nullable(),
        lastSeriesNumber: z.number().nullable(),
      }),
    )
    .describe(
      'One row per series with `seriesId`, the three series names, `showCount`, `eventCount`, and the first and last series number.',
    ),
  byYear: z
    .array(
      z.strictObject({
        year: z.number(),
        showCount: z.number(),
        eventCount: z.number(),
      }),
    )
    .describe('One row per year with `year`, `showCount`, and `eventCount`.'),
  performances: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameJa: z.string().nullable(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        startDate: z.string().nullable(),
        seriesId: z.number(),
        seriesNumber: z.number().nullable(),
        url: z.string(),
        showKeys: z.array(z.string()),
        showCount: z.number(),
        coverage: z
          .strictObject({
            total: z.number(),
            covered: z.number(),
            labels: z.array(z.string()),
          })
          .nullable(),
        approximate: z.boolean(),
        reasons: z.array(z.string()),
      }),
    )
    .describe('Every 演出 the song appeared in, with `showKeys`, `showCount`, `coverage`, `approximate`, and `url`.'),
  variants: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameJa: z.string().nullable(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        kind: z.string().nullable(),
        note: z.string().nullable(),
      }),
    )
    .describe('Remixes, remasters, voicebank versions, covers, or language versions already folded into this song.'),
  videos: z
    .array(
      z.strictObject({
        vocadbPvId: z.number(),
        songId: z.number(),
        platform: z.string(),
        url: z.string(),
        title: z.string().nullable(),
        author: z.string().nullable(),
        pvType: z.string(),
        publishDate: z.string().nullable(),
        disabled: z.boolean(),
      }),
    )
    .describe('PVs with `platform`, `title`, `publishDate`, and `latestSnapshot`.'),
  sourceUrl: z.string().nullable().describe('Where the catalogue took the song from.'),
  url: z.string().describe('The song page on this site.'),
})

export default {
  key: 'song',
  summary: 'One song: counts, breakdowns, every 演出, coverage, variants, PVs',
  reference: 'songs',
  errors: {
    '404': {
      cause: 'No song has that id.',
      fix: 'Resolve the id with `search` or `filters.json`; never build one yourself.',
    },
  },
  id: z
    .number()
    .int()
    .meta({ description: 'Catalogue identifier from the list response.', examples: [1322] }),
  response,
  example: {
    song: {
      id: 1322,
      name: 'メルト',
      nameJa: 'メルト',
      nameEn: 'Melt',
      nameZh: '融化',
      producer: 'ryo',
      producers: [],
      characters: [],
      category: 'vocaloid',
      categoryLabel: 'VOCALOID 歌曲',
      publishDate: '2007-12-07',
      showCount: 105,
      eventCount: 67,
      performanceCount: 67,
      seriesCount: 9,
      firstYear: 2009,
      lastYear: 2026,
      approximate: false,
      firstPerformance: {
        id: 3000000002,
        name: "ミクFES '09（夏）",
        nameJa: "ミクFES '09（夏）",
        nameEn: "MikuFES '09（夏）",
        nameZh: "初音未来FES '09（夏）",
        startDate: '2009-08-31',
      },
      variantCount: 0,
      sourceUrl: 'https://vocadb.net/S/1322',
      url: 'https://mcs.rjiazhen.top/songs/1322',
    },
    counts: {
      show: 105,
      event: 67,
      performanceCount: 67,
      seriesCount: 9,
      firstYear: 2009,
      lastYear: 2026,
      approximate: false,
      reasons: [],
      withBroadcast: null,
    },
    bySeries: [
      {
        seriesId: 82,
        name: 'MIKU EXPO',
        nameEn: 'MIKU EXPO',
        nameZh: 'MIKU EXPO',
        url: 'https://mcs.rjiazhen.top/series/82',
        showCount: 35,
        eventCount: 29,
        firstSeriesNumber: 2014,
        lastSeriesNumber: 2025,
      },
    ],
    byYear: [{ year: 2026, showCount: 3, eventCount: 2 }],
    performances: [
      {
        id: 12940,
        name: '初音ミク×鼓童スペシャルライブ～響演～',
        nameJa: '初音ミク×鼓童スペシャルライブ～響演～',
        nameEn: 'Hatsune Miku × Kodoスペシャルライブ～響演～',
        nameZh: '初音未来×鼓童スペシャルライブ～響演～',
        startDate: '2026-11-20',
        seriesId: 255,
        seriesNumber: 2026,
        url: 'https://mcs.rjiazhen.top/tours/hatsune-miku-x-kodo-2026#p-12940',
        showKeys: [],
        showCount: 2,
        coverage: { total: 2, covered: 2, labels: [] },
        approximate: false,
        reasons: [],
      },
    ],
    variants: [],
    videos: [
      {
        vocadbPvId: 106710,
        songId: 1322,
        platform: 'niconico',
        url: 'http://www.nicovideo.jp/watch/sm1715919',
        title: '初音ミク　が　オリジナル曲を歌ってくれたよ「メルト」',
        author: 'ryo',
        pvType: 'Original',
        publishDate: '2007-12-07',
        disabled: false,
      },
    ],
    sourceUrl: 'https://vocadb.net/S/1322',
    url: 'https://mcs.rjiazhen.top/songs/1322',
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ songDetails }) => songDetails,
} satisfies Resource
