/**
 * 一趟飞行的几何：出生点 → 槽位的惯性与加速路径，以及路径比例求值。
 *
 * 落位者：在 `[pathStart, arrive]` 内用面板 `speedEase`（时间→速度，积分得路程）；
 * 开场飞散等无曲线时仍按基屏速 × 倍率积分。
 */

import type { DollyCamera } from '../shared/camera'
import { pathFractionFromSpeedEase, type BezierEase } from '../shared/bezier'
import { clamp01 } from '../shared/normalize'
import {
  createSpeedClock,
  worldLengthCoveredBetween,
  worldLengthCoveredWithRampOnClock,
  type SpeedClock,
} from './plan/screen-speed'
import type { StreamPoster } from './plan/types'

/**
 * Integrate horizontal velocity v0 * (1 - t/T). The accelerating component
 * targets (dx - v0*T/2, dy), so both components together reach the exact slot.
 * Returns the horizontal correction to the ordinary path at fraction u.
 */
export const driftOffset = (v0: number, duration: number, local: number, u: number): number => {
  return v0 * duration * (local - (local * local + u) / 2)
}

/**
 * 写入计划前的路径比例：贴 0 / 1 端点收成精确值。
 *
 * 绘制端可用 `timeFrom === 1` 判直填，不必再写 `1 - 1e-12` 一类容差。
 */
export const normalizePathU = (u: number): number => {
  if (!(u > 0)) return 0
  if (u >= 1 - 1e-9) return 1
  return u > 1 ? 1 : u
}

/**
 * 是否已在路径终点（直填 / 无飞行段）。计划端写入后必为精确 `0` 或 `1` 或开区间。
 */
export const isInstantPathU = (u: number): boolean => u >= 1

/**
 * 时间比例 → 轨迹比例（线性；无尾段拼接）。
 *
 * @param _record 兼容旧字段（忽略 tail / bias）
 * @param time 时间比例 0–1
 */
export const travelAt = (
  _record: Pick<StreamPoster, 'tailT' | 'tailU' | 'speedBias'>,
  time: number,
): number => clamp01(time)

/**
 * 视觉飞行局部时间 → 路径比例（线性接到 `timeFrom` 表示的已走路程比例）。
 *
 * @param record 含 `timeFrom`
 * @param local 出生→落位的局部 0–1
 */
export const flightTravelAt = (
  record: Pick<StreamPoster, 'timeFrom'>,
  local: number,
): number => {
  const from = clamp01(record.timeFrom)
  return from + clamp01(local) * (1 - from)
}

/**
 * 求某进度时落位者在路径上的比例 0–1。
 *
 * 传入 `pathEase` 时：曲线为时间→速度，`u` 为速度积分归一（接 `timeFrom`）；
 * 否则按基屏幕速度 × 线性倍率积分（开场飞散等）。
 *
 * @param record 出生/目标/时间窗/速度倍率
 * @param progress 当前动画进度
 * @param pathStart 路径计时起点（进框时钟零点）
 * @param camera 运镜
 * @param screenSpeed 统一 NDC/秒（基速）
 * @param durationSeconds 整段秒数
 * @param frameCount 帧跨度
 * @param speedZoomExp 速度–zoom 指数
 * @param settleGate settle 后速度上限
 * @param clock 可选预计算路程钟
 * @param pathEase 墙飞速度贝塞尔（有则优先于屏速积分）
 */
