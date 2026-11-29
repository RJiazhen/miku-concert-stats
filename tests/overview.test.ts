import { describe, expect, it } from 'vitest'
import {
  buildPerformanceOverview,
  buildSeriesOverview,
  buildTourOverview,
  type OverviewPerformance,
} from '../shared/overview.ts'
import type { Tour } from '../shared/tours.ts'

/** 演出 fixture; defaults are one day in Tokyo with a setlist. */
const performance = (overrides: Partial<OverviewPerformance> & Pick<OverviewPerformance, 'id' | 'series_id'>): OverviewPerformance => ({
  name: `Show ${overrides.id}`,
  name_ja: null,
  venue_name: null,
  series_suffix: null,
  start_date: '2024-08-30',
  end_date: null,
  showtime_local: null,
  song_list_id: 1,
  series_number: 2024,
  ...overrides,
})

describe('buildSeriesOverview', () => {
  it('groups 演出 by series and totals 场次', () => {
    const rows = buildSeriesOverview(
      [
        { id: 81, name: 'マジカルミライ' },
        { id: 82, name: 'MIKU EXPO' },
      ],
      [
        performance({ id: 1, series_id: 81, start_date: '2024-08-30', end_date: '2024-09-01' }),
        performance({ id: 2, series_id: 81, start_date: '2024-08-30' }),
        performance({ id: 3, series_id: 82, start_date: '2023-05-01' }),
      ],
    )
    expect(rows).toHaveLength(2)
    const mirai = rows.find((row) => row.seriesId === 81)
    expect(mirai).toMatchObject({ performances: 2, shows: 4, firstYear: 2024, lastYear: 2024, firstDate: '2024-08-30', lastDate: '2024-08-30' })
    const expo = rows.find((row) => row.seriesId === 82)
    expect(expo).toMatchObject({ performances: 1, shows: 1, firstYear: 2023, lastYear: 2023 })
  })

  it('orders series by first 演出 date and puts undated series last', () => {
    const rows = buildSeriesOverview(
      [
        { id: 1, name: 'Undated' },
        { id: 2, name: 'Later' },
        { id: 3, name: 'Earlier' },
      ],
      [
        performance({ id: 1, series_id: 2, start_date: '2020-01-01' }),
        performance({ id: 2, series_id: 3, start_date: '2010-01-01' }),
        performance({ id: 3, series_id: 1, start_date: null }),
      ],
    )
    expect(rows.map((row) => row.seriesId)).toEqual([3, 2, 1])
  })

  it('prefers the supplied 场次 counts over calendar days', () => {
    const rows = buildSeriesOverview(
      [{ id: 1, name: 'Series' }],
      [performance({ id: 1, series_id: 1, start_date: '2024-08-30' })],
      new Map([[1, 2]]),
    )
    expect(rows[0]?.shows).toBe(2)
  })

  it('keeps a series without 演出 as an empty row', () => {
    const rows = buildSeriesOverview([{ id: 1, name: 'Empty' }], [])
    expect(rows[0]).toMatchObject({ performances: 0, shows: 0, firstYear: null, lastYear: null, firstDate: null, lastDate: null })
  })
})

describe('buildPerformanceOverview', () => {
  it('prints one row per 演出, newest first, with the undated rows last', () => {
    const rows = buildPerformanceOverview([
      performance({ id: 1, series_id: 81, start_date: '2019-08-30' }),
      performance({ id: 2, series_id: 81, start_date: null }),
      performance({ id: 3, series_id: 81, start_date: '2024-08-30', end_date: '2024-09-01' }),
    ])
    expect(rows.map((row) => row.id)).toEqual([3, 1, 2])
    expect(rows[0]).toMatchObject({ dates: '2024-08-30 – 2024-09-01', year: 2024, shows: 3, hasSetlist: true })
    expect(rows[2]).toMatchObject({ dates: null, year: null })
  })

  it('marks a 演出 without a setlist', () => {
    const rows = buildPerformanceOverview([performance({ id: 1, series_id: 81, song_list_id: null })])
    expect(rows[0]?.hasSetlist).toBe(false)
  })

  it('treats a wiki-sourced 演出 as having a setlist when given the derived ids', () => {
    const wikiOnly = performance({ id: 1, series_id: 173, song_list_id: null })
    expect(buildPerformanceOverview([wikiOnly])[0]?.hasSetlist).toBe(false)
    expect(buildPerformanceOverview([wikiOnly], undefined, new Set([1]))[0]?.hasSetlist).toBe(true)
    // An id absent from the set stays without a setlist.
    expect(buildPerformanceOverview([wikiOnly], undefined, new Set([2]))[0]?.hasSetlist).toBe(false)
  })
})

