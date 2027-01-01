import { performanceRow } from '../performances.json.ts'
import { z } from 'zod'
import type { Resource } from '../../resource.ts'

const response = z.strictObject({
  ...performanceRow.shape,
  id: performanceRow.shape.id.describe('The 演出 id.'),
  name: performanceRow.shape.name.describe('The 演出 name in all four name fields.'),
  series: performanceRow.shape.series.describe('The series with `id`, `name`, `nameEn`, and `nameZh`.'),
  venue: performanceRow.shape.venue.describe('The venue with `venueEn`.'),
  showCount: performanceRow.shape.showCount.describe('How many 場次 the 演出 has.'),
  hasSetlist: performanceRow.shape.hasSetlist.describe('Whether the catalogue holds a setlist for it.'),
  url: performanceRow.shape.url.describe('The 演出 page on this site.'),
  setlist: z
    .strictObject({
      sourceKind: z.string(),
      change: z.string(),
      status: z.string(),
      resolution: z.string(),
      pendingReview: z.boolean(),
      conflict: z.boolean(),
      pageNote: z.string().nullable(),
    })
    .nullable()
    .describe('Attribution: `sourceKind`, `change`, `status`, `resolution`, `pendingReview`, `conflict`, `pageNote`.'),
  albumFallback: z
    .strictObject({
      albumId: z.number(),
      albumName: z.string(),
      albumUrl: z.string(),
      medium: z.string(),
      notice: z.string(),
    })
    .nullable()
    .describe("Set when the list is a Blu-ray/CD/DVD tracklist instead of the event's own."),
  shows: z
    .array(
      z.strictObject({
        showKey: z.string(),
        date: z.string().nullable(),
        half: z.string().nullable(),
        programmeId: z.string().nullable(),
        showtimeLocal: z.string().nullable(),
        label: z.string(),
        itemCount: z.number(),
        uncertain: z.boolean(),
        reasons: z.array(z.string()),
        items: z.array(
          z.union([
            z.strictObject({
              position: z.number(),
              evidence: z.string(),
              notes: z.string().nullable(),
              encore: z.number().describe('0 for the main programme, then the encore number.'),
              liveVocals: z.array(z.string()).optional(),
              medleyPart: z
                .strictObject({
                  id: z.number(),
                  number: z.string(),
                  position: z.number(),
                })
                .optional(),
              songId: z.number(),
              name: z.string(),
              nameJa: z.string().nullable(),
              nameEn: z.string().nullable(),
              nameZh: z.string().nullable(),
              performedTitle: z.string().optional(),
            }),
            z.strictObject({
              position: z.number(),
              evidence: z.string(),
              notes: z.string().nullable(),
              encore: z.number().describe('0 for the main programme, then the encore number.'),
              liveVocals: z.array(z.string()).optional(),
              medleyPart: z
                .strictObject({
                  id: z.number(),
                  number: z.string(),
                  position: z.number(),
                })
                .optional(),
              medleyId: z.number().nullable(),
              medleyName: z.string().nullable(),
              songIds: z.array(z.number()),
              songs: z.array(
                z.strictObject({
                  songId: z.number(),
                  name: z.string(),
                  nameJa: z.string().nullable(),
                  nameEn: z.string().nullable(),
                  nameZh: z.string().nullable(),
                }),
              ),
            }),
          ]),
        ),
      }),
    )
    .describe(
      'One 場次 each, with `showKey`, `date`, `half`, `label`, `itemCount`, `uncertain`, `reasons`, and `items[]`.',
    ),
  sources: z
    .array(
      z.strictObject({
        url: z.string(),
        title: z.string().nullable(),
        accessedAt: z.string(),
        confidence: z.string(),
        note: z.string().nullable(),
        conflict: z.boolean(),
      }),
    )
    .describe('Where the list came from, with `url`, `title`, `accessedAt`, `confidence`, and `note`.'),
  links: z
    .array(
      z.strictObject({
        url: z.string(),
        description: z.string(),
      }),
    )
    .describe('Other pages of the same 演出.'),
})

export default {
  key: 'performance',
  summary: 'One 演出: one ordered setlist per 場次, plus attribution',
  reference: 'performances',
  errors: {
    '404': {
      cause: 'No 演出 has that id.',
      fix: "Resolve the id with `performances.json`, `series/{id}.json`, `tours/{id}.json`, or a song's `performances[]`.",
    },
  },
  id: z
    .number()
    .int()
    .meta({ description: 'Catalogue identifier from the list response.', examples: [7215] }),
  response,
  example: {
    id: 7215,
    name: '初音ミク「マジカルミライ 2024」in TOKYO',
    nameJa: '初音ミク「マジカルミライ 2024」in TOKYO',
    nameEn: 'Magical Mirai 2024 in Tokyo',
    nameZh: '魔法未来 2024 东京',
    series: { id: 81, name: '初音ミク「マジカルミライ」', nameEn: 'Magical Mirai', nameZh: '魔法未来' },
    seriesNumber: 2024,
    seriesSuffix: null,
    venue: '幕張メッセ',
    venueEn: 'Makuhari Messe',
    countryCode: 'JP',
    startDate: '2024-08-30',
    endDate: '2024-09-01',
    showtimeLocal: null,
    timezone: null,
    role: 'show',
    broadcast: false,
    showCount: 6,
    hasSetlist: true,
    status: null,
    sourceUrl: 'https://vocadb.net/E/7215',
    url: 'https://mcs.rjiazhen.top/tours/magical-mirai-2024#p-7215',
    setlist: {
      sourceKind: 'wiki',
      change: 'curated',
      status: 'complete',
      resolution: 'external',
      pendingReview: false,
      conflict: false,
      pageNote: null,
    },
    albumFallback: null,
    shows: [
      {
        showKey: '7215:2024-08-30:day',
        date: '2024-08-30',
        half: 'day',
        programmeId: null,
        showtimeLocal: null,
        label: '2024-08-30 日场',
        itemCount: 24,
        uncertain: false,
        reasons: [],
        items: [],
      },
    ],
    sources: [
      {
        url: 'https://magicalmirai.com/2024/tokyo_ticket.html',
        title: 'マジカルミライ 2024 TOKYO チケット',
        accessedAt: '2026-11-05',
        confidence: 'high',
        note: null,
        conflict: false,
      },
    ],
    links: [{ url: 'https://magicalmirai.com/2024/tokyo_ticket_en.html', description: 'Website (EN)' }],
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ performanceDetails }) => performanceDetails,
} satisfies Resource
