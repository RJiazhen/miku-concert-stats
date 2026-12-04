import { describe, expect, it } from 'vitest'
import {
  performanceDateRange,
  performanceLabel,
  performanceQueryTokens,
  queryLooksCorrupted,
  searchPerformances,
  type PerformanceIndexRow,
} from '../shared/performance-search.ts'

/** Two Tokyo performances from different tours, plus a Fukuoka one. */
const fixture = (): PerformanceIndexRow[] => [
  {
    id: 7215,
    name: '初音ミク「マジカルミライ 2024」in TOKYO',
    nameEn: 'Magical Mirai 2024 in Tokyo',
    nameZh: '魔法未来 2024 东京',
    venue: '幕張メッセ',
    venueEn: 'Makuhari Messe',
    series: { id: 81, name: '初音ミク「マジカルミライ」', nameEn: 'Magical Mirai', nameZh: '魔法未来' },
    startDate: '2024-08-30',
    endDate: '2024-09-01',
    showCount: 6,
    hasSetlist: true,
    url: 'https://example.test/tours/magical-mirai-2024#p-7215',
  },
  {
    id: 9001,
    name: 'MIKU WITH YOU 2024 in TOKYO',
    nameEn: 'MIKU WITH YOU 2024 in Tokyo',
    nameZh: '未来有你 2024 东京',
    venue: 'Tokyo International Forum',
    series: { id: 12, name: 'MIKU WITH YOU', nameEn: 'MIKU WITH YOU', nameZh: '未来有你' },
    startDate: '2024-11-02',
    endDate: null,
    showCount: 2,
    hasSetlist: true,
    url: '',
  },
  {
    id: 7214,
    name: '初音ミク「マジカルミライ 2024」in FUKUOKA',
    nameEn: 'Magical Mirai 2024 in Fukuoka',
    nameZh: '魔法未来 2024 福冈',
    venue: '福岡国際会議場',
    series: { id: 81, name: '初音ミク「マジカルミライ」', nameEn: 'Magical Mirai', nameZh: '魔法未来' },
    startDate: '2024-08-17',
    endDate: '2024-08-18',
    showCount: 4,
    hasSetlist: true,
  },
]

describe('performanceQueryTokens', () => {
  it('keeps place names and drops question words', () => {
    const tokens = performanceQueryTokens('东京场的歌单是什么？')
    expect(tokens).toContain('东京')
    expect(tokens).not.toContain('歌单')
  })

  it('keeps latin words and years', () => {
    const tokens = performanceQueryTokens('Magical Mirai 2024 setlist')
    expect(tokens).toEqual(expect.arrayContaining(['magical', 'mirai', '2024']))
  })

  it('splits a title glued to its year, so 「魔法未来2024东京」 is searchable', () => {
    const tokens = performanceQueryTokens('魔法未来2024东京场的歌单是什么？')
    expect(tokens).toEqual(expect.arrayContaining(['魔法未来', '2024', '东京']))
    expect(tokens).not.toContain('魔法未来2024东京')
  })
})

describe('queryLooksCorrupted', () => {
  it('flags the literal escape text the model produces', () => {
    const query = String.raw`Hatsune Miku Symphony 2025 \u3000\u201410th Anniversary\u201d Tokyo`
    expect(queryLooksCorrupted(fixture(), query)).toBe(true)
  })

  it('flags nonsense characters instead of whole words', () => {
    expect(queryLooksCorrupted(fixture(), '髓明期三十京都')).toBe(true)
  })

  it('accepts a clean query', () => {
    expect(queryLooksCorrupted(fixture(), '魔法未来 2024 东京')).toBe(false)
    expect(queryLooksCorrupted(fixture(), '东京场的歌单是什么？')).toBe(false)
  })
})

describe('searchPerformances', () => {
  it('returns every performance for an ambiguous city so the model can ask which one', () => {
    const matches = searchPerformances(fixture(), '东京场的歌单是什么？')
    expect(matches.map((row) => row.id).sort()).toEqual([7215, 9001])
  })

  it('narrows to one performance when the tour and city are both given', () => {
    const matches = searchPerformances(fixture(), '魔法未来 2024 东京')
    expect(matches.map((row) => row.id)).toEqual([7215])
  })

  it('returns nothing when the text has no catalog match', () => {
    expect(searchPerformances(fixture(), '伦敦场')).toEqual([])
  })

  it('respects the row limit', () => {
    expect(searchPerformances(fixture(), '东京', 1)).toHaveLength(1)
  })
})

describe('searchPerformances with corrupted tool arguments', () => {
  /** A row shaped like the real 2025 symphony entry. */
  const symphony: PerformanceIndexRow = {
    id: 8711,
    name: '初音ミクシンフォニー 2025 〜10th Anniversary〜 東京',
    nameEn: 'Hatsune Miku Symphony 2025 〜10th Anniversary〜 Tokyo',
    nameZh: '初音未来交响乐 2025 〜10th Anniversary〜 东京',
    venue: 'サントリーホール',
    series: { id: 256, name: '初音ミクシンフォニー', nameEn: 'Hatsune Miku Symphony', nameZh: '初音未来交响乐' },
    startDate: '2025-07-06',
    endDate: '2025-07-06',
    showCount: 1,
    hasSetlist: true,
  }

  it('ignores literal escape sequences the model added', () => {
    // This is exactly what the live model sent: `\u3000\u2014` and `\u201d` as text.
    const query = String.raw`Hatsune Miku Symphony 2025 \u3000\u201410th Anniversary\u201d Tokyo`
    expect(searchPerformances([symphony], query).map((row) => row.id)).toEqual([8711])
  })

  it('ignores characters the model corrupted while retyping a title', () => {
    const query = '初楽本轉曲楽三日成機三年度標流 2025 10th Anniversary 東京'
    expect(searchPerformances([symphony], query).map((row) => row.id)).toEqual([8711])
  })

  it('still returns nothing when every meaningful token misses', () => {
    expect(searchPerformances([symphony], '伦敦 2019')).toEqual([])
  })

  it('keeps an ambiguous city query broad', () => {
    const rows = [...fixture(), symphony]
    expect(searchPerformances(rows, '东京场的歌单是什么？').length).toBeGreaterThan(1)
  })
})

describe('performanceLabel', () => {
  it('lists Chinese, original, and English titles with venue and dates', () => {
    const label = performanceLabel(fixture()[0] as PerformanceIndexRow)
    expect(label).toContain('魔法未来 2024 东京')
    expect(label).toContain('Magical Mirai 2024 in Tokyo')
    expect(label).toContain('幕張メッセ')
    expect(label).toContain('2024-08-30 – 2024-09-01')
  })
})

describe('performanceDateRange', () => {
  it('collapses a single-day range', () => {
    expect(performanceDateRange({ id: 1, name: 'x', startDate: '2024-11-02', endDate: '2024-11-02' })).toBe('2024-11-02')
    expect(performanceDateRange({ id: 1, name: 'x', startDate: null })).toBe('')
  })
})
