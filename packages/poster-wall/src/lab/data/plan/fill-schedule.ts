/**
 * 填充顺序与落位时间表：`assembleProgress` + 整窗 `fillEase`。
 *
 * `assembleProgress` 定首次落位；`fillEase` 反解整窗落位时刻；
 * `paceArriveOfRank` 只能顺延，早段爬坡顶防开门泄洪。
 */

import type { Options } from '../../shared/normalize'
import { clamp01, valueNoise } from '../../shared/normalize'
import { easeAt, timeOfFraction, type BezierEase } from '../../shared/bezier'
import type { WorldPoint } from '../../shared/world'
import type { SlotRecord } from './types'

/** `buildFillSchedule` 的入参。 */
export type FillScheduleInput = {
  slots: SlotRecord[]
  options: Options
  durationSeconds: number
  settleProgress: number
  frameCount: number
  /** 成品图世界高度（与槽位缩放同源，决定 frontier 噪声波长）。 */
  pictureHeight: number
  /** 成品图中心（噪声相对此点采样，平移世界原点时形状不变）。 */
  pictureCentre: WorldPoint
}

/** 填充顺序 + 名次落位进度。 */
export type FillSchedule = {
  fillOrder: number[]
  arriveOfRank: Float64Array
  progressOfRank: (rank: number) => number
  firstProgress: number
  lastProgress: number
  /** 装饰加速窗等用的「开门」进度（首落 − 提前量）。 */
  landerOpenProgress: number
  approachLead: number
  fillWindow: number
  fillEase: BezierEase
  /** 某进度时曲线定义的已装配比例。 */
  assembledFractionAt: (progress: number) => number
}

/**
 * 为一整段填充窗生成每帧配额：早段从 1 smoothstep 爬到 `peak`，总和 ≥ total。
 *
 * @param fillFrames 填充窗帧数
 * @param total 名次数
 * @param rampFrames 爬坡帧数
 */
const frameCapsForPace = (
  fillFrames: number,
  total: number,
  rampFrames: number,
): Int32Array => {
  const caps = new Int32Array(Math.max(1, fillFrames))
  const frames = caps.length
  const ramp = Math.max(1, Math.min(rampFrames, frames))
  /** 给定峰值时各帧配额之和。 */
  const sumWithPeak = (peak: number): number => {
    let sum = 0
    for (let index = 0; index < frames; index += 1) {
      const t = index >= ramp - 1 ? 1 : clamp01(index / Math.max(1, ramp - 1))
      const smooth = t * t * (3 - 2 * t)
      sum += Math.max(1, Math.round(1 + (peak - 1) * smooth))
    }
    return sum
  }
  let low = 1
  let high = Math.max(1, total)
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2)
    if (sumWithPeak(mid) >= total) high = mid
    else low = mid + 1
  }
  const peak = low
  let sum = 0
  for (let index = 0; index < frames; index += 1) {
    const t = index >= ramp - 1 ? 1 : clamp01(index / Math.max(1, ramp - 1))
    const smooth = t * t * (3 - 2 * t)
    caps[index] = Math.max(1, Math.round(1 + (peak - 1) * smooth))
    sum += caps[index]!
  }
  let extra = sum - total
  for (let index = frames - 1; index >= 0 && extra > 0; index -= 1) {
    const room = caps[index]! - 1
    if (room <= 0) continue
    const cut = Math.min(room, extra)
    caps[index]! -= cut
    extra -= cut
  }
  if (sum < total) caps[frames - 1]! += total - sum
  return caps
}

/**
 * 在 `[fromProgress, toProgress]` 内对名次区间写爬坡下界，再与理想取晚。
 *
 * @param arrive 整表（含理想值），就地改写 `[rankLo, rankHi)`
 * @param rankLo 名次起点（含）
 * @param rankHi 名次终点（不含）
 * @param fromProgress 窗起点
 * @param toProgress 窗终点
 * @param frameCount 帧跨度
 */
