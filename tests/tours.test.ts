import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import toursRaw from '../data/tours.json'
import { applyCatalogSql } from '../scripts/build-catalog.ts'
import { localTourMatches } from '../shared/lookup.ts'
import type { TourOverviewRow } from '../shared/overview.ts'
import { parseTours } from '../shared/tours.ts'

describe('tour registry', () => {
  it('assigns every catalog 演出 to exactly one tour and keeps the checked groupings', () => {
    const index = parseTours(toursRaw)
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const performances = db.prepare('SELECT id, series_id FROM performances').all() as {
        id: number
        series_id: number
      }[]
      const assigned = performances.map((row) => index.byPerformanceId.get(row.id)?.id ?? null)
      expect(assigned.every((id) => id !== null)).toBe(true)
      expect(index.byPerformanceId.size).toBe(performances.length)
      for (const row of performances) {
        expect(index.byPerformanceId.get(row.id)?.seriesId).toBe(row.series_id)
      }
      const europe2026 = index.byId.get('miku-expo-2026-europe')
      expect(europe2026?.performanceIds).toEqual([12222, 12223, 12224, 12225, 12226, 12227, 12228, 12449])
      expect(index.byPerformanceId.get(1937)?.id).toBe('miku-expo-2014-los-angeles')
      expect(index.byPerformanceId.get(1938)?.id).toBe('miku-expo-2014-new-york')
      const tenth = index.byId.get('magical-mirai-10th-anniversary')
      expect(tenth?.performanceIds).toEqual([4233, 4234, 4235])
      expect(index.byPerformanceId.get(6045)?.id).toBe('magical-mirai-2023')
      expect(index.byId.get('japan-tour-2023-thunderbolt')?.performanceIds).toHaveLength(5)
      expect(index.byPerformanceId.get(12739)?.id).toBe('hatsune-miku-symphony-2026-2027')
      expect(index.byPerformanceId.get(12713)?.id).toBe('hatsune-miku-symphony-2026')
      expect(index.byPerformanceId.get(13209)?.id).toBe('hatsune-miku-symphony-2027')
      expect(index.byPerformanceId.get(13210)?.id).toBe('hatsune-miku-symphony-2027')
      expect(index.byId.get('hatsune-miku-symphony-2027')?.performanceIds).toEqual([13209, 13210])
      expect(index.byPerformanceId.get(2504)?.id).toBe('hatsune-miku-symphony-2018-2019')
      const cancelledExpo = index.byId.get('miku-expo-2020-usa-canada')
      expect(cancelledExpo).toMatchObject({
        originalFirstDate: '2020-09-04',
        originalLastDate: '2020-10-24',
      })
      const cancelledKodo = index.byId.get('hatsune-miku-x-kodo-2020')
      expect(cancelledKodo).toMatchObject({
        originalFirstDate: '2020-06-20',
        originalLastDate: '2020-06-21',
      })
    } finally {
      db.close()
    }
  })

  it('rejects a performance listed on two tours', () => {
    expect(() => parseTours({
      version: 1,
      checkedAt: '2026-11-24',
      tours: [
        { id: 'a', name: 'A', seriesId: 1, sourceUrl: null, performanceIds: [1] },
        { id: 'b', name: 'B', seriesId: 1, sourceUrl: null, performanceIds: [1] },
      ],
    })).toThrow('Performance 1 is in both a and b')
  })
})

/** Minimal overview row so the search test does not need a catalog. */
const overviewTour = (
  id: string,
  name: string,
  seriesId: number,
  performanceIds: number[] = [1],
): TourOverviewRow => ({
  id,
  name,
  seriesId,
  firstDate: null,
  lastDate: null,
  dates: null,
  year: null,
  performanceIds,
  venues: performanceIds.map(() => null),
  shows: performanceIds.length,
  hasSetlist: true,
})

describe('tour search', () => {
  // Newest first, as `buildTourOverview` returns them.
  const tours = [
    overviewTour('magical-mirai-2026', '初音ミク「マジカルミライ 2026」', 81, [3, 4]),
    overviewTour('miku-expo-2026-europe', 'MIKU EXPO 2026 Europe', 72, [5]),
    overviewTour('magical-mirai-2025', '初音ミク「マジカルミライ 2025」', 81, [6]),
  ]

  it('keeps the newest tour first inside one relevance band', () => {
    const hits = localTourMatches(tours, '初音ミク「マジカルミライ')
    expect(hits.total).toBe(2)
    expect(hits.items.map((hit) => hit.tourId)).toEqual(['magical-mirai-2026', 'magical-mirai-2025'])
  })

  it('also matches the caller’s localized series spelling', () => {
    const hits = localTourMatches(tours, '魔法未来', (row) => (row.seriesId === 81 ? ['魔法未来'] : []))
    expect(hits.items.map((hit) => hit.tourId)).toEqual(['magical-mirai-2026', 'magical-mirai-2025'])
  })

  it('reports every hit while capping the printed rows', () => {
    const hits = localTourMatches(tours, '2026', () => [], 1)
    expect(hits.total).toBe(2)
    expect(hits.items).toHaveLength(1)
  })
})
