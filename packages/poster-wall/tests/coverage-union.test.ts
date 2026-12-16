import { describe, expect, test } from 'vitest'
import { posterCrowdWeight, unionCoverageFrac } from '../src/lab/data/coverage'
import { rectAt } from '../src/lab/shared/rect'

describe('unionCoverageFrac', () => {
  const box = { left: -1, right: 1, top: -1, bottom: 1 }

  test('identical overlapping rects count once', () => {
    const a = rectAt(0, 0, 1, 1)
    const one = unionCoverageFrac([a], box, 40)
    const two = unionCoverageFrac([a, a], box, 40)
    expect(two).toBeCloseTo(one, 6)
    expect(one).toBeGreaterThan(0.2)
    expect(one).toBeLessThan(0.3)
  })

  test('disjoint rects add roughly', () => {
    const left = rectAt(-0.6, 0, 0.5, 0.5)
    const right = rectAt(0.6, 0, 0.5, 0.5)
    const only = unionCoverageFrac([left], box, 40)
    const both = unionCoverageFrac([left, right], box, 40)
    expect(both).toBeGreaterThan(only * 1.7)
    expect(both).toBeLessThanOrEqual(1)
  })

  test('smaller poster weight raises occupancy vs equal-area large', () => {
    const ref = 1
    const small = { rect: rectAt(0, 0, 0.4, 0.4), weight: posterCrowdWeight(0.16, ref, 0.45) }
    const large = { rect: rectAt(0, 0, 1, 1), weight: posterCrowdWeight(1, ref, 0.45) }
    expect(small.weight).toBeGreaterThan(large.weight)
    expect(unionCoverageFrac([small], box, 40)).toBeGreaterThan(
      unionCoverageFrac([{ rect: small.rect, weight: 1 }], box, 40),
    )
  })
})
