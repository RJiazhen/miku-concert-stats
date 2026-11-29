import { describe, expect, it } from 'vitest'
import {
  parseWhenShowKeys,
  programmePrintRows,
  resolveShowItems,
  resolveSlotAlt,
  tourProgrammeOf,
  type TourProgramme,
} from '../shared/tour-programme.ts'
import { buildTourSetlistTabs } from '../shared/tour-setlists.ts'
import type { Catalog } from '../shared/types.ts'

const A_KEYS = ['12222:2026-11-12', '12224:2026-11-15', '12228:2026-11-24']
const B_KEYS = ['12223:2026-11-14', '12228:2026-11-25']

/** Minimal Europe-like programme with four shared songs and one A/B replacement. */
const europeFixture = (): TourProgramme => ({
  tourId: 'miku-expo-2026-europe',
  sourceUrl: 'https://example.test/wiki',
  accessedAt: '2026-11-29',
  confidence: 'medium',
  note: null,
  shows: [
    {
      showKey: '12222:2026-11-12',
      performanceId: 12222,
      date: '2026-11-12',
      half: null,
      shortName: '伦敦',
    },
    {
      showKey: '12223:2026-11-14',
      performanceId: 12223,
      date: '2026-11-14',
      half: null,
      shortName: '布鲁塞尔',
    },
    {
      showKey: '12228:2026-11-24',
      performanceId: 12228,
      date: '2026-11-24',
      half: null,
      shortName: '马德里 11/24',
    },
    {
      showKey: '12228:2026-11-25',
      performanceId: 12228,
      date: '2026-11-25',
      half: null,
      shortName: '马德里 11/25',
    },
  ],
  slots: [
    {
      position: 1,
      alts: [{ songId: 1, medleyId: null, whenDisplay: null, whenShowKeys: [], notes: null }],
    },
    {
      position: 4,
      alts: [
        {
          songId: 293286,
          medleyId: null,
          whenDisplay: '伦敦、阿姆斯特丹、马德里 11/24',
          whenShowKeys: A_KEYS,
          notes: null,
        },
        {
          songId: 129109,
          medleyId: null,
          whenDisplay: '布鲁塞尔、马德里 11/25',
          whenShowKeys: B_KEYS,
          notes: null,
        },
      ],
    },
  ],
})

/** Catalog stub carrying the fixture as SQL-shaped rows. */
const catalogWithProgramme = (programme: TourProgramme): Catalog =>
  ({
    tourSetlists: [
      {
        tour_id: programme.tourId,
        source_url: programme.sourceUrl,
        accessed_at: programme.accessedAt,
        confidence: 'medium',
        note: programme.note,
      },
    ],
    tourShows: programme.shows.map((show) => ({
      tour_id: programme.tourId,
      show_key: show.showKey,
      performance_id: show.performanceId,
      date: show.date,
      half: show.half,
      short_name: show.shortName,
    })),
    tourSetlistAlts: programme.slots.flatMap((slot) =>
      slot.alts.map((alt, altIndex) => ({
        tour_id: programme.tourId,
        position: slot.position,
        alt_index: altIndex,
        song_id: alt.songId,
        medley_id: alt.medleyId,
        when_display: alt.whenDisplay,
        when_show_keys: JSON.stringify(alt.whenShowKeys),
        notes: alt.notes,
      })),
    ),
    performanceShowSetlistItems: [],
  }) as unknown as Catalog

describe('parseWhenShowKeys', () => {
  it('parses a JSON array and returns [] for invalid input', () => {
    expect(parseWhenShowKeys('["a","b"]')).toEqual(['a', 'b'])
    expect(parseWhenShowKeys('not-json')).toEqual([])
  })
})

describe('resolveSlotAlt / resolveShowItems', () => {
  it('picks A vs B by when_show_keys for Europe-style replacements', () => {
    const programme = europeFixture()
    const slot = programme.slots[1]
    expect(slot).toBeDefined()
    expect(resolveSlotAlt(slot!, '12222:2026-11-12')?.songId).toBe(293286)
    expect(resolveSlotAlt(slot!, '12223:2026-11-14')?.songId).toBe(129109)

    const london = resolveShowItems(programme, '12222:2026-11-12')
    expect(london.map((row) => row.song_id)).toEqual([1, 293286])
    const brussels = resolveShowItems(programme, '12223:2026-11-14')
    expect(brussels.map((row) => row.song_id)).toEqual([1, 129109])
    const madridB = resolveShowItems(programme, '12228:2026-11-25')
    expect(madridB[1]?.song_id).toBe(129109)
  })

  it('rejects a replacement slot with zero matching shows', () => {
    const programme = europeFixture()
    expect(() => resolveShowItems(programme, '99999:2099-01-01')).toThrow(/unknown show_key/)
  })
})

