import { performanceRow } from '../performances.json.ts'
import { seriesRow } from '../series.json.ts'
import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const response = z.strictObject({
  series: z
    .strictObject({
      ...seriesRow.shape,
      performances: z.array(performanceRow),
    })
    .describe('The series row, plus `performances[]` — one 演出 per city stop, same shape as the flat index.'),
})

export default {
  key: 'seriesDetail',
  summary: 'One series and its 演出',
  reference: 'series',
  errors: {
    '404': {
      cause: 'No series has that id.',
      fix: 'Resolve the id with `series.json` or `filters.json`; never build one yourself.',
    },
  },
  id: z
    .number()
    .int()
    .meta({ description: 'Catalogue identifier from the list response.', examples: [173] }),
  response,
  example: {
    series: {
      id: 173,
      name: 'MIKU WITH YOU',
      nameJa: '初音未来·未来有你演唱会',
      nameEn: 'MIKU WITH YOU',
      nameZh: '未来有你',
      sourceUrl: 'https://vocadb.net/Event/SeriesDetails/173',
      performanceCount: 16,
      showCount: 43,
      firstYear: 2017,
      lastYear: 2026,
      url: 'https://mcs.rjiazhen.top/series/173',
      performances: [],
    },
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ seriesRows, performanceRows }) =>
    seriesRows.map((series) => ({
      id: series.id,
      body: { series: { ...series, performances: performanceRows.filter((row) => row.series.id === series.id) } },
    })),
} satisfies Resource
