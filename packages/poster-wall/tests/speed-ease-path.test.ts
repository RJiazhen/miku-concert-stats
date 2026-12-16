import { describe, expect, test } from 'vitest'
import { pathFractionFromSpeedEase, SPEED_EASE } from '../src/lab/shared/bezier'

describe('pathFractionFromSpeedEase', () => {
  test('linear speed ease yields ~τ² path (uniform accel)', () => {
    // 默认 SPEED_EASE = 线性 v∝τ → u≈τ²
    expect(pathFractionFromSpeedEase(SPEED_EASE, 0)).toBe(0)
    expect(pathFractionFromSpeedEase(SPEED_EASE, 1)).toBe(1)
    expect(pathFractionFromSpeedEase(SPEED_EASE, 0.5)).toBeCloseTo(0.25, 2)
    expect(pathFractionFromSpeedEase(SPEED_EASE, 0.8)).toBeCloseTo(0.64, 2)
  })

  test('flat-late speed ease covers more path mid-flight than linear', () => {
    // 速度快爬到高位：中段路程应大于匀加速的 0.25
    const quickRise = { x1: 0.05, y1: 0.9, x2: 0.2, y2: 1 }
    expect(pathFractionFromSpeedEase(quickRise, 0.5)).toBeGreaterThan(0.4)
  })
})
