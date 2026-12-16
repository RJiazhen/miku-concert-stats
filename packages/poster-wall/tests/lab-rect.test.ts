import { describe, expect, test } from 'vitest'
import {
  intersectionArea,
  rectAt,
  rectContains,
  rectFullyContains,
  rectsOverlap,
  rectsOverlapArea,
  type Rect,
} from '../src/lab/shared/rect'

/**
 * 矩形几何工具。
 *
 * 这三个函数是三条判定路径的共同基础：绘制裁剪、关注视野、槽位重叠。它们的差异全在
 * **边界相接**这一点上，而那一点在代码里几乎看不出来、却会改变几十万次判定，所以这里逐条钉住。
 */
describe('矩形几何', () => {
  /** 一个 10 × 10 的矩形，中心在 (0, 0)。 */
  const a: Rect = rectAt(0, 0, 10, 10)

  test('rectAt 用中心与尺寸构造', () => {
    expect(a).toEqual({ left: -5, right: 5, top: -5, bottom: 5 })
    // 非方形也一样。
    expect(rectAt(100, -20, 4, 2)).toEqual({ left: 98, right: 102, top: -21, bottom: -19 })
  })

  test('重叠：相交、包含、分离', () => {
    // 相交。
    expect(rectsOverlap(a, rectAt(4, 4, 10, 10))).toBe(true)
    // 一个完全包含另一个。
    expect(rectsOverlap(a, rectAt(0, 0, 2, 2))).toBe(true)
    expect(rectsOverlap(rectAt(0, 0, 2, 2), a)).toBe(true)
    // 完全分离。
    expect(rectsOverlap(a, rectAt(100, 0, 10, 10))).toBe(false)
    // 只在某一个轴上分开，也算分离。
    expect(rectsOverlap(a, rectAt(0, 100, 10, 10))).toBe(false)
  })

  test('rectsOverlap 把边界相接算作重叠', () => {
    // 右边缘正好贴左边缘。
    expect(rectsOverlap(a, rectAt(10, 0, 10, 10))).toBe(true)
    expect(rectsOverlap(a, rectAt(-10, 0, 10, 10))).toBe(true)
    expect(rectsOverlap(a, rectAt(0, 10, 10, 10))).toBe(true)
    // 只在一个角上相接。
    expect(rectsOverlap(a, rectAt(10, 10, 10, 10))).toBe(true)
    // 越进边界 0.001，更是重叠。
    expect(rectsOverlap(a, rectAt(9.999, 0, 10, 10))).toBe(true)
    // 但离开边界 0.001 就不算。
    expect(rectsOverlap(a, rectAt(10.001, 0, 10, 10))).toBe(false)
  })

  test('rectsOverlapArea 要求正面积：仅边缘相接不算', () => {
    // 正好贴边 —— 不算。
    expect(rectsOverlapArea(a, rectAt(10, 0, 10, 10))).toBe(false)
    expect(rectsOverlapArea(a, rectAt(0, 10, 10, 10))).toBe(false)
    // 只在一个角上相接 —— 不算。
    expect(rectsOverlapArea(a, rectAt(10, 10, 10, 10))).toBe(false)
    // 有真实交叠 —— 算。
    expect(rectsOverlapArea(a, rectAt(4, 4, 10, 10))).toBe(true)
    expect(rectsOverlapArea(a, rectAt(0, 0, 2, 2))).toBe(true)
    // 分离 —— 不算。
    expect(rectsOverlapArea(a, rectAt(100, 0, 10, 10))).toBe(false)
  })

  test('rectContains 含边界', () => {
    expect(rectContains(a, 0, 0)).toBe(true)
    // 四个角与四条边都算在里面。
    for (const [x, y] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 5], [-5, 0]] as const) {
      expect(rectContains(a, x, y), `${x},${y}`).toBe(true)
    }
    // 外面一点就不算。
    expect(rectContains(a, 5.001, 0)).toBe(false)
    expect(rectContains(a, 0, -5.001)).toBe(false)
  })

  test('rectFullyContains：外框完全盖住内框（含贴边）', () => {
    expect(rectFullyContains(a, rectAt(0, 0, 2, 2))).toBe(true)
    expect(rectFullyContains(a, a)).toBe(true)
    // 内框略大 → 不算。
    expect(rectFullyContains(a, rectAt(0, 0, 10.001, 10))).toBe(false)
    // 仅重叠、未完全覆盖。
    expect(rectFullyContains(a, rectAt(4, 0, 10, 10))).toBe(false)
    // 反向：小的盖不住大的。
    expect(rectFullyContains(rectAt(0, 0, 2, 2), a)).toBe(false)
  })

  test('intersectionArea：正重叠有面积，仅贴边为 0', () => {
    // 完全重合：10 × 10。
    expect(intersectionArea(a, a)).toBe(100)
    // 半重叠：沿 x 移 5 → 宽 5 × 高 10。
    expect(intersectionArea(a, rectAt(5, 0, 10, 10))).toBe(50)
    // 仅贴边。
    expect(intersectionArea(a, rectAt(10, 0, 10, 10))).toBe(0)
    // 分离。
    expect(intersectionArea(a, rectAt(100, 0, 10, 10))).toBe(0)
  })
})
