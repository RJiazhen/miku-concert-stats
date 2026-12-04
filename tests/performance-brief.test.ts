import { describe, expect, it } from 'vitest'
import { performanceBrief, performanceLabel, type PerformanceIndexRow } from '../shared/performance-search.ts'

/** A row shaped like the real Tokyo symphony entry, whose full label is very long. */
const row: PerformanceIndexRow = {
  id: 8711,
  name: '初音ミクシンフォニー 2025 〜10th Anniversary〜 東京',
  nameEn: 'Hatsune Miku Symphony 2025 〜10th Anniversary〜 Tokyo',
  nameZh: '初音未来交响乐 2025 〜10th Anniversary〜 东京',
  venue: 'サントリーホール',
  series: { id: 256, name: '初音ミクシンフォニー', nameZh: '初音未来交响乐' },
  startDate: '2025-07-06',
  endDate: '2025-07-06',
}

describe('performanceBrief', () => {
  it('keeps the localized title and dates only', () => {
    expect(performanceBrief(row)).toBe('初音未来交响乐 2025 〜10th Anniversary〜 东京 · 2025-07-06')
  })

  it('is much shorter than the full label, which repeats three titles and the venue', () => {
    expect(performanceBrief(row).length).toBeLessThan(performanceLabel(row).length / 2)
  })

  it('falls back to the catalog title when no translation exists', () => {
    expect(performanceBrief({ id: 1, name: 'メルト', startDate: '2024-01-01', endDate: '2024-01-02' })).toBe(
      'メルト · 2024-01-01 – 2024-01-02',
    )
  })

  it('drops the date suffix when the row has no dates', () => {
    expect(performanceBrief({ id: 1, name: 'Show' })).toBe('Show')
  })
})