/** Minimal tour fixture for overview rows. */
const tour = (overrides: Partial<Tour> & Pick<Tour, 'id' | 'performanceIds'>): Tour => ({
  name: overrides.name ?? overrides.id,
  seriesId: overrides.seriesId ?? 81,
  sourceUrl: overrides.sourceUrl ?? null,
  ...overrides,
})

describe('buildTourOverview', () => {
  it('prints one row per tour, newest last-stop first, with locations-ready stop order', () => {
    const rows = buildTourOverview(
      [
        tour({ id: 'older', performanceIds: [1], seriesId: 81 }),
        tour({ id: 'newer', performanceIds: [3, 2], seriesId: 82 }),
        tour({ id: 'empty', performanceIds: [99], seriesId: 81 }),
      ],
      [
        performance({ id: 1, series_id: 81, start_date: '2019-08-30', venue_name: 'Tokyo' }),
        performance({ id: 2, series_id: 82, start_date: '2024-05-01', venue_name: 'Osaka' }),
        performance({ id: 3, series_id: 82, start_date: '2024-04-01', venue_name: 'Nagoya' }),
      ],
    )
    expect(rows.map((row) => row.id)).toEqual(['newer', 'older'])
    expect(rows[0]).toMatchObject({
      dates: '2024-04-01 – 2024-05-01',
      year: 2024,
      performanceIds: [3, 2],
      venues: ['Nagoya', 'Osaka'],
      shows: 2,
      hasSetlist: true,
    })
  })

  it('marks a tour with a setlist when any stop is listed', () => {
    const rows = buildTourOverview(
      [tour({ id: 'mixed', performanceIds: [1, 2] })],
      [
        performance({ id: 1, series_id: 81, song_list_id: null }),
        performance({ id: 2, series_id: 81, song_list_id: null }),
      ],
      undefined,
      new Set([2]),
    )
    expect(rows[0]?.hasSetlist).toBe(true)
  })

  it('uses registry original dates for undated cancelled tours and sorts by them', () => {
    const rows = buildTourOverview(
      [
        tour({ id: 'dated-2019', performanceIds: [1] }),
        tour({
          id: 'cancelled-2020',
          performanceIds: [2],
          originalFirstDate: '2020-09-04',
          originalLastDate: '2020-10-24',
        }),
        tour({ id: 'dated-2021', performanceIds: [3] }),
        tour({ id: 'still-undated', performanceIds: [4] }),
      ],
      [
        performance({ id: 1, series_id: 81, start_date: '2019-08-30' }),
        performance({ id: 2, series_id: 82, start_date: null, song_list_id: null }),
        performance({ id: 3, series_id: 81, start_date: '2021-06-01' }),
        performance({ id: 4, series_id: 81, start_date: null, song_list_id: null }),
      ],
    )
    expect(rows.map((row) => row.id)).toEqual([
      'dated-2021',
      'cancelled-2020',
      'dated-2019',
      'still-undated',
    ])
    expect(rows[1]).toMatchObject({
      dates: '2020-09-04 – 2020-10-24',
      year: 2020,
      firstDate: '2020-09-04',
      lastDate: '2020-10-24',
    })
  })
})
