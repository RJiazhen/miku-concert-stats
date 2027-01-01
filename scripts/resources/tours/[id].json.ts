import { performanceRow } from '../performances.json.ts'
import { tourRow } from '../tours.json.ts'
import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const response = z.strictObject({
  tour: z
    .strictObject({
      ...tourRow.shape,
      performances: z.array(performanceRow),
    })
    .describe('The tour row, plus `performances[]` — the stops in chronological order.'),
})

export default {
  key: 'tour',
  summary: 'One tour and its 演出 stops',
  reference: 'tours',
  errors: {
    '404': { cause: 'No tour has that id.', fix: 'Take the id from `tours.json`; tour ids are lowercase ASCII slugs.' },
  },
  id: z
    .string()
    .meta({ description: 'Catalogue identifier from the list response.', examples: ['decomiku-live-2026'] }),
  response,
  example: {
    tour: {
      id: 'decomiku-live-2026',
      name: 'デコミク LIVE starring 初音ミク『Hello』',
      series: {
        id: 900000000,
        name: 'デコミク LIVE starring 初音ミク',
        nameEn: 'Dekomiku LIVE starring Hatsune Miku',
        nameZh: 'DECOMIKU LIVE starring 初音未来',
      },
      sourceUrl: 'https://otoiro.co.jp/live/decomikulive2026',
      note: null,
      performanceCount: 1,
      showCount: 2,
      firstDate: '2026-02-14',
      lastDate: '2026-02-14',
      url: 'https://mcs.rjiazhen.top/tours/decomiku-live-2026',
      performances: [],
    },
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ tourRows, tourStopPerformances, performanceRowById }) =>
    tourRows.map((tour) => ({
      id: tour.id,
      body: {
        tour: {
          ...tour,
          performances: tourStopPerformances(tour.id).flatMap((performance) => {
            const row = performanceRowById.get(performance.id)
            return row === undefined ? [] : [row]
          }),
        },
      },
    })),
} satisfies Resource