export const landerPathUAt = (
  record: Pick<StreamPoster, 'spawnX' | 'spawnY' | 'targetX' | 'targetY' | 'arrive'> & {
    speedBias?: number
    speedRampEnd?: number
    timeFrom?: number
  },
  progress: number,
  pathStart: number,
  camera: DollyCamera,
  screenSpeed: number,
  durationSeconds: number,
  frameCount: number,
  speedZoomExp = 1,
  settleGate?: {
    settleProgress: number
    landerOpenProgress: number
    postSettleMaxWorld: number
  },
  clock?: SpeedClock,
  pathEase?: BezierEase,
): number => {
  const total = Math.hypot(record.targetX - record.spawnX, record.targetY - record.spawnY)
  if (!(total > 0)) return 1
  if (progress <= pathStart) return 0
  if (progress >= record.arrive) return 1

  if (pathEase !== undefined) {
    const span = Math.max(1e-12, record.arrive - pathStart)
    const local = clamp01((Math.min(progress, record.arrive) - pathStart) / span)
    const eased = pathFractionFromSpeedEase(pathEase, local)
    const from = clamp01(record.timeFrom ?? 0)
    return normalizePathU(from + eased * (1 - from))
  }

  const bias0 = record.speedBias ?? 1
  const bias1 = record.speedRampEnd ?? bias0
  const end = Math.min(progress, record.arrive)
  if (clock !== undefined) {
    const covered = worldLengthCoveredWithRampOnClock(
      clock,
      pathStart,
      record.arrive,
      end,
      bias0,
      bias1,
    )
    return clamp01(covered / total)
  }
  // 无时钟：分段乘倍率（与有钟路径同形，仅慢）。
  const span = Math.max(1e-12, record.arrive - pathStart)
  const dtProg = 1 / Math.max(1, frameCount)
  let covered = 0
  for (let p = pathStart; p < end - 1e-15; p += dtProg) {
    const next = Math.min(end, p + dtProg)
    const mid = (p + next) / 2
    const u = clamp01((mid - pathStart) / span)
    const scale = bias0 + (bias1 - bias0) * u
    covered +=
      worldLengthCoveredBetween(
        p,
        next,
        camera,
        screenSpeed,
        durationSeconds,
        frameCount,
        speedZoomExp,
        settleGate,
      ) * scale
  }
  return clamp01(covered / total)
}

/**
 * 为绘制/采样建一路程钟（与计划端同尺）。
 */
export const speedClockForPlan = (
  camera: DollyCamera,
  screenSpeed: number,
  durationSeconds: number,
  frameCount: number,
  speedZoomExp: number,
  settleGate?: {
    settleProgress: number
    landerOpenProgress: number
    postSettleMaxWorld: number
  },
): SpeedClock =>
  createSpeedClock(camera, screenSpeed, durationSeconds, frameCount, speedZoomExp, settleGate)

/**
 * 海报在轨迹 `u`（0 = 出生点，1 = 槽位）处的位置。
 *
 * `swirl === 0` 时为直线；非零时保留浅弯（兼容旧记录）。
 */
export const flightPoint = (
  record: Pick<StreamPoster, 'spawnX' | 'spawnY' | 'targetX' | 'targetY' | 'swirl'>,
  u: number,
): { x: number; y: number } => {
  const t = clamp01(u)
  const dx = record.targetX - record.spawnX
  const dy = record.targetY - record.spawnY
  if (!(Math.hypot(dx, dy) > 0)) return { x: record.targetX, y: record.targetY }
  if (!(Math.abs(record.swirl) > 1e-12)) {
    return {
      x: record.spawnX + dx * t,
      y: record.spawnY + dy * t,
    }
  }
  const distance = Math.hypot(dx, dy)
  const normal = { x: -dy / distance, y: dx / distance }
  const bend = record.swirl * distance
  const c1x = record.spawnX + dx * 0.3 + normal.x * bend
  const c1y = record.spawnY + dy * 0.3 + normal.y * bend
  const c2x = record.targetX - dx * 0.25 + normal.x * bend * 0.5
  const c2y = record.targetY - dy * 0.25 + normal.y * bend * 0.5
  const omt = 1 - t
  const omt2 = omt * omt
  const omt3 = omt2 * omt
  const t2 = t * t
  const t3 = t2 * t
  return {
    x: omt3 * record.spawnX + 3 * omt2 * t * c1x + 3 * omt * t2 * c2x + t3 * record.targetX,
    y: omt3 * record.spawnY + 3 * omt2 * t * c1y + 3 * omt * t2 * c2y + t3 * record.targetY,
  }
}
