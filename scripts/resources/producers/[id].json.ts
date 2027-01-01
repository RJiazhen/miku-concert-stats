import { producerRow } from '../producers.json.ts'
import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const response = z.strictObject({
  producer: z
    .strictObject({
      ...producerRow.shape,
      songs: z.array(
        z.strictObject({
          id: z.number(),
          name: z.string(),
          nameJa: z.string().nullable(),
          nameEn: z.string().nullable(),
          nameZh: z.string().nullable(),
          roles: z.array(z.string()),
          publishYear: z.number().nullable(),
          showCount: z.number(),
          performanceCount: z.number(),
          url: z.string(),
        }),
      ),
      performances: z.array(
        z.strictObject({
          id: z.number(),
          name: z.string(),
          nameJa: z.string().nullable(),
          nameEn: z.string().nullable(),
          nameZh: z.string().nullable(),
          startDate: z.string().nullable(),
          seriesId: z.number(),
          seriesName: z.string(),
          seriesNameEn: z.string(),
          seriesNameZh: z.string(),
          showCount: z.number(),
          url: z.string(),
        }),
      ),
    })
    .describe(
      'The producer row, plus `songs[]` (each with `roles`, `publishYear`, `showCount`, `performanceCount`) and `performances[]`.',
    ),
  url: z.string(),
})

export default {
  key: 'producer',
  summary: 'One producer: credited songs and every 演出',
  reference: 'producers',
  errors: {
    '404': {
      cause: 'No producer has that id.',
      fix: 'Take the id from `producers.json` or `search`; never build one yourself.',
    },
  },
  id: z.string().meta({ description: 'Catalogue identifier from the list response.', examples: ['a10057'] }),
  response,
  example: {
    producer: {
      id: 'a10057',
      name: '夏代孝明',
      artistId: 10057,
      roles: [],
      songCount: 1,
      performedSongCount: 0,
      appearanceCount: 0,
      performanceCount: 0,
      showCount: 0,
      firstYear: null,
      lastYear: null,
      topSongs: [],
      url: 'https://mcs.rjiazhen.top/producers/%E5%A4%8F%E4%BB%A3%E5%AD%9D%E6%98%8E',
      songs: [],
      performances: [],
    },
    url: 'https://mcs.rjiazhen.top/producers/%E5%A4%8F%E4%BB%A3%E5%AD%9D%E6%98%8E',
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ producerDetails }) => producerDetails,
} satisfies Resource
