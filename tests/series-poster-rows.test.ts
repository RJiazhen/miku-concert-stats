import { describe, expect, it } from 'vitest'
import { buildSeriesPosterRows, latestSeriesPosters, seriesPosterCards } from '../shared/series-poster-rows.ts'
import type { PerformanceRow } from '../shared/types.ts'

/** One catalog 演出 with the fields the row builder reads. */
const performance = (id: number, seriesId: number, startDate: string | null): PerformanceRow => ({
  id,
  series_id: seriesId,
  name: `Show ${id}`,
  name_ja: null,
  venue_name: 'Venue',
  country_code: 'JP',
  start_date: startDate,
  end_date: null,
  showtime_local: null,
  timezone: null,
  time_precision: 'day',
  time_evidence: null,
  role: 'show',
  series_number: null,
  series_suffix: null,
  song_list_id: null,
  vocadb_status: null,
  source_url: `https://example.test/${id}`,
  retrieved_at: '2026-01-01',
})

const labels = {
  seriesLabel: () => 'Series',
  cityLabel: () => 'City',
  dateLabel: () => 'Date',
}

describe('series poster rows', () => {
  it('keeps a missing cover when the tour ending latest has no poster', () => {
    const rows = buildSeriesPosterRows({
      ...labels,
      tours: [
        { id: 'magical-mirai-2024', name: 'Mirai', seriesId: 81, sourceUrl: null, performanceIds: [1] },
        { id: 'no-art', name: 'Tour', seriesId: 81, sourceUrl: null, performanceIds: [2, 3] },
      ],
      performances: [
        performance(1, 81, '2024-09-01'),
        performance(2, 81, '2024-08-01'),
        performance(3, 81, '2024-10-01'),
      ],
    })
    expect(latestSeriesPosters(rows).get(81)).toBeNull()
    expect(latestSeriesPosters(rows.slice(1)).get(81)).toBeTruthy()
  })

  it('shows the full hourly VRChat run while counting its programme once', () => {
    const stop = { ...performance(3000000014, 908, '2026-09-21'), end_date: '2026-10-30' }
    const rows = buildSeriesPosterRows({
      ...labels,
      tours: [{ id: 'yozora-2026-vrchat', name: 'YOZORA', seriesId: 908, sourceUrl: null, performanceIds: [stop.id] }],
      performances: [stop],
    })
    expect(rows[0]).toMatchObject({ dates: '2026-09-21 – 2026-10-30', shows: 1 })
  })

  it('uses the localized tour name when the caller supplies one', () => {
    const rows = buildSeriesPosterRows({
      ...labels,
      tours: [
        { id: 'a', name: '初音ミク「マジカルミライ 2024」', seriesId: 1, sourceUrl: null, performanceIds: [1] },
        { id: 'b', name: 'HATSUNE MIKU EXPO 2024 North America', seriesId: 2, sourceUrl: null, performanceIds: [2] },
      ],
      performances: [performance(1, 1, '2024-08-17'), performance(2, 2, '2024-05-01')],
      tourLabel: (name, seriesId) => `${name} [${seriesId}]`,
    })
    expect(rows.map((row) => row.label)).toEqual([
      '初音ミク「マジカルミライ 2024」 [1]',
      'HATSUNE MIKU EXPO 2024 North America [2]',
    ])
  })

  it('keeps the registry name when no translator is passed', () => {
    const rows = buildSeriesPosterRows({
      ...labels,
      tours: [
        { id: 'a', name: '初音ミク「マジカルミライ 2024」', seriesId: 1, sourceUrl: null, performanceIds: [1] },
      ],
      performances: [performance(1, 1, '2024-08-17')],
    })
    expect(rows[0]?.label).toBe('初音ミク「マジカルミライ 2024」')
  })

  it('attaches the poster artwork id, its shape, and the detail href', () => {
    const rows = buildSeriesPosterRows({
      ...labels,
      tours: [
        { id: 'magical-mirai-2024', name: '初音ミク「マジカルミライ 2024」', seriesId: 81, sourceUrl: null, performanceIds: [1] },
      ],
      performances: [performance(1, 81, '2024-08-17')],
    })
    const cards = seriesPosterCards(rows)
    const card = cards[0]
    expect(card).toBeDefined()
    // Call the builder for real: a poster helper missing from the import list
    // only surfaces here, not in the row-only tests or a typecheck of the module.
    expect(card?.posterKey).toMatch(/^art-[0-9a-f]{12}$/)
    expect(card?.posterAspect).toBeGreaterThan(0)
    expect(card?.href).toBe('/tours/magical-mirai-2024?nav=series')
    expect(seriesPosterCards(rows, { adjacentScope: 'all' })[0]?.href).toBe(
      '/tours/magical-mirai-2024',
    )
  })
})
