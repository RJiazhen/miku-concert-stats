import { z } from 'zod'
import type { Resource } from '../resource.ts'

const response = z.strictObject({
  series: z
    .array(
      z.strictObject({
        id: z.number(),
        name: z.string(),
        nameEn: z.string().nullable(),
        nameZh: z.string().nullable(),
        performanceCount: z.number(),
        showCount: z.number(),
      }),
    )
    .describe('One row per series with `id`, `name`, `nameEn`, `nameZh`, `performanceCount`, `showCount`.'),
  characters: z
    .array(
      z.strictObject({
        name: z.string(),
        nameZh: z.string().nullable(),
        nameEn: z.string().nullable(),
        count: z.number(),
      }),
    )
    .describe(
      'One row per character with the canonical `name` (the `character=` filter value) plus `nameZh` and `nameEn`.',
    ),
  producers: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        roles: z.array(z.string()),
        songCount: z.number(),
      }),
    )
    .describe('One row per producer with `id`, `name`, `roles`, `songCount`.'),
  yearFrom: z.number().describe('First year the catalogue records.'),
  yearTo: z.number().describe('Last year the catalogue records.'),
  modes: z.array(z.string()).describe('The counting modes a filter accepts.'),
})

export default {
  key: 'filters',
  summary: 'Valid series ids, character names, producer names, and the catalogue year range',
  reference: 'search',
  response,
  example: {
    series: [
      {
        id: 81,
        name: '初音ミク「マジカルミライ」',
        nameEn: 'Magical Mirai',
        nameZh: '魔法未来',
        performanceCount: 28,
        showCount: 133,
      },
    ],
    characters: [{ name: '初音ミク', nameZh: '初音未来', nameEn: 'Hatsune Miku', count: 385 }],
    producers: [{ id: 'a45', name: 'DECO*27', roles: [], songCount: 37 }],
    yearFrom: 2009,
    yearTo: 2027,
    modes: ['show'],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ seriesRows, characterOptions, producerRows, years }) => [
    {
      body: {
        series: seriesRows.map((row) => ({
          id: row.id,
          name: row.name,
          nameEn: row.nameEn,
          nameZh: row.nameZh,
          performanceCount: row.performanceCount,
          showCount: row.showCount,
        })),
        characters: characterOptions,
        producers: producerRows.map((row) => ({
          id: row.id,
          name: row.name,
          roles: row.roles,
          songCount: row.songCount,
        })),
        yearFrom: years[0] ?? null,
        yearTo: years.at(-1) ?? null,
        modes: ['show', 'event'],
      },
    },
  ],
} satisfies Resource
