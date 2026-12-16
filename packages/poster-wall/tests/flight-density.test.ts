import { expect, test } from 'vitest'
import { POSTER_GAP, ROW_GAP } from '../src/wall/config'
import { densityRatioAt, placeFlightField, placeLabFlightField } from '../src/lab/data/plan/flight-field'

test.each([['wall', placeFlightField], ['lab', placeLabFlightField]] as const)('%s fits a sparse rim well inside a uniformly sparse disk', (_, place) => {
  const field = place({
    count: 36610,
    centre: { x: 0, y: 0 },
    openingPatch: { left: -500, right: 500, top: -250, bottom: 250 },
    openingCells: [],
    rows: [{ index: 0 }],
    stackPeriod: 100 + ROW_GAP,
    rowHeight: 100,
    meanWidth: 70,
    edgeDensity: 0.0001,
    ease: { x1: 0, y1: 0, x2: 1, y2: 1 },
    maxViewTop: -5000,
  })
  expect(field.points).toHaveLength(36610)
  expect(field.points.every(({ x, y }) => Number.isFinite(x) && y - 50 > -5000)).toBe(true)
  // Exponential spacing expands the rim. Compare with the radius required
  // if the entire disk were at the minimum density.
  const uniformRadius = Math.sqrt(36610 * (70 + POSTER_GAP) * (100 + ROW_GAP) / (Math.PI * 0.0001))
  expect(field.span).toBeLessThan(uniformRadius / 3)
})

const geometry = {
  centre: { x: 10, y: -5 },
  openingPatch: { left: -20, right: 25, top: -25, bottom: 35 },
  ease: { x1: 1 / 3, y1: 1 / 3, x2: 2 / 3, y2: 2 / 3 },
}

test.each([
  [1, 0, 15], [-1, 0, 30], [0, 1, 40], [0, -1, 20],
  [0.6, -0.8, 25], [-0.6, 0.8, 50], [0.8, 0.6, 18.75],
])('density follows wall-to-rim distance along (%s, %s)', (dx, dy, start) => {
  const sample = (r: number) => densityRatioAt(geometry, 0.00001, 1e-9, 10 + dx * r, -5 + dy * r, 100)
  expect(sample(start)).toBeCloseTo(1, 9)
  expect(sample((start + 100) / 2)).toBeCloseTo(0.01, 8)
  expect(sample(100)).toBeCloseTo(0.0001, 9)
  expect(sample(110)).toBeCloseTo(0.0001, 9)
})

test('an anchor outside the opening still uses the original circle', () => {
  const input = { ...geometry, centre: { x: 50, y: -5 } }
  const sample = (x: number) => densityRatioAt(input, 1, 0.01, x, -5, 100)
  expect(sample(25)).toBe(1)
  expect(sample(87.5)).toBeCloseTo(0.1, 8)
  expect(sample(150)).toBeCloseTo(0.01, 9)
  expect(sample(-50)).toBeCloseTo(0.01, 9)
})
