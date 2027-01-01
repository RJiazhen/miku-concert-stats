import { z } from 'zod'
import type { Resource } from '../resource.ts'

export const songRow = z.strictObject({
  id: z.number(),
  name: z.string(),
  nameJa: z.string().nullable(),
  nameEn: z.string().nullable(),
  nameZh: z.string().nullable(),
  producer: z.string().nullable(),
  producers: z.array(z.string()),
  characters: z.array(z.string()),
  category: z.string(),
  categoryLabel: z.string(),
  publishDate: z.string().nullable(),
  showCount: z.number(),
  eventCount: z.number(),
  performanceCount: z.number(),
  seriesCount: z.number(),
  firstYear: z.number().nullable(),
  lastYear: z.number().nullable(),
  approximate: z.boolean(),
  firstPerformance: z
    .strictObject({
      id: z.number(),
      name: z.string(),
      nameJa: z.string().nullable(),
      nameEn: z.string().nullable(),
      nameZh: z.string().nullable(),
      startDate: z.string().nullable(),
    })
    .nullable(),
  variantCount: z.number(),
  sourceUrl: z.string().nullable(),
  url: z.string(),
})

const response = z.strictObject({
  songs: z
    .array(songRow)
    .describe(
      'One row per song with `id`, the four title fields, `producer`, `category`, `showCount`, `eventCount`, `firstYear`, `lastYear`, `approximate`, `characters`, `producers`, `firstPerformance`, and `url`.',
    ),
})

export default {
  key: 'songs',
  summary: 'Every song summary in one payload; large, so prefer search or rank',
  reference: 'songs',
  response,
  example: {
    songs: [
      {
        id: 8395,
        name: 'Tell Your World',
        nameJa: null,
        nameEn: 'Tell Your World',
        nameZh: null,
        producer: 'kz',
        producers: [],
        characters: [],
        category: 'vocaloid',
        categoryLabel: 'VOCALOID 歌曲',
        publishDate: '2012-01-18',
        showCount: 236,
        eventCount: 112,
        performanceCount: 112,
        seriesCount: 12,
        firstYear: 2012,
        lastYear: 2026,
        approximate: false,
        firstPerformance: {
          id: 3000000011,
          name: '初音ミクコンサート 最後のミクの日感謝祭',
          nameJa: '初音ミクコンサート 最後のミクの日感謝祭',
          nameEn: '初音ミクコンサート 最後のミクの日感謝祭',
          nameZh: '初音未来演唱会 最后的未来之日感谢祭',
          startDate: '2012-03-09',
        },
        variantCount: 0,
        sourceUrl: 'https://vocadb.net/S/8395',
        url: 'https://mcs.rjiazhen.top/songs/8395',
      },
    ],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ songRows }) => [{ body: { songs: songRows } }],
} satisfies Resource
