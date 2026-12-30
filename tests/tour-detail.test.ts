import { parsePerformanceSetlistCuration } from '../shared/performance-setlist-curation.ts'
import { describe, expect, it } from 'vitest'
import {
  buildTourSetlistTabs,
  fingerprintPerformanceSetlist,
  groupTourSetlists,
} from '../shared/tour-setlists.ts'
import {
  adjacentTours,
  parseTours,
  performanceIdFromTourHash,
  tourAdjacentScopeFromQuery,
  tourPath,
  tourPathForPerformance,
  tourPathForPerformanceId,
} from '../shared/tours.ts'
import { showPath } from '../shared/homepage.ts'
import toursFile from '../data/tours.json'
import type { Catalog, PerformanceShowSetlistItemRow } from '../shared/types.ts'

describe('tour paths', () => {
  const tours = parseTours(toursFile)

  it('builds tour and stop deep-links', () => {
    expect(tourPath('japan-tour-2023-thunderbolt')).toBe('/tours/japan-tour-2023-thunderbolt')
    expect(tourPath('japan-tour-2023-thunderbolt', { nav: 'series' })).toBe(
      '/tours/japan-tour-2023-thunderbolt?nav=series',
    )
    expect(tourPathForPerformance('japan-tour-2023-thunderbolt', 4765)).toBe(
      '/tours/japan-tour-2023-thunderbolt#p-4765',
    )
    expect(tourPathForPerformance('japan-tour-2023-thunderbolt', 4765, { nav: 'series' })).toBe(
      '/tours/japan-tour-2023-thunderbolt?nav=series#p-4765',
    )
    expect(tourAdjacentScopeFromQuery({ nav: 'series' })).toBe('series')
    expect(tourAdjacentScopeFromQuery({})).toBe('all')
  })

  it('resolves a known 演出 to its tour deep-link', () => {
    const path = tourPathForPerformanceId(tours, 4765)
    expect(path).toBe('/tours/japan-tour-2023-thunderbolt#p-4765')
    expect(showPath(4765)).toBe(path)
  })

  it('parses stop hashes', () => {
    expect(performanceIdFromTourHash('#p-4765')).toBe(4765)
    expect(performanceIdFromTourHash('p-4765')).toBe(4765)
    expect(performanceIdFromTourHash('#tour')).toBeNull()
  })

  it('walks neighbors globally by default and same-series when scoped', () => {
    const mini = parseTours({
      version: 1,
      checkedAt: '2026-11-29',
      tours: [
        {
          id: 'alpha-2013',
          name: 'Alpha 2013',
          seriesId: 1,
          sourceUrl: null,
          performanceIds: [1],
        },
        {
          id: 'other-2014',
          name: 'Other 2014',
          seriesId: 2,
          sourceUrl: null,
          performanceIds: [2],
        },
        {
          id: 'alpha-2015',
          name: 'Alpha 2015',
          seriesId: 1,
          sourceUrl: null,
          performanceIds: [3],
        },
      ],
    })
    const performances = [
      { id: 1, start_date: '2013-01-01' },
      { id: 2, start_date: '2014-01-01' },
      { id: 3, start_date: '2015-01-01' },
    ]
    expect(adjacentTours(mini, 'alpha-2013', performances, 'series')).toEqual({
      previous: null,
      next: { id: 'alpha-2015', name: 'Alpha 2015', dates: '2015-01-01' },
    })
    expect(adjacentTours(mini, 'alpha-2013', performances, 'all')).toEqual({
      previous: null,
      next: { id: 'other-2014', name: 'Other 2014', dates: '2014-01-01' },
    })
    expect(adjacentTours(mini, 'other-2014', performances, 'all').next).toEqual({
      id: 'alpha-2015',
      name: 'Alpha 2015',
      dates: '2015-01-01',
    })
  })

  it('matches the series list order by latest stop date, including original dates', () => {
    const mini = parseTours({
      version: 1,
      checkedAt: '2026-12-16',
      tours: [
        { id: 'long-2025', name: 'Long 2025', seriesId: 1, sourceUrl: null, performanceIds: [10, 11] },
        { id: 'short-2025', name: 'Short 2025', seriesId: 2, sourceUrl: null, performanceIds: [12] },
        {
          id: 'cancelled-2024',
          name: 'Cancelled 2024',
          seriesId: 1,
          sourceUrl: null,
          performanceIds: [13],
          originalFirstDate: '2024-09-01',
          originalLastDate: '2024-10-24',
        },
      ],
    })
    const performances = [
      { id: 10, start_date: '2025-02-11' },
      { id: 11, start_date: '2025-12-27' },
      { id: 12, start_date: '2025-05-31' },
      { id: 13, start_date: null },
    ]
    expect(adjacentTours(mini, 'short-2025', performances, 'all')).toEqual({
      previous: {
        id: 'cancelled-2024',
        name: 'Cancelled 2024',
        dates: '2024-09-01 – 2024-10-24',
      },
      next: { id: 'long-2025', name: 'Long 2025', dates: '2025-02-11 – 2025-12-27' },
    })
    expect(adjacentTours(mini, 'long-2025', performances, 'all')).toEqual({
      previous: { id: 'short-2025', name: 'Short 2025', dates: '2025-05-31' },
      next: null,
    })
  })
})

