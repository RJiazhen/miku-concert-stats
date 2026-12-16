/**
 * 视野内海报面积占比与层叠：开场飞散 + 在飞落位者 + 已填槽位。
 *
 * 密度占比用视野网格上的**并集**（重叠只计一次，∈ [0, 1]）。
 * alpha &lt; 0.5 的飞行层不计入。
 *
 * 构建期可直接喂 `CoverageSources`（不必挂全局 plan）；读数/测试也可从 `PosterPlan` 走。
 */

import type { BezierEase } from '../shared/bezier'
import type { DollyCamera } from '../shared/camera'
import { MOSAIC_MOTION } from '../../wall/config'
import { clamp01 } from '../shared/normalize'
import { rectAt, rectContains, type Rect } from '../shared/rect'

/** 带拥挤权重的矩形（权重由尺寸 / zoom 推导）。 */
export type WeightedRect = {
  rect: Rect
  /** 相对基准：小海报 / 远景更大，可 &gt; 1。 */
  weight: number
}
import {
  type OpeningPoster,
  type PosterPlan,
  type SlotRecord,
  type StreamPoster,
} from './plan/types'
import { driftOffset, flightPoint, landerPathUAt, speedClockForPlan } from './flight'
import type { SpeedClock } from './plan/screen-speed'

/** alpha 低于此值的飞行层不计入占比。 */
const ALPHA_FLOOR = 0.5

/**
 * 并集密度采样网格边长。
 *
 * 24² 格在装饰窗逐帧调用下够用；更密对占比影响通常 &lt; 2%。
 */
export const COVERAGE_UNION_GRID = 24

/** 构建期或读数用的海报来源（不必经过全局 `plan`）。 */
export type CoverageSources = {
  camera: DollyCamera
  opening: readonly OpeningPoster[]
  /** 可含空洞（模拟尚未派发的名次）。 */
  stream: readonly (StreamPoster | null | undefined)[]
  slots: readonly SlotRecord[]
  /** @deprecated Unused; coverage uses the fixed scatter speed. */
  screenSpeed?: number
  /** 墙飞时间→速度曲线；受 `pathEaseAffectsSpeed` 约束。 */
  speedEase?: BezierEase
  /** 为 false 时忽略 `speedEase`（路程随时间线性）。 */
  pathEaseAffectsSpeed?: boolean
  speedZoomExp?: number
  durationSeconds?: number
  frameCount?: number
  settleProgress?: number
  landerOpenProgress?: number
  postSettleMaxWorld?: number
  /** 预建路程钟；密集调用时传入，避免每帧 O(frameCount) 重建。 */
  speedClock?: SpeedClock
  /**
   * 尺寸拥挤权重基准：典型海报世界面积。
   *
   * 与 `sizePower` 一起把小海报（及远景下更小的屏占比）抬高观感密度。
   */
  refPosterArea?: number
  /**
   * 尺寸拥挤指数：`w = (A_ref / A_screen)^p`；再乘远景放大 `(V / V0)^(p/2)`。
   * `0` = 不加权（纯并集）。
   */
  sizePower?: number
  /** 开场视野面积；缺省用当前 `viewArea`（无远景放大）。 */
  viewArea0?: number
}

/** 某一进度下的分项占比（加权并集；小海报可把读数抬到 &gt; 1）。 */
export type CoverageParts = {
  /** 开场 ∪ 在飞落位 ∪ 已填槽位。 */
  placeholder: number
  /** 上述全部层的并集。 */
  total: number
  viewArea: number
}

/**
 * 单张海报的观感拥挤权重：越小 / 占屏越碎越高。
 *
 * @param screenArea 与视野相交的世界面积
 * @param refArea 基准海报世界面积
 * @param power 指数；≤0 则恒 1
 * @param viewBoost 远景放大（zoom 越小 view 越大 → boost&gt;1）
 */
export const posterCrowdWeight = (
  screenArea: number,
  refArea: number,
  power: number,
  viewBoost = 1,
): number => {
  if (!(power > 0) || !(refArea > 0) || !(screenArea > 0)) return Math.max(0, viewBoost)
  return Math.pow(refArea / screenArea, power) * Math.max(0, viewBoost)
}

/**
 * 轴对齐矩形在视野内的**加权并集**占比（粗网格；同格取最大权重，重叠不累加）。
 *
 * @param rects 矩形或带权矩形
 * @param box 当前视野
 * @param grid 每边格子数
 */
