import { describe, expect, test } from 'vitest'
import { DEFAULT_LOD_CONFIG, lodBandUpperPx, lodCellPxRefOf, lodConfigOf } from '../src/wall/lod'
import {
  filledCountAtProgress,
  tierCapAt,
  tierCapsFromPlan,
} from '../src/lab/render/tier-caps'
import type { CameraLike } from '../src/lab/shared/camera'

/**
 * 固定 zoom 曲线的测试相机：progress 越大 zoom 越小（拉远）。
 *
 * @param start 开场 zoom
 * @param end 终点 zoom
 */
const zoomCamera = (start: number, end: number): CameraLike => ({
  viewAt: (progress: number) => {
    const t = Math.min(1, Math.max(0, progress))
    const zoom = start + (end - start) * t
    return {
      progress: t,
      zoom,
      pan: { x: 0, y: 0 },
      box: { left: -1, right: 1, top: -1, bottom: 1 },
    }
  },
})

describe('lodBandUpperPx / lodCellPxRefOf', () => {
  test('band upper is previous gate; level 0 is infinite', () => {
    expect(lodBandUpperPx(0)).toBe(Number.POSITIVE_INFINITY)
    expect(lodBandUpperPx(1)).toBe(DEFAULT_LOD_CONFIG.gates[0])
    expect(lodBandUpperPx(2)).toBe(DEFAULT_LOD_CONFIG.gates[1])
  })

  test('cellPxRef uses max(bake, band top) for mid tiers', () => {
    // 档 2：上沿 = gates[1]=24，bake=32 → 32
    expect(lodCellPxRefOf(2)).toBe(Math.max(DEFAULT_LOD_CONFIG.bakeHeights[2]!, DEFAULT_LOD_CONFIG.gates[1]!))
    // 档 3：上沿 = gates[2]=12，bake=16 → 16
    expect(lodCellPxRefOf(3)).toBe(Math.max(DEFAULT_LOD_CONFIG.bakeHeights[3]!, DEFAULT_LOD_CONFIG.gates[2]!))
  })
})

describe('tierCapsFromPlan', () => {
  test('filledCountAtProgress counts fillAt <= progress', () => {
    const slots = [{ fillAt: 0 }, { fillAt: 0.5 }, { fillAt: 1 }]
    expect(filledCountAtProgress(slots, 0)).toBe(1)
    expect(filledCountAtProgress(slots, 0.5)).toBe(2)
    expect(filledCountAtProgress(slots, 1)).toBe(3)
  })

  test('caps grow on farther bands as fill and zoom-out progress', () => {
    // rowHeight=100 → posterPx = 100 * zoom；gates 32/24/12/6/0.5
    // zoom 0.4 → px 40 → 档 0；zoom 0.1 → px 10 → 档 3
    const slots = Array.from({ length: 20 }, (_, index) => ({
      fillAt: index / 19,
    }))
    const caps = tierCapsFromPlan({
      slots,
      camera: zoomCamera(0.4, 0.05),
      rowHeight: 100,
      lod: DEFAULT_LOD_CONFIG,
      samples: 40,
      margin: 0,
    })
    // 近景早期已填少；远景后期已填多
    expect(tierCapAt(caps, 0)).toBeLessThanOrEqual(tierCapAt(caps, 3) || 20)
    expect(caps.some((value) => value > 0)).toBe(true)
    const sum = caps.reduce((a, b) => a + b, 0)
    expect(sum).toBeGreaterThan(0)
  })

  test('margin inflates caps', () => {
    const slots = [{ fillAt: 0 }, { fillAt: 0 }, { fillAt: 0 }, { fillAt: 0 }, { fillAt: 0 }]
    const lod = lodConfigOf([100, 50, 25, 10, 0.5], [1, 1, 1, 1, 1], [48, 48, 32, 16, 8])
    // 恒定大 zoom → 始终档 0，已填 5
    const base = tierCapsFromPlan({
      slots,
      camera: zoomCamera(2, 2),
      rowHeight: 100,
      lod,
      margin: 0,
      samples: 4,
    })
    const padded = tierCapsFromPlan({
      slots,
      camera: zoomCamera(2, 2),
      rowHeight: 100,
      lod,
      margin: 0.2,
      samples: 4,
    })
    expect(base[0]).toBe(5)
    expect(padded[0]).toBe(6)
  })
})
