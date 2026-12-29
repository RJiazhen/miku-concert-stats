import { expect, it } from 'vitest'
import ensembles from '../data/performance-ensembles.json'
import remarks from '../data/setlist-remarks.json'
import { normalizeSetlistRemark, setlistRemarkLines, splitMedleyRemark } from '../shared/setlist-remarks.ts'

it('keeps ensemble names at the stop level and shares the song remark', () => {
  expect(ensembles[2870].choir).toBe('NHK東京児童合唱団')
  expect(ensembles[2871].choir).toBe('大阪すみよし少年少女合唱団')
  const details = [remarks['合唱団（コーラス）'].zh]
  const shared = ['横滨', '大阪'].map((scope) => ({ scope, details }))
  expect(setlistRemarkLines(shared, true)).toEqual(['合唱团和声'])
  expect(setlistRemarkLines(shared, false)).toEqual(['横滨 · 合唱团和声', '大阪 · 合唱团和声'])
})

it('splits 2019 baseline medley remarks from ordinary notes', () => {
  expect(splitMedleyRemark('メドレー')).toEqual({ marker: true, titles: [], details: [] })
  expect(splitMedleyRemark('メドレー：巡音ルカメドレー')).toEqual({
    marker: false,
    titles: ['メドレー：巡音ルカメドレー'],
    details: [],
  })
  expect(splitMedleyRemark('メドレー：Christmas special（管弦乐小品）')).toEqual({
    marker: false,
    titles: ['メドレー：Christmas special（管弦乐小品）'],
    details: [],
  })
  expect(splitMedleyRemark('メドレー（圣诞歌曲） / 歌唱未確認')).toEqual({
    marker: false,
    titles: ['メドレー（圣诞歌曲）'],
    details: ['歌唱未確認'],
  })
  expect(splitMedleyRemark('アンコール / 合唱団（コーラス）')).toEqual({
    marker: false,
    titles: [],
    details: ['アンコール', '合唱団（コーラス）'],
  })
  expect(splitMedleyRemark('メドレー：5th Anniversary ver.')).toEqual({
    marker: false,
    titles: ['メドレー：5th Anniversary ver.'],
    details: [],
  })
  expect(splitMedleyRemark(null)).toEqual({ marker: false, titles: [], details: [] })
})

it('normalizes show scopes and strips medley words from remarks', () => {
  expect(normalizeSetlistRemark('仅 东京 夜场')).toBe('东京 夜场')
  expect(normalizeSetlistRemark('僅 東京 夜場')).toBe('東京 夜場')
  expect(normalizeSetlistRemark('五周年版串烧')).toBe('五周年版')
  expect(normalizeSetlistRemark('和乐器与管弦乐串烧')).toBe('和乐器与管弦乐')
  expect(normalizeSetlistRemark('串烧：第二乐章')).toBe('第二乐章')
  expect(normalizeSetlistRemark('組曲：第二樂章')).toBe('第二樂章')
  expect(normalizeSetlistRemark('安可串烧')).toBe('安可')
  expect(normalizeSetlistRemark('（串烧）')).toBe('')
})
