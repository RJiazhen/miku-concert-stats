/**
 * Liang–Barsky 线段裁剪：墙飞进框边判定。
 */

import type { FrameBox } from '../../shared/camera'
import { clamp01 } from '../../shared/normalize'
import type { ViewEdge } from './types'

/**
 * 线段与画框的裁剪：进入 / 离开的参数 t（0 = 起点，1 = 终点）。
 *
 * Liang–Barsky；完全不经过画框时返回 `null`。
 */
export const segmentClipOf = (
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  box: FrameBox,
): { enterT: number; exitT: number } | null => {
  const dx = toX - fromX
  const dy = toY - fromY
  let enter = 0
  let exit = 1
  const bounds: [number, number][] = [
    [-dx, fromX - box.left],
    [dx, box.right - fromX],
    [-dy, fromY - box.top],
    [dy, box.bottom - fromY],
  ]
  for (const [p, q] of bounds) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null
      continue
    }
    const t = q / p
    if (p < 0) {
      if (t > enter) enter = t
    } else if (t < exit) exit = t
    if (enter > exit) return null
  }
  if (enter > 1 || exit < 0) return null
  return { enterT: Math.max(0, enter), exitT: Math.min(1, exit) }
}

/**
 * 一条线段"从框外进来"的那一点：穿过的边与沿边位置（0–1）。
 *
 * @returns 入口边与沿边位置；`null` 表示这条线段完全不经过画框
 */
export const segmentEntryOf = (
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  box: FrameBox,
): { edge: ViewEdge; offset01: number } | null => {
  const clip = segmentClipOf(fromX, fromY, toX, toY, box)
  if (clip === null) return null
  const atX = fromX + (toX - fromX) * clip.enterT
  const atY = fromY + (toY - fromY) * clip.enterT
  const toLeft = Math.abs(atX - box.left)
  const toRight = Math.abs(atX - box.right)
  const toTop = Math.abs(atY - box.top)
  const toBottom = Math.abs(atY - box.bottom)
  const nearest = Math.min(toLeft, toRight, toTop, toBottom)
  const width = box.right - box.left
  const height = box.bottom - box.top
  if (nearest === toTop) {
    return { edge: 'top', offset01: width > 0 ? clamp01((atX - box.left) / width) : 0 }
  }
  if (nearest === toBottom) {
    return { edge: 'bottom', offset01: width > 0 ? clamp01((atX - box.left) / width) : 0 }
  }
  if (nearest === toLeft) {
    return { edge: 'left', offset01: height > 0 ? clamp01((atY - box.top) / height) : 0 }
  }
  return { edge: 'right', offset01: height > 0 ? clamp01((atY - box.top) / height) : 0 }
}