const paceArriveRangeFloor = (
  arrive: Float64Array,
  rankLo: number,
  rankHi: number,
  fromProgress: number,
  toProgress: number,
  frameCount: number,
): void => {
  const count = rankHi - rankLo
  if (count <= 0 || frameCount < 1) return

  /**
   * 进度 → 帧号。
   *
   * @param progress 动画进度
   */
  const frameOf = (progress: number): number =>
    Math.max(0, Math.min(frameCount, Math.round(progress * frameCount)))
  /**
   * 帧号 → 进度。
   *
   * @param frame 帧号
   */
  const progressOfFrame = (frame: number): number =>
    clamp01(frame / Math.max(1, frameCount))

  const firstFrame = frameOf(fromProgress)
  const lastFrame = Math.max(firstFrame, frameOf(toProgress))
  const fillFrames = lastFrame - firstFrame + 1
  const rampFrames = Math.max(1, Math.min(90, Math.floor(fillFrames / 4)))
  const caps = frameCapsForPace(fillFrames, count, rampFrames)

  const ideal = new Float64Array(count)
  for (let i = 0; i < count; i += 1) ideal[i] = arrive[rankLo + i]!

  let next = 0
  for (let index = 0; index < fillFrames && next < count; index += 1) {
    const take = Math.min(caps[index]!, count - next)
    const at = progressOfFrame(firstFrame + index)
    for (let step = 0; step < take; step += 1) {
      const rank = rankLo + next + step
      arrive[rank] = Math.max(ideal[next + step]!, at)
    }
    next += take
  }
  while (next < count) {
    const rank = rankLo + next
    arrive[rank] = Math.max(ideal[next]!, toProgress)
    next += 1
  }
}

/**
 * 用爬坡配额做落位时间下界，再与理想曲线取较晚者：曲线可推迟，不能比配额更早泄洪。
 *
 * @param arrive 理想（贝塞尔）落位进度表，按名次；就地改写
 * @param firstProgress 首次落位进度
 * @param lastProgress 末次落位进度
 * @param frameCount 帧跨度（`ceil(duration*60)-1`）
 */
export const paceArriveOfRank = (
  arrive: Float64Array,
  firstProgress: number,
  lastProgress: number,
  frameCount: number,
): Float64Array => {
  const total = arrive.length
  if (total === 0 || frameCount < 1) return arrive

  paceArriveRangeFloor(arrive, 0, total, firstProgress, lastProgress, frameCount)

  for (let rank = 1; rank < total; rank += 1) {
    if (arrive[rank]! < arrive[rank - 1]!) arrive[rank] = arrive[rank - 1]!
  }
  return arrive
}

/**
 * 构建填充顺序与落位时间表。
 *
 * 起点是独立可调世界坐标（`anchorX` / `anchorY`）；落位进度由整窗 `fillEase` 反解，再按帧夹紧。
 *
 * @param input 槽位、选项与时间轴参数
 */
