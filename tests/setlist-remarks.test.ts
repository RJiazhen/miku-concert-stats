import { expect, it } from 'vitest'
import ensembles from '../data/performance-ensembles.json'
import remarks from '../data/setlist-remarks.json'
import { setlistRemarkLines } from '../shared/setlist-remarks.ts'

it('keeps ensemble names at the stop level and shares the song remark', () => {
  expect(ensembles[2870].choir).toBe('NHK東京児童合唱団')
  expect(ensembles[2871].choir).toBe('大阪すみよし少年少女合唱団')
  const details = [remarks['合唱団（コーラス）'].zh]
  const shared = ['横滨', '大阪'].map((scope) => ({ scope, details }))
  expect(setlistRemarkLines(shared, true)).toEqual(['合唱团和声'])
  expect(setlistRemarkLines(shared, false)).toEqual(['横滨 · 合唱团和声', '大阪 · 合唱团和声'])
})
