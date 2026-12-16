import { describe, expect, test } from 'vitest'
import { emptyRawOptions, LIMITS, normalizeOptions } from '../src/lab/shared/normalize'

describe('normalize empty lab form', () => {
  test('null fields use LIMITS.fallback, not Number(null)→0 clamped to min', () => {
    const options = normalizeOptions(emptyRawOptions())
    expect(options.fillSeconds).toBeCloseTo(LIMITS.fillSeconds.fallback!, 6)
    expect(options.fillSeconds).toBe(9.39)
    expect(options.openingZoom).toBe(0.6)
    expect(options.rows).toBe(8)
    expect(options.anchorY).toBeCloseTo(-29_040, 0)
    expect(options.anchorX).toBeCloseTo(0, 6)
    expect(options.pullProgress).toBeCloseTo(15 / 17.5, 6)
    expect(options.openingPadRows).toBe(1)
    expect(options.openingMatchMinProgress).toBeCloseTo(0.5, 6)
    expect(options.nearMatchCount).toBe(50)
    expect(options.nearMatchRadius).toBeCloseTo(1920 / (2 * 0.138), 6)
    expect(options.showNearMatchRadius).toBe(false)
    expect(options.showFarView).toBe(true)
    expect(options.openingBend).toBeCloseTo(0.5, 6)
    expect(options.flightEdgeDensity).toBeCloseTo(0.0039, 6)
    expect(options.flightDensityEaseX1).toBeCloseTo(1 / 3, 6)
    expect(options.flightDensityEaseY2).toBeCloseTo(2 / 3, 6)
    expect(options.pathEaseAffectsSpeed).toBe(true)
    expect(options.speedEaseX1).toBeCloseTo(1 / 3, 6)
    expect(options.showOffscreen).toBe(false)
    expect(options.assembleProgress).toBeCloseTo(0.136364, 6)
    expect(options.freeX).toBeNull()
    expect(options.freeY).toBeNull()
  })

  test('legacy second/frame keys migrate into progress when new keys are unset', () => {
    const options = normalizeOptions({
      fillSeconds: 20,
      pullSeconds: 10,
      minFlight: 2,
      stackCeil: 2,
      decorDensity: 1.5,
    })
    expect(options.pullProgress).toBeCloseTo(10 / 20, 6)
    for (const dead of ['minFlightProgress', 'stackCeil', 'decorDensity', 'hideDecor']) {
      expect(dead in options).toBe(false)
    }
  })

  test('legacy scatter speed keys are ignored', () => {
    const options = normalizeOptions({ decorScreenSpeed: 5, screenSpeed: 2, openingExitScreenSpeed: 99 })
    expect('openingExitScreenSpeed' in options).toBe(false)
    expect(options.openingBend).toBeCloseTo(0.5, 6)
  })
})
