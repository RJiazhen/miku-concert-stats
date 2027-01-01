import { z } from 'zod'
import type { Resource } from '../resource.ts'

export const seriesRow = z.strictObject({
  id: z.number(),
  name: z.string(),
  nameJa: z.string().nullable(),
  nameEn: z.string().nullable(),
  nameZh: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  performanceCount: z.number(),
  showCount: z.number(),
  firstYear: z.number().nullable(),
  lastYear: z.number().nullable(),
  url: z.string(),
})

const response = z.strictObject({
  series: z
    .array(seriesRow)
    .describe(
      'One row per series with `id`, `name`, `nameJa`, `nameEn`, `nameZh`, `performanceCount`, `showCount`, `firstYear`, `lastYear`, and `url`.',
    ),
})

export default {
  key: 'series',
  summary: 'Series index',
  reference: 'series',
  response,
  example: {
    series: [
      {
        id: 81,
        name: '初音ミク「マジカルミライ」',
        nameJa: '初音ミク「マジカルミライ」',
        nameEn: 'Magical Mirai',
        nameZh: '魔法未来',
        sourceUrl: 'https://vocadb.net/Event/SeriesDetails/81',
        performanceCount: 28,
        showCount: 133,
        firstYear: 2013,
        lastYear: 2026,
        url: 'https://mcs.rjiazhen.top/series/81',
      },
    ],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ seriesRows }) => [{ body: { series: seriesRows } }],
} satisfies Resource
