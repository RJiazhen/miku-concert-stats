import { z } from 'zod'
import type { Resource } from '../resource.ts'

const response = z.strictObject({
  cities: z
    .array(
      z.strictObject({
        city: z.string(),
        cityEn: z.string(),
        originalNames: z.array(z.string()),
        concerts: z.number(),
        shows: z.number(),
        firstYear: z.number().nullable(),
        lastYear: z.number().nullable(),
        url: z.string(),
        performances: z.array(
          z.strictObject({
            id: z.number(),
            name: z.string(),
            nameEn: z.string().nullable(),
            nameZh: z.string().nullable(),
            nameJa: z.string().nullable(),
            startDate: z.string().nullable(),
            seriesId: z.number(),
            url: z.string(),
          }),
        ),
      }),
    )
    .describe(
      'One row per city with `city`, `cityEn`, `originalNames`, `concerts`, `shows`, `firstYear`, `lastYear`, `url`, and the `performances[]` behind it.',
    ),
  unknown: z
    .strictObject({
      concerts: z.number(),
      shows: z.number(),
      performanceIds: z.array(z.number()),
    })
    .describe('The 演出 whose label names no checked city: `concerts`, `shows`, `performanceIds`.'),
})

export default {
  key: 'cities',
  summary: 'City ranking',
  reference: 'cities',
  response,
  example: {
    cities: [
      {
        city: '东京',
        cityEn: 'Tokyo',
        originalNames: [],
        concerts: 39,
        shows: 129,
        firstYear: 2009,
        lastYear: 2027,
        url: 'https://mcs.rjiazhen.top/cities',
        performances: [],
      },
    ],
    unknown: { concerts: 0, shows: 0, performanceIds: [] },
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ cityRows, cityRanking }) => [
    {
      body: {
        cities: cityRows,
        unknown: {
          concerts: cityRanking.unknown.concerts,
          shows: cityRanking.unknown.shows,
          performanceIds: cityRanking.unknown.performanceIds,
        },
      },
    },
  ],
} satisfies Resource
