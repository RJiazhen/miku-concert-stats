import { describe, expect, test } from 'vitest'
import {
  DEFAULT_LOD_CONFIG,
  lodConfigOf,
  lodIsSolid,
  lodKindAt,
  lodLevelOf,
  lodPaintPlanOf,
  normalizeLodGates,
  smoothstep01,
} from '../src/wall/lod'
import { sourceBandOf } from '../src/wall/images'

describe('lodLevelOf / sourceBandOf', () => {
  test('maps row height across 5 gates with default kinds', () => {
    expect(sourceBandOf(32)).toBe(0)
    expect(lodKindAt(0, DEFAULT_LOD_CONFIG)).toBe('full')
    expect(lodLevelOf(24)).toBe(1)
    expect(lodKindAt(1, DEFAULT_LOD_CONFIG)).toBe('thumb')
    expect(lodLevelOf(5.99)).toBe(4)
    expect(lodIsSolid(5.99)).toBe(true)
    expect(lodKindAt(4, DEFAULT_LOD_CONFIG)).toBe('solid')
  })

  test('mono is kind-driven, not hard-wired to last level', () => {
    // 末档改成小图：远景不再单色。
    const thumbsOnly = lodConfigOf(
      [48, 24, 12, 6, 0.5],
      [0, 1, 1, 1, 1],
      [48, 48, 32, 16, 8],
    )
    expect(lodLevelOf(3, thumbsOnly)).toBe(4)
    expect(lodIsSolid(3, thumbsOnly)).toBe(false)
    expect(lodKindAt(4, thumbsOnly)).toBe('thumb')

    // 中间档设为单色。
    const midSolid = lodConfigOf(
      [48, 24, 12, 6, 0.5],
      [0, 1, 2, 1, 1],
      [48, 48, 32, 16, 8],
    )
    // 档 2 = [12, 24)：单色；档 1 = [24, 48)：小图
    expect(lodIsSolid(15, midSolid)).toBe(true)
    expect(lodIsSolid(30, midSolid)).toBe(false)
  })

  test('custom gates from form change band boundaries', () => {
    const lod = lodConfigOf([80, 40, 20, 10, 2], [0, 1, 1, 1, 2], [64, 64, 32, 8, 4])
    expect(lodLevelOf(80, lod)).toBe(0)
    expect(lodLevelOf(79, lod)).toBe(1)
    expect(lodIsSolid(9.5, lod)).toBe(true)
  })

  test('normalizeLodGates sorts and separates equal gates', () => {
    expect(normalizeLodGates(12, 48, 6, 24, 0.5)).toEqual([48, 24, 12, 6, 0.5])
    const tied = normalizeLodGates(20, 20, 20, 20, 20)
    expect(tied[0]).toBeGreaterThan(tied[1]!)
    expect(tied[3]).toBeGreaterThan(tied[4]!)
  })

  test('DEFAULT_LOD_CONFIG matches LIMITS fallbacks', () => {
    expect(DEFAULT_LOD_CONFIG.gates).toEqual([32, 24, 12, 6, 0.5])
    expect(DEFAULT_LOD_CONFIG.kinds).toEqual(['full', 'thumb', 'thumb', 'thumb', 'solid'])
    expect(DEFAULT_LOD_CONFIG.bakeHeights).toEqual([48, 48, 32, 16, 8])
    expect(DEFAULT_LOD_CONFIG.blendPx).toBe(6)
  })

  test('lodPaintPlanOf crossfades solid into sharper thumb near gate', () => {
    const lod = DEFAULT_LOD_CONFIG
    // 档 4 单色；上一清晰档门槛 = gates[3] = 6，带宽 6 → 带 [0, 6]。
    expect(lodPaintPlanOf(0, lod)).toEqual({
      solidUnderlay: true,
      imageAlpha: 0,
      imageLevel: null,
    })
    const mid = lodPaintPlanOf(3, lod)
    expect(mid.solidUnderlay).toBe(true)
    expect(mid.imageLevel).toBe(3)
    expect(mid.imageAlpha).toBeCloseTo(smoothstep01(3 / 6), 5)
    // 已进入档 3（小图）：无单色垫底。
    expect(lodPaintPlanOf(6, lod)).toEqual({
      solidUnderlay: false,
      imageAlpha: 1,
      imageLevel: 3,
    })
    // blendPx = 0：硬切纯单色。
    const hard = lodConfigOf(
      lod.gates as [number, number, number, number, number],
      [0, 1, 1, 1, 2],
      lod.bakeHeights as [number, number, number, number, number],
      0,
    )
    expect(lodPaintPlanOf(5.5, hard)).toEqual({
      solidUnderlay: true,
      imageAlpha: 0,
      imageLevel: null,
    })
  })
})
