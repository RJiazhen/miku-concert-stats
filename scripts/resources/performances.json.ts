import { z } from 'zod'
import type { Resource } from '../resource.ts'

export const performanceRow = z.strictObject({
  id: z.number(),
  name: z.string(),
  nameJa: z.string().nullable(),
  nameEn: z.string().nullable(),
  nameZh: z.string().nullable(),
  series: z.strictObject({
    id: z.number(),
    name: z.string(),
    nameEn: z.string().nullable(),
    nameZh: z.string().nullable(),
  }),
  seriesNumber: z.number().nullable(),
  seriesSuffix: z.string().nullable(),
  venue: z.string().nullable(),
  venueEn: z.string().nullable(),
  countryCode: z.string().nullable(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  showtimeLocal: z.string().nullable(),
  timezone: z.string().nullable(),
  role: z.string(),
  broadcast: z.boolean(),
  showCount: z.number(),
  hasSetlist: z.boolean(),
  status: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  url: z.string(),
})

const response = z.strictObject({
  performances: z
    .array(performanceRow)
    .describe(
      'One row per 演出, newest first, with `id`, the four name fields, `series`, `seriesNumber`, `startDate`, `endDate`, `venue`, `venueEn`, `showCount`, `hasSetlist`, `broadcast`, `status`, and `url`.',
    ),
})

export default {
  key: 'performances',
  summary: 'All 演出 as a flat index; use it to find an id',
  reference: 'performances',
  response,
  example: {
    performances: [
      {
        id: 13210,
        name: '初音ミクシンフォニー 2027 featuring 39ch 東京',
        nameJa: '初音ミクシンフォニー 2027 featuring 39ch 東京',
        nameEn: 'Hatsune Miku Symphony 2027 featuring 39ch Tokyo',
        nameZh: '初音未来交响乐 2027 featuring 39ch 东京',
        series: { id: 256, name: '初音ミクシンフォニー', nameEn: 'Hatsune Miku Symphony', nameZh: '初音未来交响乐' },
        seriesNumber: 2027,
        seriesSuffix: null,
        venue: '東京オペラシティ コンサートホール',
        venueEn: 'Tokyo Opera City Concert Hall',
        countryCode: 'JP',
        startDate: '2027-04-10',
        endDate: null,
        showtimeLocal: null,
        timezone: null,
        role: 'show',
        broadcast: false,
        showCount: 1,
        hasSetlist: false,
        status: null,
        sourceUrl: 'https://vocadb.net/E/13210',
        url: 'https://mcs.rjiazhen.top/tours/hatsune-miku-symphony-2027#p-13210',
      },
    ],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ performanceRows }) => [{ body: { performances: performanceRows } }],
} satisfies Resource