describe('programmePrintRows', () => {
  it('exposes curated whenDisplay instead of inventing notes from show joins', () => {
    const rows = programmePrintRows(europeFixture())
    expect(rows).toHaveLength(2)
    const altSlot = rows[1]
    expect(altSlot?.items).toHaveLength(2)
    expect(altSlot?.items.map((entry) => entry.whenDisplay)).toEqual([
      '伦敦、阿姆斯特丹、马德里 11/24',
      '布鲁塞尔、马德里 11/25',
    ])
  })
})

describe('tourProgrammeOf + buildTourSetlistTabs', () => {
  it('collapses tour stops into one group when a programme exists', () => {
    const programme = europeFixture()
    const catalog = catalogWithProgramme(programme)
    expect(tourProgrammeOf(catalog, 'miku-expo-2026-europe')?.slots).toHaveLength(2)

    const view = buildTourSetlistTabs(
      catalog,
      [
        {
          performanceId: 12222,
          cityLabel: '伦敦',
          startDate: '2026-11-12',
          hasSetlist: true,
        },
        {
          performanceId: 12223,
          cityLabel: '布鲁塞尔',
          startDate: '2026-11-14',
          hasSetlist: true,
        },
      ],
      'miku-expo-2026-europe',
    )
    expect(view.useTabs).toBe(false)
    expect(view.groups).toHaveLength(1)
    expect(view.groups[0]?.performanceIds).toEqual([12222, 12223])
  })
})

/** Magical Mirai 2026: 場替 by half, 地替 by city. */
const mm2026Fixture = (): TourProgramme => {
  const hamamatsuDay = '12249:2026-07-24:day'
  const hamamatsuNight = '12249:2026-07-24:night'
  const osakaDay = '12250:2026-08-14:day'
  const tokyoNight = '12251:2026-08-28:night'
  const dayKeys = [hamamatsuDay, osakaDay]
  const nightKeys = [hamamatsuNight, tokyoNight]
  return {
    tourId: 'magical-mirai-2026',
    sourceUrl: 'https://zh.moegirl.org.cn/MAGICAL_MIRAI_2026',
    accessedAt: '2026-11-29',
    confidence: 'medium',
    note: null,
    shows: [
      {
        showKey: hamamatsuDay,
        performanceId: 12249,
        date: '2026-07-24',
        half: 'day',
        shortName: '浜松 7/24 昼',
      },
      {
        showKey: hamamatsuNight,
        performanceId: 12249,
        date: '2026-07-24',
        half: 'night',
        shortName: '浜松 7/24 夜',
      },
      {
        showKey: osakaDay,
        performanceId: 12250,
        date: '2026-08-14',
        half: 'day',
        shortName: '大阪 8/14 昼',
      },
      {
        showKey: tokyoNight,
        performanceId: 12251,
        date: '2026-08-28',
        half: 'night',
        shortName: '东京 8/28 夜',
      },
    ],
    slots: [
      {
        position: 3,
        alts: [
          { songId: 121935, medleyId: null, whenDisplay: '日场', whenShowKeys: dayKeys, notes: null },
          { songId: 1500, medleyId: null, whenDisplay: '夜场', whenShowKeys: nightKeys, notes: null },
        ],
      },
      {
        position: 9,
        alts: [
          {
            songId: 49871,
            medleyId: null,
            whenDisplay: '浜松',
            whenShowKeys: [hamamatsuDay, hamamatsuNight],
            notes: null,
          },
          { songId: 79100, medleyId: null, whenDisplay: '大阪', whenShowKeys: [osakaDay], notes: null },
          { songId: 164111, medleyId: null, whenDisplay: '东京', whenShowKeys: [tokyoNight], notes: null },
        ],
      },
    ],
  }
}

describe('Magical Mirai 2026 場替 / 地替', () => {
  it('resolves day/night and city replacements independently', () => {
    const programme = mm2026Fixture()
    expect(resolveShowItems(programme, '12249:2026-07-24:day').map((row) => row.song_id)).toEqual([
      121935, 49871,
    ])
    expect(resolveShowItems(programme, '12249:2026-07-24:night').map((row) => row.song_id)).toEqual([
      1500, 49871,
    ])
    expect(resolveShowItems(programme, '12250:2026-08-14:day').map((row) => row.song_id)).toEqual([
      121935, 79100,
    ])
    expect(resolveShowItems(programme, '12251:2026-08-28:night').map((row) => row.song_id)).toEqual([
      1500, 164111,
    ])
  })

  it('prints concrete 日场/夜场 and city whenDisplay on alts', () => {
    const rows = programmePrintRows(mm2026Fixture())
    expect(rows[0]?.items.map((entry) => entry.whenDisplay)).toEqual(['日场', '夜场'])
    expect(rows[1]?.items.map((entry) => entry.whenDisplay)).toEqual(['浜松', '大阪', '东京'])
  })
})
