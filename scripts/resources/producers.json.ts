import { z } from 'zod'
import type { Resource } from '../resource.ts'

export const producerRow = z.strictObject({
  id: z.string(),
  name: z.string(),
  artistId: z.number().nullable(),
  roles: z.array(z.string()),
  songCount: z.number(),
  performedSongCount: z.number(),
  appearanceCount: z.number(),
  performanceCount: z.number(),
  showCount: z.number(),
  firstYear: z.number().nullable(),
  lastYear: z.number().nullable(),
  topSongs: z.array(
    z.strictObject({
      id: z.number(),
      name: z.string(),
      nameJa: z.string().nullable(),
      nameEn: z.string().nullable(),
      nameZh: z.string().nullable(),
    }),
  ),
  url: z.string(),
})

const response = z.strictObject({
  producers: z
    .array(producerRow)
    .describe(
      'One row per producer with `id`, `name`, `artistId`, `roles`, `songCount`, `performedSongCount`, `appearanceCount`, `performanceCount`, `showCount`, `firstYear`, `lastYear`, `topSongs`, and `url`.',
    ),
})

export default {
  key: 'producers',
  summary: 'Producer ranking',
  reference: 'producers',
  response,
  example: {
    producers: [
      {
        id: 'a45',
        name: 'DECO*27',
        artistId: 45,
        roles: [],
        songCount: 37,
        performedSongCount: 37,
        appearanceCount: 525,
        performanceCount: 184,
        showCount: 373,
        firstYear: 2010,
        lastYear: 2026,
        topSongs: [],
        url: 'https://mcs.rjiazhen.top/producers/DECO*27',
      },
    ],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ producerRows }) => [{ body: { producers: producerRows } }],
} satisfies Resource
