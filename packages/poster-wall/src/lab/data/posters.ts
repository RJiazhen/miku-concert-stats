/**
 * 海报数据计算模块。
 *
 * 计划（`build-plan.ts`）一次算好所有常量，这里只按进度把它们摊成"这一帧要画什么"：
 *
 * 1. **开场飞散**：残余开场墙格，自起点→终点；路程与墙飞同用 `speedEase`。
 * 2. **墙飞落位**：槽位匹配的墙海报，自 `launch` 继承横向速度并加速飞向槽位；`speedEase` 为时间→速度，积分得路程。
 * 3. **槽位**：`fillAt` 起以满不透明出现成品图。
 *
 * 背景为空。对外只暴露 `computePosterFrame(progress)`。
 */

import type { SlotPlan } from '../../../scripts/mosaic'
import type { LabScene } from '../scene'
import type { DollyCamera, Viewport } from '../shared/camera'
import { clamp01, type Options } from '../shared/normalize'
import { pathFractionFromSpeedEase } from '../shared/bezier'
import { rectAt, rectsOverlap } from '../shared/rect'
import {
  buildPlan,
  buildPlanAsync,
  type OpeningPoster,
  type PlanReport,
  type PosterPlan,
  type SlotRecord,
  type StreamPoster,
} from './build-plan'
import { driftOffset, flightPoint, normalizePathU } from './flight'
import { variedPathFraction } from './plan/opening'

/**
 * 单帧海报数据：两张表拼在一起，前段是飞散、后段是飞入，统一按绘制顺序排列。
 *
 * 数组化 + 复用：最远那一帧要画几万张，每帧造对象会把帧率吃掉。调用方必须**立即消费**。
 */
export type FramePosters = {
  /** 这一帧要画的张数（开场飞散 / 墙飞）。 */
  count: number
  /** 成品图海报索引。 */
  poster: Int32Array
  /** 中心点与世界尺寸。 */
  x: Float32Array
  y: Float32Array
  width: Float32Array
  height: Float32Array
  /** 不透明度 0–1。 */
  alpha: Float32Array
  /** 0 = starting poster wall, 1 = generated flying poster. */
  layer: Uint8Array
  /** 每个槽位这一帧是否已填（0 / 1；`progress >= fillAt` 为 1）。 */
  slotFilled: Uint8Array
  /** Total filled count, including slots outside the viewport. */
  filledCount: number
  /** Filled slot indices intersecting this frame, reused by every drawing pass. */
  visibleFilled: number[]
}

/** 计划本身（相机、时间表、读数）。 */
let plan: PosterPlan | null = null
/** Increments whenever a plan is adopted, so a sliced build can notice a newer one. */
let planEpoch = 0

/** Returns the adoption counter used to discard a stale sliced plan. */
export const planEpochNow = (): number => planEpoch
/** 复用的单帧输出。 */
let frame: FramePosters | null = null

/** 当前计划；尚未构建时为 null。 */
export const currentPlan = (): PosterPlan | null => plan

/** 开场画框里的那几张墙上海报（只读）。 */
export const openingPostersOf = (): readonly OpeningPoster[] => plan?.opening ?? []

/** 生成出来飞向槽位的海报（只读）。 */
export const streamPostersOf = (): readonly StreamPoster[] => plan?.stream ?? []

/** 当前成品图的槽位（只读）。 */
export const slotPostersOf = (): readonly SlotRecord[] => plan?.slots ?? []

/** 最近一次构建的读数。 */
export const planReport = (): PlanReport | null => plan?.report ?? null

/**
 * 挂上计划并按需扩容单帧 SoA。
 *
 * @param built 计划
 */
const adoptPlanBuffers = (built: PosterPlan): void => {
  planEpoch += 1
  plan = built
  frame = frameBufferFor(built, frame)
}

