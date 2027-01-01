import { z } from 'zod'
import type { Resource } from '../resource.ts'

export const tourRow = z.strictObject({
  id: z.string(),
  name: z.string(),
  series: z.strictObject({
    id: z.number(),
    name: z.string(),
    nameEn: z.string().nullable(),
    nameZh: z.string().nullable(),
  }),
  sourceUrl: z.string().nullable(),
  note: z.string().nullable(),
  performanceCount: z.number(),
  showCount: z.number(),
  firstDate: z.string().nullable(),
  lastDate: z.string().nullable(),
  url: z.string(),
})

const response = z.strictObject({
  tours: z
    .array(tourRow)
    .describe(
      'One row per tour with `id`, `name`, `series`, `sourceUrl`, `note`, `performanceCount`, `showCount`, `firstDate`, `lastDate`, and `url`.',
    ),
})

export default {
  key: 'tours',
  summary: 'Tour index (one run / grouping of 演出)',
  reference: 'tours',
  response,
  example: {
    tours: [
      {
        id: 'hatsune-miku-symphony-2027',
        name: '初音ミクシンフォニー 2027 featuring 39ch',
        series: { id: 256, name: '初音ミクシンフォニー', nameEn: 'Hatsune Miku Symphony', nameZh: '初音未来交响乐' },
        sourceUrl: 'https://sp.wmg.jp/mikusymphony/2027featuring39ch/',
        note: 'Yokohama 2027-03-13 at Pacifico Yokohama National Grand Hall (conductor 栗田博文) and Tokyo 2027-04-10 at Tokyo Opera City Concert Hall (conductor 佐々木新平), both with the Tokyo Philharmonic Orchestra. Tokyo is a full-orchestra performance with no Miku singing, screen production, or pipe organ. Further stops to be announced.',
        performanceCount: 2,
        showCount: 2,
        firstDate: '2027-03-13',
        lastDate: '2027-04-10',
        url: 'https://mcs.rjiazhen.top/tours/hatsune-miku-symphony-2027',
      },
    ],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ tourRows }) => [{ body: { tours: tourRows } }],
} satisfies Resource