/** Minimal catalog fragment with derived setlist items. */
const catalogWithItems = (items: PerformanceShowSetlistItemRow[]): Catalog =>
  ({
    performanceShowSetlistItems: items,
  }) as Catalog

/** One derived setlist item row. */
const item = (
  performanceId: number,
  showKey: string,
  position: number,
  songId: number,
): PerformanceShowSetlistItemRow => ({
  performance_id: performanceId,
  show_key: showKey,
  position,
  source_position: position,
  song_id: songId,
  medley_id: null,
  evidence: 'wiki',
  notes: null, encore: 0,
})

describe('fingerprintPerformanceSetlist', () => {
  it('separates instrumental and sung arrangements of the same song', () => {
    const catalog = catalogWithItems([
      { ...item(1, '1:a', 1, 10), liveVocals: [] },
      { ...item(2, '2:a', 1, 10), liveVocals: ['初音ミク'] },
    ])
    expect(fingerprintPerformanceSetlist(catalog, 1)).not.toBe(fingerprintPerformanceSetlist(catalog, 2))
  })

  it('collapses identical 场次 sequences inside one 演出', () => {
    const catalog = catalogWithItems([
      item(1, '1:2023-01-01:day', 1, 10),
      item(1, '1:2023-01-01:day', 2, 20),
      item(1, '1:2023-01-01:night', 1, 10),
      item(1, '1:2023-01-01:night', 2, 20),
    ])
    expect(fingerprintPerformanceSetlist(catalog, 1)).toBe('song:10,song:20')
  })

  it('keeps differing 场次 sequences distinct', () => {
    const catalog = catalogWithItems([
      item(1, '1:a', 1, 10),
      item(1, '1:b', 1, 99),
    ])
    expect(fingerprintPerformanceSetlist(catalog, 1)).toBe('song:10||song:99')
  })
})