/** A server preview owns its buffer independently of exports and other tabs. */
export const frameBufferFor = (built: PosterPlan, existing?: FramePosters | null): FramePosters => {
  const size = Math.max(1, built.opening.length + built.stream.length + (built.fixed?.frames.order.length ?? 0))
  const slotN = Math.max(1, built.slots.length)
  if (existing && existing.poster.length >= size && existing.slotFilled.length >= slotN) return existing
  return {
    count: 0,
    poster: new Int32Array(size),
    x: new Float32Array(size),
    y: new Float32Array(size),
    width: new Float32Array(size),
    height: new Float32Array(size),
    alpha: new Float32Array(size),
    layer: new Uint8Array(size),
    slotFilled: new Uint8Array(slotN),
    filledCount: 0,
    visibleFilled: [],
  }
}

/** `rebuildPosters` 可选交互参数（保留签名兼容）。 */
export type RebuildPostersOptions = {
  /** 兼容旧调用；墙源装配一次建完，忽略。 */
  priorityFrame?: number
  /** 兼容旧调用；忽略。 */
  onProgress?: () => void
}

/**
 * 重建计划与单帧输出。
 *
 * 只有墙、取景、成品图或参数变化时才需要调用——拖动进度条**不会**走到这里。
 *
 * @param input 场景与选项
 * @param _rebuild 兼容旧分片参数（忽略）
 */
export const rebuildPosters = (
  input: {
    scene: LabScene
    camera: DollyCamera
    viewport: Viewport
    slotPlan: SlotPlan
    options: Options
    /** 成品图世界中心；缺省时 `buildPlan` 用 `PICTURE_CENTRE`。 */
    pictureCentre?: { x: number; y: number }
    frames?: import('../../wall/wall-frames').WallFrames
  },
  _rebuild?: RebuildPostersOptions,
): PlanReport => {
  const built = buildPlan(
    input.scene,
    input.camera,
    input.slotPlan,
    input.options,
    input.pictureCentre,
    input.frames,
  )
  adoptPlanBuffers(built)
  return built.report
}

/**
 * Builds the plan in short slices, then adopts it unless a newer plan landed first.
 *
 * @param input Scene, camera, slots, and options
 * @param epoch Plan epoch observed before the sliced build started
 * @returns The plan report, or null when a newer plan was adopted during the build
 */
export const rebuildPostersAsync = async (
  input: {
    scene: LabScene
    camera: DollyCamera
    viewport: Viewport
    slotPlan: SlotPlan
    options: Options
    pictureCentre?: { x: number; y: number }
  },
  epoch: number,
): Promise<PlanReport | null> => {
  const built = await buildPlanAsync(
    input.scene,
    input.camera,
    input.slotPlan,
    input.options,
    input.pictureCentre,
  )
  if (planEpoch !== epoch) return null
  adoptPlanBuffers(built)
  return built.report
}

/** `computePosterFrame` 预览选项（不进计划缓存）。 */
export type ComputePosterFrameOpts = {
  /**
   * 框外也进表：跳过动画取景裁剪，且墙飞不因 `drawUntil` 提前清掉。
   * 若同时给了 `cullBox`（自由视野），仍按 `cullBox` 裁，避免框外总览时算全体飞行。
   */
  showOffscreen?: boolean
  /**
   * 飞行层和已填槽共用的可见裁剪框。自由视野下应传预览画框：只算看得见的，而不是整段动画取景外全体。
   */
  cullBox?: { left: number; right: number; top: number; bottom: number }
  /**
   * 交互快路径：路程用线性局部时间，跳过 `speedEase` 积分查表。
   */
  fastPath?: boolean
  /** 跳过墙飞流（自由视野只看槽位/开场；合成播放时飞行层另 blit）。 */
  /** The GPU owns packed flights and settled slots for this frame. */
  gpuField?: boolean
  skipStream?: boolean
  /** 跳过开场墙飞散（stream 飞行层 bake 时只用墙飞流）。 */
  skipOpening?: boolean
}

/**
 * 算出某一帧的所有海报状态。
 *
 * 这是绘制层唯一需要调用的数据函数：它不关心画布、不关心裁剪，只回答"哪张海报在哪、多不透明"。
 *
 * @param progress 0 = 第一帧，1 = 最后一帧
 * @param opts 预览裁剪等（默认按动画取景裁剪）
 * @returns 复用的单帧数据对象（调用方必须立即消费）
 */