export const unionCoverageFrac = (
  rects: readonly Rect[] | readonly WeightedRect[],
  box: Rect,
  grid = COVERAGE_UNION_GRID,
): number => {
  if (rects.length === 0) return 0
  const cells = Math.max(2, Math.round(grid))
  const width = box.right - box.left
  const height = box.bottom - box.top
  if (!(width > 0) || !(height > 0)) return 0
  const best = new Float32Array(cells * cells)
  const cellW = width / cells
  const cellH = height / cells
  for (const entry of rects) {
    const weighted = 'weight' in entry
    const rect: Rect = weighted ? (entry as WeightedRect).rect : (entry as Rect)
    const weight = weighted ? Math.max(0, (entry as WeightedRect).weight) : 1
    if (!(weight > 0)) continue
    const left = Math.max(box.left, rect.left)
    const right = Math.min(box.right, rect.right)
    const top = Math.max(box.top, rect.top)
    const bottom = Math.min(box.bottom, rect.bottom)
    if (!(right > left) || !(bottom > top)) continue
    const ix0 = Math.max(0, Math.floor((left - box.left) / cellW))
    const ix1 = Math.min(cells - 1, Math.floor((right - box.left - 1e-12) / cellW))
    const iy0 = Math.max(0, Math.floor((top - box.top) / cellH))
    const iy1 = Math.min(cells - 1, Math.floor((bottom - box.top - 1e-12) / cellH))
    for (let iy = iy0; iy <= iy1; iy += 1) {
      const row = iy * cells
      for (let ix = ix0; ix <= ix1; ix += 1) {
        const at = row + ix
        if (weight > best[at]!) best[at] = weight
      }
    }
  }
  let sum = 0
  for (let i = 0; i < best.length; i += 1) sum += best[i]!
  return sum / (cells * cells)
}

/**
 * 开场海报在某一进度的世界中心。
 *
 * 密度采样用线性路径比例（`arrive` 已按屏幕速度排好）；绘制层仍走积分。
 */
const openingPointAt = (
  record: OpeningPoster,
  progress: number,
): { x: number; y: number } | null => {
  if (progress >= record.arrive) return null
  const local = record.arrive > 0 ? clamp01(progress / record.arrive) : 1
  return {
    x: record.x + (record.targetX - record.x) * local,
    y: record.y + (record.targetY - record.y) * local,
  }
}

/**
 * 落位流在某一进度的世界位姿；已结束淡出则 `null`。
 */
const streamPoseAt = (
  record: StreamPoster,
  progress: number,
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
): { x: number; y: number; width: number; height: number; alpha: number } | null => {
  if (progress < record.launch) return null
  if (progress < record.arrive) {
    // 与绘制层一致：出视野后的飞行段不计入密度。
    if (progress >= record.drawUntil) return null
    const u = landerPathUAt(
      record,
      progress,
      record.decidedAt,
      camera,
      screenSpeed,
      durationSeconds,
      frameCount,
      speedZoomExp,
      settleGate,
      clock,
      pathEase,
    )
    const point = flightPoint(record, u)
    const span = record.arrive - record.launch
    point.x += driftOffset(record.initialVx ?? 0, span * durationSeconds, (progress - record.launch) / span, u)
    return { x: point.x, y: point.y, width: record.width, height: record.height, alpha: 1 }
  }
  return null
}

/** 密度采样用的速度参数（缺省时用保守默认，避免构建早期缺字段）。 */
const speedArgsOf = (sources: CoverageSources): {
  screenSpeed: number
  speedZoomExp: number
  durationSeconds: number
  frameCount: number
  pathEase?: BezierEase
  settleGate?: {
    settleProgress: number
    landerOpenProgress: number
    postSettleMaxWorld: number
  }
  clock: SpeedClock
} => {
  const screenSpeed = 3.3
  const speedZoomExp = 1
  // fillSeconds LIMITS.min = 1；缺省走计划默认。
  const durationSeconds = sources.durationSeconds ?? MOSAIC_MOTION.fillSeconds
  const frameCount = Math.max(1, sources.frameCount ?? 1049)
  const settleGate =
    sources.settleProgress !== undefined && (sources.postSettleMaxWorld ?? 0) > 0
      ? {
          settleProgress: sources.settleProgress,
          landerOpenProgress: sources.landerOpenProgress ?? 0,
          postSettleMaxWorld: sources.postSettleMaxWorld ?? 0,
        }
      : undefined
  return {
    screenSpeed,
    speedZoomExp,
    durationSeconds,
    frameCount,
    pathEase: sources.pathEaseAffectsSpeed === false ? undefined : sources.speedEase,
    settleGate,
    clock:
      sources.speedClock
      ?? speedClockForPlan(
          sources.camera,
          screenSpeed,
          durationSeconds,
          frameCount,
          speedZoomExp,
          settleGate,
        ),
  }
}

