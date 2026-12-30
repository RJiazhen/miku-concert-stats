import { describe, expect, it } from 'vitest'
import {
  parseSetlistFile,
  selectedShowKeys,
  trimSetlist,
  type ApiSetlistPerformance,
} from '../shared/setlist-api.ts'

/** One performance with two 場次, mirroring the generated asset shape. */
const performance = (): ApiSetlistPerformance => ({
  id: 7215,
  name: '初音ミク「マジカルミライ 2024」in TOKYO',
  nameEn: 'Magical Mirai 2024 in Tokyo',
  nameZh: '魔法未来 2024 东京',
  venue: '幕張メッセ',
  startDate: '2024-08-30',
  endDate: '2024-09-01',
  url: '/tours/magical-mirai-2024#p-7215',
  shows: [
    {
      key: '7215:2024-08-30:day',
      label: '2024-08-30 日场',
      date: '2024-08-30',
      items: [
        [1, 'ブリキノダンス', '马口铁之舞', '初披露'],
        [2, 'メルト', '融化', null],
      ],
    },
    {
      key: '7215:2024-08-30:night',
      label: '2024-08-30 夜场',
      date: '2024-08-30',
      items: [[1, '39', null, 'アンコール']],
    },
  ],
})

/** Default query: labels only, compact tuples, notes included. */
const baseQuery = { limit: 100, format: 'tuple' as const, includeNotes: true }

/** The 場次 rows of a response, or an empty list when the section was left out. */
const showsOf = (body: ReturnType<typeof trimSetlist>) => body.shows ?? []

describe('trimSetlist', () => {
  it('returns show labels without songs when show is omitted', () => {
    const body = trimSetlist(performance(), baseQuery)
    expect(body.showsTotal).toBe(2)
    expect(showsOf(body).map((show) => show.itemCount)).toEqual([2, 1])
    expect(showsOf(body).every((show) => show.items === undefined)).toBe(true)
  })

  it('returns only the asked show, as compact tuples', () => {
    const body = trimSetlist(performance(), { ...baseQuery, show: '7215:2024-08-30:night' })
    const night = showsOf(body).find((show) => show.key === '7215:2024-08-30:night')
    const day = showsOf(body).find((show) => show.key === '7215:2024-08-30:day')
    expect(night?.items).toEqual([[1, '39', null, 'アンコール']])
    expect(day?.items).toBeUndefined()
  })

  it('returns every show for show=all', () => {
    const body = trimSetlist(performance(), { ...baseQuery, show: 'all' })
    expect(showsOf(body).every((show) => Array.isArray(show.items))).toBe(true)
  })

  it('bounds the song list and flags truncation', () => {
    const body = trimSetlist(performance(), { ...baseQuery, show: 'all', limit: 1 })
    const day = showsOf(body).find((show) => show.key === '7215:2024-08-30:day')
    expect(day?.items).toHaveLength(1)
    expect(day?.truncated).toBe(true)
    expect(day?.itemCount).toBe(2)
  })

  it('drops the note field on request', () => {
    const body = trimSetlist(performance(), { ...baseQuery, show: 'all', includeNotes: false })
    expect(body.itemFields).toEqual(['position', 'name', 'nameZh'])
    const day = showsOf(body).find((show) => show.key === '7215:2024-08-30:day')
    expect(day?.items?.[0]).toEqual([1, 'ブリキノダンス', '马口铁之舞'])
  })

  it('renders plain objects for format=object', () => {
    const body = trimSetlist(performance(), { ...baseQuery, show: 'all', format: 'object' })
    const night = showsOf(body).find((show) => show.key === '7215:2024-08-30:night')
    expect(night?.items?.[0]).toEqual({ position: 1, name: '39', nameZh: null, notes: 'アンコール' })
  })

  it('carries the performance page so callers can link it', () => {
    const body = trimSetlist(performance(), baseQuery)
    expect(body.performance?.url).toBe('/tours/magical-mirai-2024#p-7215')
    expect(body.performance?.nameZh).toBe('魔法未来 2024 东京')
  })

  it('leaves out the sections the caller did not ask for', () => {
    const body = trimSetlist(performance(), { ...baseQuery, show: 'all', include: ['shows'] })
    expect(body.performance).toBeUndefined()
    expect(body.showsTotal).toBe(2)
    expect(showsOf(body)).toHaveLength(2)
  })
})

describe('selectedShowKeys', () => {
  it('treats an unknown key as no selection', () => {
    expect(selectedShowKeys(performance(), 'nope')).toEqual([])
  })

  it('maps all to every key', () => {
    expect(selectedShowKeys(performance(), 'all')).toHaveLength(2)
  })
})

describe('parseSetlistFile', () => {
  it('keeps valid rows and drops malformed ones', () => {
    const parsed = parseSetlistFile({
      performances: [
        { id: 1, name: 'Show', venue: 'V', url: '/u', shows: [{ key: 'k', label: 'L', items: [[1, 'A', null, null]] }] },
        { id: 'x', name: 'bad' },
        null,
      ],
    })
    expect(parsed).toHaveLength(1)
    expect(parsed[0]?.shows[0]?.items[0]).toEqual([1, 'A', null, null])
  })

  it('returns nothing for a missing payload', () => {
    expect(parseSetlistFile(null)).toEqual([])
    expect(parseSetlistFile({})).toEqual([])
  })
})