export const computePosterFrame = (
  progress: number,
  opts?: ComputePosterFrameOpts,
): FramePosters => {
  if (frame === null || plan === null) {
    throw new Error('lab: computePosterFrame 之前必须先调用 rebuildPosters')
  }
  return samplePosterFrame(plan, frame, progress, opts)
}

/** Shared production and preview sampler. The caller owns the reusable output. */
export const samplePosterFrame = (
  pinned: PosterPlan, out: FramePosters, progress: number, opts?: ComputePosterFrameOpts,
): FramePosters => {
  let at = 0
  const showOffscreen = opts?.showOffscreen === true
  /** 有 cullBox 用它；否则 showOffscreen 不裁；否则裁动画取景。 */
  const cullBox = opts?.cullBox ?? (showOffscreen ? null : pinned.camera.viewAt(progress).box)

  /**
   * 往输出里写一张。
   */
  const push = (
    poster: number,
    x: number,
    y: number,
    width: number,
    height: number,
    alpha: number,
    layer: number,
  ): void => {
    out.poster[at] = poster
    out.x[at] = x
    out.y[at] = y
    out.width[at] = width
    out.height[at] = height
    out.alpha[at] = alpha
    out.layer[at] = layer
    at += 1
  }

  /**
   * 飞行层入表：按 `cullBox` 裁（自由视野 / 动画取景）；无裁框时一律入表。
   */
  const pushFlight = (
    poster: number,
    x: number,
    y: number,
    width: number,
    height: number,
    alpha: number,
    layer: number,
  ): void => {
    if (cullBox !== null && !rectsOverlap(rectAt(x, y, width, height), cullBox)) return
    push(poster, x, y, width, height, alpha, layer)
  }

  /**
   * 弦 AABB 是否可能碰到裁剪框（含海报半尺寸垫）；用于求精确点之前丢掉远处飞行。
   */
  const chordMayHit = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    height: number,
  ): boolean => {
    if (cullBox === null) return true
    const padX = width * 0.5
    const padY = height * 0.5
    const left = Math.min(x0, x1) - padX
    const right = Math.max(x0, x1) + padX
    const top = Math.min(y0, y1) - padY
    const bottom = Math.max(y0, y1) + padY
    return !(
      right < cullBox.left
      || left > cullBox.right
      || bottom < cullBox.top
      || top > cullBox.bottom
    )
  }

  const flightEase = pinned.speedEase
  const useSpeedEase = opts?.fastPath !== true && pinned.pathEaseAffectsSpeed !== false

  // ---- 1. 开场飞散：与墙飞同 speedEase 路程（launch=0 → arrive）----
  if (!opts?.skipOpening) {
    for (const record of pinned.opening) {
      if (progress >= record.arrive) continue
      if (!(record.arrive > 0)) continue
      if (record.openingRow === undefined && !chordMayHit(
        record.x,
        record.y,
        record.targetX,
        record.targetY,
        record.width,
        record.height,
      )) continue
      const local = clamp01(progress / record.arrive)
      const base = useSpeedEase ? pathFractionFromSpeedEase(flightEase, local) : local
      const varied = variedPathFraction(base, record.bend)
      const u = (record.bend ?? 0) === 0 ? varied : Math.max(varied, base * 0.22)
      const vx = record.openingRow === undefined ? 0 : pinned.rowVelocities[record.openingRow] ?? 0
      pushFlight(
        record.poster,
        record.x + (record.targetX - record.x) * u + driftOffset(vx, record.arrive * pinned.durationSeconds, local, u),
        record.y + (record.targetY - record.y) * u,
        record.width, record.height, 1, 0,
      )
    }
  }

  // ---- 2. 墙飞落位：speedEase 为时间→速度，积分得路程 ----
  if (!opts?.skipStream) {
    for (const record of pinned.stream) {
      if (record == null) continue
      if (record.timeFrom >= 1) continue
      if (progress < record.launch || progress >= record.arrive) continue
      if (!showOffscreen && progress >= record.drawUntil) continue
      if (!(record.arrive > record.launch)) continue
      if (!record.initialVx && !chordMayHit(
        record.spawnX,
        record.spawnY,
        record.targetX,
        record.targetY,
        record.width,
        record.height,
      )) continue
      const span = Math.max(1e-12, record.arrive - record.launch)
      const local = clamp01((progress - record.launch) / span)
      const from = clamp01(record.timeFrom)
      const travel = useSpeedEase ? pathFractionFromSpeedEase(flightEase, local) : local
      const warped = variedPathFraction(travel, record.bend ?? 0)
      const varied = (record.bend ?? 0) === 0
        ? warped
        : Math.max(warped, travel * 0.22)
      const u = normalizePathU(from + varied * (1 - from))
      const point = flightPoint(record, u)
      const x = point.x + driftOffset(record.initialVx ?? 0, span * pinned.durationSeconds, local, u)
      pushFlight(record.poster, x, point.y, record.width, record.height, 1, record.fromOpening ? 0 : 1)
    }
  }

  // Fixed flights are already sampled. Cull in packed coordinates before
  // converting to this viewport's world space. Edge overlaps stay visible.
  if (pinned.fixed && !opts?.skipStream && !opts?.gpuField) {
    const { frames, pictureCentre, rowHeight, startOffsets } = pinned.fixed
    const frameIndex = Math.floor(progress * frames.count + 1e-8)
    const xy = frames.positions[frameIndex]
    if (xy) {
      const unit = rowHeight / frames.scale
      const left = cullBox ? (cullBox.left - pictureCentre.x) / unit : -Infinity
      const right = cullBox ? (cullBox.right - pictureCentre.x) / unit : Infinity
      const top = cullBox ? (cullBox.top - pictureCentre.y) / unit - frames.scale / 2 : -Infinity
      const bottom = cullBox ? (cullBox.bottom - pictureCentre.y) / unit + frames.scale / 2 : Infinity
      const adjustment = pinned.fixed.driftAdjustment ?? 0
      // A custom braking interval only changes travel, so the lab can reuse
      // the same packed starts, targets and landing order as the default bake.
      const starts = pinned.fixed.resampleFlight ? frames.positions[0] : undefined
      let lastEnd = -1, drift = 0, u = 0, weight = 0
      for (let i = 0; i < xy.length; i += 2) {
        const offset = i / 2 * 3
        const id = frames.order[i / 2]!
        const slot = pinned.slots[id]!
        const end = frames.arrival[id]!
        if (lastEnd !== end) {
          lastEnd = end
          const t = frameIndex / end
          u = pathFractionFromSpeedEase(flightEase, t)
          weight = (1 - u) / unit
          drift = driftOffset(starts ? 1 + adjustment : adjustment, end / frames.fps, t, u) / unit
        }
        const baseY = starts
          ? starts[i + 1]! * (1 - u) + (slot.y - pictureCentre.y) * u / unit
          : xy[i + 1]!
        const y = baseY + startOffsets[offset + 1]! * weight
        if (y < top || y > bottom) continue
        const baseX = starts
          ? starts[i]! * (1 - u) + (slot.x - pictureCentre.x) * u / unit
          : xy[i]!
        let x = baseX + startOffsets[offset]! * weight
        if (drift && frames.rowSpeeds) x += frames.rowSpeeds[i / 2]! * drift
        const half = slot.width / (2 * unit)
        if (x + half < left || x - half > right) continue
        push(slot.poster, x * unit + pictureCentre.x, y * unit + pictureCentre.y, slot.width, rowHeight, 1, 1)
      }
    }
  }
  out.count = at

  // ---- 3. 槽位：fillAt 起已填 ----
  out.filledCount = 0
  out.visibleFilled.length = 0
  if (opts?.gpuField) return out
  for (let slot = 0; slot < pinned.slots.length; slot += 1) {
    const record = pinned.slots[slot]!
    out.slotFilled[slot] = progress < record.fillAt ? 0 : 1
    if (!out.slotFilled[slot]) continue
    out.filledCount += 1
    if (cullBox !== null && !rectsOverlap(rectAt(record.x, record.y, record.width, record.height), cullBox)) continue
    out.visibleFilled.push(slot)
  }
  return out
}