/**
 * 把世界矩形收成带拥挤权重的条目（屏上相交面积越小、远景越大 → 权重越高）。
 *
 * @param rect 海报矩形
 * @param box 视野
 * @param refArea 基准面积
 * @param power 尺寸指数
 * @param viewBoost 远景放大
 */
const weightedOf = (
  rect: Rect,
  box: Rect,
  refArea: number,
  power: number,
  viewBoost: number,
): WeightedRect | null => {
  const left = Math.max(box.left, rect.left)
  const right = Math.min(box.right, rect.right)
  const top = Math.max(box.top, rect.top)
  const bottom = Math.min(box.bottom, rect.bottom)
  const screenArea = Math.max(0, right - left) * Math.max(0, bottom - top)
  if (!(screenArea > 0)) return null
  return {
    rect,
    weight: posterCrowdWeight(screenArea, refArea, power, viewBoost),
  }
}

/**
 * 从显式来源算出分项占比（构建循环里用，不依赖全局 plan）。
 *
 * 占比为视野网格**加权并集**（同格取最大权重）；小海报 / 远景抬高观感密度。
 *
 * @param sources 开场 / 落位流 / 槽位
 * @param progress 动画进度
 */
export const coveragePartsFrom = (sources: CoverageSources, progress: number): CoverageParts => {
  const box = sources.camera.viewAt(progress).box
  const viewArea = (box.right - box.left) * (box.bottom - box.top)
  if (!(viewArea > 0)) {
    return { placeholder: 0, total: 0, viewArea: 0 }
  }
  const placeholderRects: WeightedRect[] = []
  const speed = speedArgsOf(sources)
  const power = Math.max(0, sources.sizePower ?? 0)
  const refArea = Math.max(0, sources.refPosterArea ?? 0)
  const viewArea0 = Math.max(1e-6, sources.viewArea0 ?? viewArea)
  const viewBoost = power > 0 ? Math.pow(viewArea / viewArea0, power * 0.5) : 1

  /**
   * 收集一层海报。
   *
   * @param rect 世界矩形
   * @param into 目标数组
   */
  const push = (rect: Rect, into: WeightedRect[]): void => {
    const entry = weightedOf(rect, box, refArea, power, viewBoost)
    if (entry !== null) into.push(entry)
  }

  for (const record of sources.opening) {
    const point = openingPointAt(record, progress)
    if (point === null) continue
    push(rectAt(point.x, point.y, record.width, record.height), placeholderRects)
  }

  for (const record of sources.stream) {
    if (record == null) continue
    const pose = streamPoseAt(
      record,
      progress,
      sources.camera,
      speed.screenSpeed,
      speed.durationSeconds,
      speed.frameCount,
      speed.speedZoomExp,
      speed.settleGate,
      speed.clock,
      speed.pathEase,
    )
    if (pose === null || pose.alpha < ALPHA_FLOOR) continue
    push(rectAt(pose.x, pose.y, pose.width, pose.height), placeholderRects)
  }

  for (const slot of sources.slots) {
    if (progress + 1e-12 < slot.fillAt) continue
    push(rectAt(slot.x, slot.y, slot.width, slot.height), placeholderRects)
  }

  const placeholder = unionCoverageFrac(placeholderRects, box)
  return { placeholder, total: placeholder, viewArea }
}

/**
 * 仅开场墙在视野内的覆盖占比。
 *
 * @param sources 覆盖来源（只用 `opening` + 相机）
 * @param progress 采样进度
 */
export const openingCoverageFrac = (sources: CoverageSources, progress: number): number =>
  coveragePartsFrom(
    { ...sources, stream: [], slots: [] },
    progress,
  ).placeholder

/**
 * 落位飞行 + 已填槽覆盖占比（不含开场墙）。
 *
 * @param sources 覆盖来源
 * @param progress 采样进度
 */
export const landerCoverageFrac = (sources: CoverageSources, progress: number): number =>
  coveragePartsFrom(
    { ...sources, opening: [] },
    progress,
  ).placeholder

/**
 * 粗网格上的最大重叠层数。
 *
 * @param grid 每边采样点数（默认 10）
 * @param layers 计入哪些层
 */
