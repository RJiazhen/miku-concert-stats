import { z } from 'zod'
import type { Resource } from '../resource.ts'
import { BASE_URL } from '../api/payloads.ts'

const response = z.strictObject({
  site: z.string().describe('Site name in Chinese.'),
  baseUrl: z.string().describe('Absolute origin every link in the payloads points at.'),
  generatedAt: z.string().describe('When the API build ran.'),
  catalogVersion: z.string().describe('Content hash of the catalogue the payloads were built from.'),
  apiVersion: z.number(),
  counts: z
    .strictObject({
      series: z.number(),
      tours: z.number(),
      performances: z.number(),
      songs: z.number(),
      setlistShows: z.number(),
      producers: z.number(),
      cities: z.number(),
    })
    .describe('Number of series, tours, 演出, songs, setlist 場次, producers, and cities.'),
  modes: z
    .strictObject({
      show: z.string(),
      event: z.string(),
    })
    .describe('The two counting modes in Chinese, so a reader can label a number.'),
  filters: z
    .strictObject({
      series: z.string(),
      year: z.string(),
      character: z.string(),
      producer: z.string(),
      broadcast: z.string(),
      medley: z.string(),
    })
    .describe('The query parameter each site filter is passed with.'),
  names: z
    .strictObject({
      song: z.array(z.string()),
      performance: z.array(z.string()),
      series: z.array(z.string()),
      venue: z.array(z.string()).nullable(),
      city: z.array(z.string()),
      character: z.string(),
      fallback: z.string(),
    })
    .describe('Which field carries which language, and the fallback order for a missing translation.'),
  showtimeLocal: z.string(),
  medleyPart: z.string(),
  liveVocals: z.string(),
  endpoints: z.record(z.string(), z.string()).describe('Every request path of the public API.'),
})

export default {
  key: 'index',
  summary: 'Machine-readable table of contents: counts, counting modes, filters, and every endpoint path',
  reference: 'index',
  listed: false,
  response,
  example: {
    site: '初音未来演唱会曲目播放统计',
    baseUrl: 'https://mcs.rjiazhen.top',
    generatedAt: '2027-01-01T01:16:09.999Z',
    catalogVersion: 'd7e8accd81ca6330',
    apiVersion: 1,
    counts: { series: 18, tours: 96, performances: 240, songs: 581, setlistShows: 478, producers: 286, cities: 74 },
    modes: {
      show: '按场次：一天算一场，日场与夜场各算一场；没有场次的演出不计。',
      event: '按演出：每个演出（一个城市站）最多算一次。',
    },
    filters: {
      series: 'series={id}',
      year: 'yearFrom={yyyy}&yearTo={yyyy}',
      character: 'character={name}',
      producer: 'producer={name}',
      broadcast: 'includeBroadcast=1',
      medley: 'includeMedleyComponents=1',
    },
    names: {
      song: [],
      performance: [],
      series: [],
      venue: [],
      city: [],
      character: 'filters.json characters[]: name (canonical), nameZh, nameEn',
      fallback:
        'missing translation: use the reader language, else nameEn when the Japanese title is katakana-only, else the Japanese title (nameJa, then name); series, venue, city, and character names keep the catalog spelling',
    },
    showtimeLocal:
      'Local start time (HH:MM) on performance summaries and individual shows, using the performance timezone, null when unknown.',
    medleyPart:
      'Grouped song rows include a medley id, printed programme number and one-based position within the medley.',
    liveVocals:
      'Performance setlist items: singer names for this rendition, [] for instrumental, omitted when unverified.',
    endpoints: {},
  },
  /** Emit the JSON records owned by this resource. */
  build: ({ catalog, tourRows, canonicalSongs, producerRows, cityRows, generatedAt, version, endpoints }) => [
    {
      body: {
        site: '初音未来演唱会曲目播放统计',
        baseUrl: BASE_URL,
        generatedAt,
        catalogVersion: version,
        apiVersion: 1,
        counts: {
          series: catalog.series.length,
          tours: tourRows.length,
          performances: catalog.performances.length,
          songs: canonicalSongs.length,
          setlistShows: catalog.performanceShowSetlists.length,
          producers: producerRows.length,
          cities: cityRows.length,
        },
        modes: {
          show: '按场次：一天算一场，日场与夜场各算一场；没有场次的演出不计。',
          event: '按演出：每个演出（一个城市站）最多算一次。',
        },
        filters: {
          series: 'series={id}',
          year: 'yearFrom={yyyy}&yearTo={yyyy}',
          character: 'character={name}',
          producer: 'producer={name}',
          broadcast: 'includeBroadcast=1',
          medley: 'includeMedleyComponents=1',
        },
        // Every name the API returns carries the three site languages; a missing translation is null.
        names: {
          song: ['name', 'nameJa', 'nameEn', 'nameZh'],
          performance: ['name', 'nameJa', 'nameEn', 'nameZh'],
          series: ['name', 'nameEn', 'nameZh'],
          venue: ['venue', 'venueEn'],
          city: ['city', 'cityEn'],
          character: 'filters.json characters[]: name (canonical), nameZh, nameEn',
          fallback:
            'missing translation: use the reader language, else nameEn when the Japanese title is katakana-only, ' +
            'else the Japanese title (nameJa, then name); series, venue, city, and character names keep the catalog spelling',
        },
        showtimeLocal:
          'Local start time (HH:MM) on performance summaries and individual shows, using the performance timezone, null when unknown.',
        medleyPart:
          'Grouped song rows include a medley id, printed programme number and one-based position within the medley.',
        liveVocals:
          'Performance setlist items: singer names for this rendition, [] for instrumental, omitted when unverified.',
        endpoints: endpoints,
      },
    },
  ],
} satisfies Resource