describe('groupTourSetlists / buildTourSetlistTabs', () => {
  const sharedCatalog = catalogWithItems([
    item(1, '1:a', 1, 10),
    item(1, '1:a', 2, 20),
    item(2, '2:a', 1, 10),
    item(2, '2:a', 2, 20),
    item(3, '3:a', 1, 30),
  ])

  it('combines stops that share a programme into one group', () => {
    const groups = groupTourSetlists(sharedCatalog, [
      { performanceId: 1, cityLabel: 'Nagoya', startDate: '2023-02-23', hasSetlist: true },
      { performanceId: 2, cityLabel: 'Osaka', startDate: '2023-03-04', hasSetlist: true },
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.performanceIds).toEqual([1, 2])
    expect(groups[0]?.label).toBe('Nagoya / Osaka')
  })

  it('skips tabs when every setlist stop shares one programme', () => {
    const result = buildTourSetlistTabs(sharedCatalog, [
      { performanceId: 1, cityLabel: 'Nagoya', startDate: '2023-02-23', hasSetlist: true },
      { performanceId: 2, cityLabel: 'Osaka', startDate: '2023-03-04', hasSetlist: true },
    ])
    expect(result.useTabs).toBe(false)
    expect(result.tabs).toHaveLength(1)
  })

  it('uses one tab per distinct programme when setlists differ', () => {
    const result = buildTourSetlistTabs(sharedCatalog, [
      { performanceId: 1, cityLabel: 'Nagoya', startDate: '2023-02-23', hasSetlist: true },
      { performanceId: 2, cityLabel: 'Osaka', startDate: '2023-03-04', hasSetlist: true },
      { performanceId: 3, cityLabel: 'Tokyo', startDate: '2023-03-18', hasSetlist: true },
    ])
    expect(result.useTabs).toBe(true)
    expect(result.tabs).toHaveLength(2)
    expect(result.tabs.map((tab) => tab.label).sort()).toEqual(['Nagoya / Osaka', 'Tokyo'].sort())
  })

  it('disambiguates duplicate city names with a short date', () => {
    const catalog = catalogWithItems([item(1, '1:a', 1, 10), item(2, '2:a', 1, 20)])
    const result = buildTourSetlistTabs(catalog, [
      { performanceId: 1, cityLabel: 'Tokyo', startDate: '2023-03-18', hasSetlist: true },
      { performanceId: 2, cityLabel: 'Tokyo', startDate: '2023-03-19', hasSetlist: true },
    ])
    expect(result.tabs.map((tab) => tab.label).sort()).toEqual(['Tokyo 3/18', 'Tokyo 3/19'].sort())
  })
})

describe('show programme bindings', () => {
  it('splits a single stop across programmes and ignores empty and cancelled shows', () => {
    const catalog = {
      performanceStatus: [{ performance_id: 3, status: 'cancelled' }],
      performanceShowSetlists: [
        { performance_id: 1, show_key: '1:day', programme_id: 'a', half: 'day', item_count: 1 },
        { performance_id: 1, show_key: '1:night', programme_id: 'b', half: 'night', item_count: 1 },
        { performance_id: 2, show_key: '2:x', programme_id: 'b', item_count: 1 },
        { performance_id: 3, show_key: '3:x', programme_id: 'a', item_count: 1 },
        { performance_id: 4, show_key: '4:x', programme_id: null, item_count: 0 },
      ].map((row) => ({ ...row, date: '2021-01-01' })),
    } as unknown as Catalog
    const view = buildTourSetlistTabs(catalog, [1, 2, 3, 4].map((performanceId) => ({
      performanceId, cityLabel: performanceId === 1 ? 'Tokyo' : 'Osaka', hasSetlist: true, startDate: null,
    })))
    expect(view.groups.map((g) => g.showKeys)).toEqual([['1:day'], ['1:night', '2:x']])
    expect(view.tabs.map((tab) => tab.label)).toEqual(['Tokyo 1/1 day', 'Tokyo 1/1 night / Osaka'])
  })

  it('keeps base positions across omitted and added tracks and allows an unbound show', () => {
    const song = { id: 1, title: 'A' }
    const input = {
      programmes: { base: [[song], [], [song]] },
      performances: { 1: { setlist: {
        title: 'Example', source: 'https://example.org', accessedAt: '2021-01-01', confidence: 'high',
        bindings: {
          '1:day': { programmeId: 'base', overrides: { 1: [], 2: [{ id: 2, title: 'B' }] } },
          '1:night': null,
        },
      } } },
    }
    const bindings = parsePerformanceSetlistCuration(input).performances.get(1)?.setlist?.bindings
    expect(bindings?.['1:day']?.songs.map((s) => [s.id, s.programmePosition])).toEqual([[2, 2], [1, 3]])
    expect(bindings?.['1:night']).toBeNull()
    expect(() => parsePerformanceSetlistCuration({ ...input, programmes: { base: [[song]] } })).toThrow(/overrides/)
    expect(() => parsePerformanceSetlistCuration({ ...input, programmes: {} })).toThrow(/Unknown programme/)
  })
})