/** Builds fill order and arrival times, yielding while slot keys are scored. */
export function* buildFillScheduleSteps(input: FillScheduleInput): Generator<void, FillSchedule, void> {
  const {
    slots,
    options,
    durationSeconds,
    settleProgress,
    frameCount,
    pictureHeight,
    pictureCentre,
  } = input
  // ---- 填充顺序：从拼接起点向外长的不规则团块 ----
  //
  // 起点是**独立可调的世界坐标**（`anchorX` / `anchorY`），不再与开场镜头绑定：
  // 镜头可以对别处开场，拼图仍然从这里开始长。默认值与旧行为一致——旧起点就是开场镜头
  // 正对的那个点，所以不改参数时画面完全一样。
  const anchor = { x: options.anchorX, y: options.anchorY }
  const wavelength = Math.max(1, pictureHeight / 2.5)
  /**
   * 某个槽位离起点的"填充顺序值"，越小越早。
   *
   * 噪声按**相对成品图中心**的坐标采样：世界坐标整体平移（改 x 轴原点）时，
   * 同一个槽位拿到的噪声值不变，所以 `frontierNoise > 0` 的边缘形状也不会跟着变。
   *
   * @param slot 槽位记录
   */
  const keyOfSlot = (slot: SlotRecord): number => {
    const radius = Math.hypot(slot.x - anchor.x, slot.y - anchor.y)
    const localX = slot.x - pictureCentre.x
    const localY = slot.y - pictureCentre.y
    const coarse = valueNoise(localX, localY, wavelength) * 2 - 1
    const fine = valueNoise(localX, localY, wavelength / 2.6) * 2 - 1
    return radius * (1 + options.frontierNoise * (coarse * 0.75 + fine * 0.25))
  }
  const slotKey = new Float32Array(slots.length)
  for (let index = 0; index < slots.length; index += 1) {
    slotKey[index] = keyOfSlot(slots[index]!)
    if (index % 200 === 199) yield
  }
  const fillOrder = [...slots.keys()].sort((a, b) => slotKey[a]! - slotKey[b]! || a - b)
  const total = fillOrder.length

  // ---- 到位时间表：`assembleProgress` + 整窗「已装配比例」曲线反解 ----
  //
  // 末次落位铺到接近片尾（不低于 settle）：装配不跟 settle 一起收掉。
  const tailProgress = Math.max(0.004, 0.15 / durationSeconds)
  const lastProgress = clamp01(Math.max(settleProgress + 0.001, 1 - tailProgress))
  const anchorProgress = Math.min(settleProgress, lastProgress * 0.92)

  const assembleProgress = clamp01(options.assembleProgress)
  const firstProgress = Math.min(anchorProgress * 0.95, assembleProgress)
  /**
   * 墙飞提前量：装配窗前留一段进度（装饰加速窗等仍用 `landerOpenProgress`）。
   */
  const approachLead = Math.max(
    2 / frameCount,
    Math.min(0.12, (lastProgress - firstProgress) * 0.2),
  )
  const landerOpenProgress = Math.max(0, firstProgress - approachLead)
  /** 填充窗口的长度（进度）：曲线的 0–1 铺在这段上。 */
  const fillWindow = Math.max(0, lastProgress - firstProgress)
  /** 面板上的曲线：四个控制点各自是一个可调参数，与区间一起来自 `LIMITS`。 */
  const fillEase: BezierEase = {
    x1: options.fillEaseX1,
    y1: options.fillEaseY1,
    x2: options.fillEaseX2,
    y2: options.fillEaseY2,
  }
  const arriveOfRank = new Float64Array(total)
  for (let rank = 0; rank < total; rank += 1) {
    const fraction = (rank + 0.5) / total
    arriveOfRank[rank] = clamp01(firstProgress + timeOfFraction(fillEase, fraction) * fillWindow)
  }
  for (let rank = 1; rank < total; rank += 1) {
    if (arriveOfRank[rank]! < arriveOfRank[rank - 1]!) arriveOfRank[rank] = arriveOfRank[rank - 1]!
  }
  paceArriveOfRank(arriveOfRank, firstProgress, lastProgress, frameCount)
  // Apply the inverse of the decelerating fill clock after pacing. Otherwise
  // the early ramp quota pushes the redistributed landings back into the tail.
  const brake = options.fillBrakePercent / 100
  const area = 1 - brake / 2
  if (brake > 0 && fillWindow > 0) {
    for (let rank = 0; rank < total; rank++) {
      const fraction = clamp01((arriveOfRank[rank]! - firstProgress) / fillWindow)
      const distance = fraction * area
      const t = distance <= 1 - brake
        ? distance
        : 1 - Math.sqrt(2 * brake * area * (1 - fraction))
      arriveOfRank[rank] = firstProgress + t * fillWindow
    }
  }
  /**
   * 某个名次的槽位何时被填满。
   *
   * @param rank 填充名次
   */
  const progressOfRank = (rank: number): number => arriveOfRank[Math.max(0, Math.min(total - 1, rank))]!

  /**
   * 给定动画进度，返回填充曲线意义上的已装配比例（0–1）。
   *
   * @param progress 动画进度
   */
  const assembledFractionAt = (progress: number): number => {
    if (progress <= firstProgress) return 0
    if (progress >= lastProgress) return 1
    const u = clamp01((progress - firstProgress) / fillWindow)
    const distance = u <= 1 - brake ? u : area - (1 - u) ** 2 / (2 * brake)
    return easeAt(fillEase, distance / area)
  }

  return {
    fillOrder,
    arriveOfRank,
    progressOfRank,
    firstProgress,
    lastProgress,
    landerOpenProgress,
    approachLead,
    fillWindow,
    fillEase,
    assembledFractionAt,
  }
}

/**
 * Builds the fill order and arrival schedule.
 *
 * @param input Slots, options, and timeline parameters
 */
export const buildFillSchedule = (input: FillScheduleInput): FillSchedule => {
  const steps = buildFillScheduleSteps(input)
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}
