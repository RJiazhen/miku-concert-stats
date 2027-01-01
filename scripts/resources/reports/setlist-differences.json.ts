import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const comparison = z.strictObject({
  scope: z.string(),
  seriesId: z.number(),
  seriesName: z.string(),
  seriesNumber: z.number().nullable(),
  leftId: z.number(),
  rightId: z.number(),
  left: z.strictObject({
    songListId: z.number(),
    itemCount: z.number(),
    uniqueSongs: z.number(),
    notedCount: z.number(),
    encoreStart: z.number().nullable(),
    mainCount: z.number(),
    encoreCount: z.number(),
    daySpecific: z.number(),
  }),
  right: z.strictObject({
    songListId: z.number(),
    itemCount: z.number(),
    uniqueSongs: z.number(),
    notedCount: z.number(),
    encoreStart: z.number().nullable(),
    mainCount: z.number(),
    encoreCount: z.number(),
    daySpecific: z.number(),
  }),
  countDelta: z.number(),
  shared: z.number(),
  onlyLeft: z.array(
    z.strictObject({
      id: z.number(),
      name: z.string(),
      nameJa: z.string().nullable(),
      nameEn: z.string().nullable(),
      nameZh: z.string().nullable(),
    }),
  ),
  onlyRight: z.array(
    z.strictObject({
      id: z.number(),
      name: z.string(),
      nameJa: z.string().nullable(),
      nameEn: z.string().nullable(),
      nameZh: z.string().nullable(),
    }),
  ),
  lcsRatio: z.number(),
  mainDelta: z.number(),
  encoreDelta: z.number(),
  daySpecificDelta: z.number(),
  orderChanged: z.boolean(),
  merged: z.boolean(),
  severity: z.string(),
  suggestion: z.string(),
})

const response = z.strictObject({
  generatedAt: z.string(),
  catalogVersion: z.string(),
  summary: z
    .strictObject({
      'segment-differs': z.number(),
      'count-differs': z.number(),
      'probably-different-program': z.number(),
      'order-only': z.number(),
      identical: z.number(),
    })
    .describe('How many pairs were compared and how many differ.'),
  pairCount: z.number(),
  mergedPairCount: z.number(),
  editions: z
    .array(comparison)
    .describe(
      'One entry per same-series-year pair, with `severity`, the LCS ratio, and the songs only one side performed.',
    ),
  adjacentEditions: z
    .array(comparison)
    .describe('The same comparison between consecutive series years, for reference only.'),
  note: z.string().nullable(),
})

export default {
  key: 'setlistDifferences',
  summary: 'Setlist difference report by series year',
  reference: 'reports',
  response,
  example: {
    generatedAt: '2027-01-01T01:16:09.999Z',
    catalogVersion: 'd7e8accd81ca6330',
    summary: {
      'segment-differs': 6,
      'count-differs': 12,
      'probably-different-program': 63,
      'order-only': 0,
      identical: 10,
    },
    pairCount: 33,
    mergedPairCount: 17,
    editions: [],
    adjacentEditions: [],
    note: '同一系列年度的歌单两两对比，分级见 summary；相邻系列年度只作参考。',
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ generatedAt, version, diffReport, pairPayload }) => [
    {
      body: {
        generatedAt,
        catalogVersion: version,
        summary: diffReport.summary,
        pairCount: diffReport.pairCount,
        mergedPairCount: diffReport.mergedPairCount,
        editions: diffReport.editions.map(pairPayload),
        adjacentEditions: diffReport.adjacentEditions.map(pairPayload),
        note: '同一系列年度的歌单两两对比，分级见 summary；相邻系列年度只作参考。',
      },
    },
  ],
} satisfies Resource
