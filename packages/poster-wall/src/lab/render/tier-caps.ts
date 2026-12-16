/**
 * 按正向播放曲线推导每档 filled 底图的槽位 cap（仅动画相机，不含自由视野）。
 */

import { lodLevelOf, type LodConfig, type LodLevel } from '../../wall/lod'
import type { CameraLike } from '../shared/camera'

/** 带 `fillAt` 的槽（只需进度字段）。 */
export type CapSlot = { fillAt: number }

/** `tierCapsFromPlan` 的输入。 */
export type TierCapsInput = {
  /** 计划槽位。 */
  slots: readonly CapSlot[]
  /** 动画相机（`viewAt` → zoom）。 */
  camera: CameraLike
  /** 世界行高。 */
  rowHeight: number
  /** LOD 配置。 */
  lod: LodConfig
  /** 沿 progress 均匀采样点数。 */
  samples?: number
  /** 相对采样最大值的余量（如 0.1 = +10%）。 */
  margin?: number
}

/**
 * 统计 progress 时刻已填槽数（`fillAt <= progress`）。
 *
 * @param slots 槽
 * @param progress 0–1
 */
export const filledCountAtProgress = (slots: readonly CapSlot[], progress: number): number => {
  let count = 0
  for (let index = 0; index < slots.length; index += 1) {
    if (slots[index]!.fillAt <= progress) count += 1
  }
  return count
}

/**
 * 正向时间轴上，各 LOD 档出现过的最大已填数（加余量）→ 五档 cap。
 *
 * @param input 计划与相机
 */
export const tierCapsFromPlan = (
  input: TierCapsInput,
): [number, number, number, number, number] => {
  const {
    slots,
    camera,
    rowHeight,
    lod,
    samples = 64,
    margin = 0.1,
  } = input
  const maxima: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  const steps = Math.max(2, Math.floor(samples))
  for (let step = 0; step < steps; step += 1) {
    const progress = steps === 1 ? 0 : step / (steps - 1)
    const zoom = camera.viewAt(progress).zoom
    const posterPx = rowHeight * zoom
    const level = lodLevelOf(posterPx, lod)
    const filled = filledCountAtProgress(slots, progress)
    if (filled > maxima[level]!) maxima[level] = filled
  }
  const scale = 1 + Math.max(0, margin)
  return [
    Math.max(0, Math.ceil(maxima[0]! * scale)),
    Math.max(0, Math.ceil(maxima[1]! * scale)),
    Math.max(0, Math.ceil(maxima[2]! * scale)),
    Math.max(0, Math.ceil(maxima[3]! * scale)),
    Math.max(0, Math.ceil(maxima[4]! * scale)),
  ]
}

/**
 * 取某一档的 cap（越界当 0）。
 *
 * @param caps 五档
 * @param level 档
 */
export const tierCapAt = (
  caps: readonly [number, number, number, number, number],
  level: LodLevel,
): number => caps[level] ?? 0
