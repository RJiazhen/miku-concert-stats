import { expect, it } from 'vitest'
import ensembles from '../data/performance-ensembles.json'
import { alternateChoirs, ensembleName } from '../shared/ensemble-names.ts'

it('localizes every named ensemble while preserving the Japanese catalog credits', () => {
  for (const credit of Object.values(ensembles)) {
    for (const name of Object.values(credit)) {
      if (!name) continue
      expect(ensembleName(name, 'ja')).toBe(name)
      for (const locale of ['zh', 'zh-Hant', 'en', 'ko'] as const) {
        expect(ensembleName(name, locale)).not.toBe(name)
      }
    }
  }
  expect(ensembleName('NHK東京児童合唱団ソリスト', 'zh')).toBe('NHK 东京儿童合唱团独唱者')
  expect(ensembleName('初音ミク', 'en')).toBe('初音ミク')
})

it('lists alternate choirs in show order and keeps shared leads once', () => {
  const a = ensembles[4878].choir
  const b = ensembles[4879].choir
  const miku = '初音ミク'
  expect(alternateChoirs([[a], [b], [a]])).toEqual({ leads: [], choirs: [a, b] })
  expect(alternateChoirs([[miku, a], [miku, b]])).toEqual({ leads: [miku], choirs: [a, b] })
  expect(ensembles[8035].choir).toBe('大阪すみよし少年少女合唱団')
  const soloists = [ensembles[8033].choir, ensembles[8035].choir].map((name) => name + 'ソリスト')
  expect(alternateChoirs(soloists.map((name) => [miku, name]))).toEqual({ leads: [miku], choirs: soloists })
  expect(alternateChoirs([[miku, a], [b]])).toBeNull()
  expect(alternateChoirs([[a], []])).toBeNull()
  expect(alternateChoirs([[a], undefined])).toBeNull()
})