export const viewStackPeakFrom = (
  sources: CoverageSources,
  progress: number,
  grid = 10,
  layers: { opening?: boolean; stream?: boolean; slots?: boolean } = {
    opening: true,
    stream: true,
    slots: true,
  },
): number => {
  const box = sources.camera.viewAt(progress).box
  const rects: Rect[] = []
  const speed = speedArgsOf(sources)

  if (layers.opening !== false) {
    for (const record of sources.opening) {
      const point = openingPointAt(record, progress)
      if (point === null) continue
      rects.push(rectAt(point.x, point.y, record.width, record.height))
    }
  }
  if (layers.stream !== false) {
    for (const record of sources.stream) {
      if (record == null) continue
      const pose = streamPoseAt(
        record,
        progress,
        sources.camera,
        speed.screenSpeed,
        speed.durationSeconds,
        speed.frameCount,
        speed.speedZoomExp,
        speed.settleGate,
        speed.clock,
        speed.pathEase,
      )
      if (pose === null || pose.alpha < ALPHA_FLOOR) continue
      rects.push(rectAt(pose.x, pose.y, pose.width, pose.height))
    }
  }
  if (layers.slots !== false) {
    for (const slot of sources.slots) {
      if (progress + 1e-12 < slot.fillAt) continue
      rects.push(rectAt(slot.x, slot.y, slot.width, slot.height))
    }
  }

  const cells = Math.max(2, Math.round(grid))
  let peak = 0
  for (let iy = 0; iy < cells; iy += 1) {
    const ty = (iy + 0.5) / cells
    const y = box.top + (box.bottom - box.top) * ty
    for (let ix = 0; ix < cells; ix += 1) {
      const tx = (ix + 0.5) / cells
      const x = box.left + (box.right - box.left) * tx
      let depth = 0
      for (const rect of rects) {
        if (rectContains(rect, x, y)) depth += 1
      }
      if (depth > peak) peak = depth
    }
  }
  return peak
}

/**
 * 从 `PosterPlan` 抽出覆盖采样来源。
 *
 * @param plan 已构建的生成流计划
 */
const sourcesFromPlan = (plan: PosterPlan): CoverageSources => ({
  camera: plan.camera,
  opening: plan.opening,
  stream: plan.stream,
  slots: plan.slots,
  speedEase: plan.speedEase,
  pathEaseAffectsSpeed: plan.pathEaseAffectsSpeed,
  durationSeconds: plan.durationSeconds,
  frameCount: plan.frameCount,
  settleProgress: plan.settleProgress,
  landerOpenProgress: plan.landerOpenProgress,
  postSettleMaxWorld: plan.postSettleMaxWorld,
})

/**
 * 某一进度下，视野内海报（含已装配槽位）的面积占比。
 *
 * @param plan 已构建的生成流计划
 * @param progress 0 = 第一帧，1 = 最后一帧
 * @returns 裁剪相交面积之和 / 画框面积（可 &gt; 1）
 */
export const viewCoverageAt = (plan: PosterPlan, progress: number): number =>
  coveragePartsFrom(sourcesFromPlan(plan), progress).total

/**
 * 扫覆盖窗内（默认自第 0 帧至 `untilFrame`）的最低视野占比。
 *
 * @param plan 生成流计划
 * @param floorDensity 回传用地板读数（现行恒传 0）
 * @param untilFrame 扫窗末帧（含）
 * @param step 采样步长（读数用 2–3；断言用 1）
 * @param fromFrame 扫窗起始帧；缺省 0
 */
export const coverageWindowOf = (
  plan: PosterPlan,
  floorDensity: number,
  untilFrame: number,
  step = 1,
  fromFrame?: number,
): { floor: number; min: number; minFrame: number; atFloor: number } => {
  const totalFrames = Math.max(2, Math.ceil(plan.durationSeconds * 60))
  const frameCount = totalFrames - 1
  const until = Math.max(0, Math.min(frameCount, Math.round(untilFrame)))
  const from = Math.max(
    0,
    Math.min(until, Math.round(fromFrame ?? 0)),
  )
  const stride = Math.max(1, Math.round(step))
  const floor = Math.max(0, floorDensity)
  let min = Number.POSITIVE_INFINITY
  let minFrame = from
  for (let frame = from; frame <= until; frame += stride) {
    const coverage = viewCoverageAt(plan, frame / frameCount)
    if (coverage < min) {
      min = coverage
      minFrame = frame
    }
  }
  if ((until - from) % stride !== 0) {
    const coverage = viewCoverageAt(plan, until / frameCount)
    if (coverage < min) {
      min = coverage
      minFrame = until
    }
  }
  if (!Number.isFinite(min)) {
    min = 0
    minFrame = from
  }
  return { floor, min, minFrame, atFloor: floor }
}
