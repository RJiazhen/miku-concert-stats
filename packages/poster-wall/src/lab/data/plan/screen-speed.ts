/**
 * 屏幕空间速度：由 zoom（当前视野尺度）与统一 `screenSpeed`（NDC/秒）得到世界坐标速度。
 *
 * 约定：画面里单位时间走过的 NDC 路径长度恒为 `screenSpeed`；换到世界坐标为
 * `screenSpeed × min(半宽, 半高)`。落位用本标尺（可含 speedZoomExp）；开场飞散出框
 * 用恒定 NDC（见 `worldSpeedAtView`）。
 */

import type { DollyCamera, View } from '../../shared/camera'
import { clamp01 } from '../../shared/normalize'

/**
 * 当前视野下，1 NDC 对应的世界长度（取横/纵半尺寸的较小者）。
 *
 * @param view 用这一帧的画框
 */
export const viewWorldPerNdc = (view: View): number => {
  const halfW = Math.max(0, (view.box.right - view.box.left) / 2)
  const halfH = Math.max(0, (view.box.bottom - view.box.top) / 2)
  return Math.min(halfW, halfH)
}

/**
 * 当前视野下的世界坐标速度（世界单位 / 秒）。
 *
 * `speedZoomExp = 1` 时 NDC 速度恒为 `screenSpeed`；否则
 * `v_ndc = screenSpeed × (scale / refScale)^(exp−1)`，再 × scale 得世界速度。
 *
 * @param view 当前画框
 * @param screenSpeed 统一屏幕速度（NDC / 秒，在 `refScale` 处）
 * @param speedZoomExp 随尺度的指数（默认 1）
 * @param refWorldPerNdc 参考尺度（通常开场画框）；≤0 时退化为 `scale^exp` 简式
 */
export const worldSpeedAtView = (
  view: View,
  screenSpeed: number,
  speedZoomExp = 1,
  refWorldPerNdc = 0,
): number => {
  const scale = viewWorldPerNdc(view)
  // screenSpeed LIMITS.min = 0.2
  const speed = Math.max(0, screenSpeed)
  const exp = Math.max(0.05, speedZoomExp)
  if (Math.abs(exp - 1) < 1e-9) return speed * scale
  const ref = refWorldPerNdc > 0 ? refWorldPerNdc : scale
  if (!(ref > 0)) return 0
  const ndc = speed * (scale / ref) ** (exp - 1)
  return Math.max(0, ndc * scale)
}

/**
 * 世界路径长度在给定视野下对应的 NDC 弦长近似。
 *
 * @param worldLength 世界坐标路径长度
 * @param view 用这一帧的画框做换算
 */
export const worldLengthToNdc = (worldLength: number, view: View): number =>
  Math.max(0, worldLength) / viewWorldPerNdc(view)

/**
 * 给定 NDC 路径长度与目标屏幕速度，求飞行秒数（视野不变时的简式）。
 *
 * @param ndcLength 画面归一化路径长度（±1 = 画框边）
 * @param screenSpeed NDC / 秒
 */
export const durationForNdcLength = (ndcLength: number, screenSpeed: number): number => {
  if (!(screenSpeed > 0)) return 0
  return Math.max(0, ndcLength) / screenSpeed
}

/**
 * 世界路径 + 单帧视野 → 按 `screenSpeed` 算出的飞行秒数（视野不变近似）。
 *
 * @param worldLength 世界坐标路径长度
 * @param view 用这一帧的画框
 * @param screenSpeed NDC / 秒
 */
export const durationForWorldPath = (
  worldLength: number,
  view: View,
  screenSpeed: number,
): number => durationForNdcLength(worldLengthToNdc(worldLength, view), screenSpeed)

/**
 * 把飞行秒数换成动画进度跨度。
 *
 * @param durationSeconds 飞行秒数
 * @param totalDurationSeconds 整段动画时长
 * @param minProgress 下限（通常一帧）
 */
export const progressSpanForDuration = (
  durationSeconds: number,
  totalDurationSeconds: number,
  minProgress = 0,
): number => {
  // fillSeconds LIMITS.min = 1
  if (!(totalDurationSeconds > 0)) return minProgress
  return Math.max(minProgress, durationSeconds / totalDurationSeconds)
}

/**
 * 预计算的路程时钟：`cumulative[i]` = 进度 `0 → i/frameCount` 积出的世界路程。
 *
 * 一次 O(frameCount) 建表后，区间路程与倒推 lead 都是 O(log frameCount)。
 */
export type SpeedClock = {
  frameCount: number
  durationSeconds: number
  cumulative: Float64Array
}

/** `createSpeedClock` 的可选硬约束（朝 settle 缓入世界速度上限）。 */
export type SpeedClockGate = {
  settleProgress: number
  /**
   * 落位进框窗起点（`landerOpenProgress` = firstProgress − approachLead）。
   * 从该进度起速度开始被 `postSettleMaxWorld` 拉动，到 settle 完全贴上限。
   */
  landerOpenProgress: number
  /** settle→片尾允许的最大世界速度（通常 ≈ settle 视野半尺度 / 剩余秒）。 */
  postSettleMaxWorld: number
}

/**
 * 从 `landerOpenProgress` → `settleProgress` 把世界速度线性拉向 `postSettleMaxWorld`。
 *
 * @param progress 当前进度
 * @param speed 未夹逼的世界速度
 * @param gate 可选闸门
 */
const applySettleSpeedGate = (
  progress: number,
  speed: number,
  gate?: SpeedClockGate,
): number => {
  if (gate === undefined || !(gate.postSettleMaxWorld > 0)) return speed
  const from = gate.landerOpenProgress
  const settle = gate.settleProgress
  if (!(settle > from + 1e-12)) {
    return progress + 1e-12 < settle ? speed : Math.min(speed, gate.postSettleMaxWorld)
  }
  if (progress <= from) return speed
  // 0 @ landerOpen → 1 @ settle（及之后）
  const settleSpeedPower = clamp01(
    1 - (settle - progress) / (settle - from),
  )
  return gate.postSettleMaxWorld + (speed - gate.postSettleMaxWorld) * (1 - settleSpeedPower)
}

/**
 * 按当前运镜与 `screenSpeed` 建一路程时钟。
 *
 * @param camera 运镜
 * @param screenSpeed 统一 NDC/秒
 * @param durationSeconds 整段秒数
 * @param frameCount 帧跨度（`totalFrames - 1`）
 * @param speedZoomExp 速度随尺度指数
 * @param gate settle 后速度上限（保证片尾落完且 settle 时已在画内）
 */
export const createSpeedClock = (
  camera: DollyCamera,
  screenSpeed: number,
  durationSeconds: number,
  frameCount: number,
  speedZoomExp = 1,
  gate?: SpeedClockGate,
): SpeedClock => {
  const frames = Math.max(1, frameCount)
  const cumulative = new Float64Array(frames + 1)
  const dtProg = 1 / frames
  const refScale = viewWorldPerNdc(camera.viewAt(0))
  for (let index = 0; index < frames; index += 1) {
    const from = index * dtProg
    const to = (index + 1) * dtProg
    const mid = (from + to) / 2
    const raw = worldSpeedAtView(camera.viewAt(mid), screenSpeed, speedZoomExp, refScale)
    cumulative[index + 1] = cumulative[index]!
      + applySettleSpeedGate(mid, raw, gate) * dtProg * durationSeconds
  }
  return { frameCount: frames, durationSeconds, cumulative }
}


/**
 * 时钟上某进度对应的累计路程（帧间线性插值）。
 *
 * @param clock 路程时钟
 * @param progress 动画进度
 */
export const cumulativeAt = (clock: SpeedClock, progress: number): number => {
  const frames = clock.frameCount
  const u = clamp01(progress) * frames
  const index = Math.min(frames - 1, Math.max(0, Math.floor(u)))
  const frac = u - index
  const a = clock.cumulative[index]!
  const b = clock.cumulative[index + 1]!
  return a + (b - a) * frac
}

/**
 * 用路程时钟求 `[start, end]` 内覆盖的世界路程。
 *
 * @param clock 路程时钟
 * @param startProgress 起点
 * @param endProgress 终点
 */
export const worldLengthCoveredOnClock = (
  clock: SpeedClock,
  startProgress: number,
  endProgress: number,
): number => {
  const from = clamp01(startProgress)
  const to = clamp01(endProgress)
  if (!(to > from)) return 0
  return Math.max(0, cumulativeAt(clock, to) - cumulativeAt(clock, from))
}

/**
 * 在 `[launch, end]` 内按线性倍率 `lerp(bias0, bias1, u_time)` 乘基速，积分世界路程。
 *
 * `u_time = (t - launch) / (arrive - launch)`；与绘制端 `landerPathUAt` 同尺。
 *
 * @param clock 基速路程钟
 * @param launch 起飞进度
 * @param arrive 规定到达进度（倍率时间归一用）
 * @param end 积分终点（≤ arrive）
 * @param bias0 起点倍率
 * @param bias1 终点倍率
 */
export const worldLengthCoveredWithRampOnClock = (
  clock: SpeedClock,
  launch: number,
  arrive: number,
  end: number,
  bias0: number,
  bias1: number,
): number => {
  const start = clamp01(launch)
  const stop = clamp01(Math.min(end, arrive))
  if (!(stop > start)) return 0
  const span = Math.max(1e-12, clamp01(arrive) - start)
  if (Math.abs(bias1 - bias0) < 1e-9) {
    return worldLengthCoveredOnClock(clock, start, stop) * bias0
  }
  const frames = clock.frameCount
  const dtProg = 1 / frames
  let covered = 0
  for (let p = start; p < stop - 1e-15; p += dtProg) {
    const next = Math.min(stop, p + dtProg)
    const mid = (p + next) / 2
    const u = clamp01((mid - start) / span)
    const scale = bias0 + (bias1 - bias0) * u
    const step = worldLengthCoveredOnClock(clock, p, next)
    covered += step * scale
  }
  return covered
}

/**
 * 在 `[startProgress, endProgress]` 内按屏幕速度积分，得到已覆盖的世界路径长度。
 *
 * @param startProgress 起点
 * @param endProgress 终点
 * @param camera 运镜
 * @param screenSpeed 统一 NDC/秒
 * @param durationSeconds 整段秒数
 * @param frameCount 帧跨度
 */
export const worldLengthCoveredBetween = (
  startProgress: number,
  endProgress: number,
  camera: DollyCamera,
  screenSpeed: number,
  durationSeconds: number,
  frameCount: number,
  speedZoomExp = 1,
  gate?: SpeedClockGate,
): number => {
  const from = clamp01(startProgress)
  const to = clamp01(endProgress)
  if (!(to > from)) return 0
  const dtProg = 1 / Math.max(1, frameCount)
  const refScale = viewWorldPerNdc(camera.viewAt(0))
  let covered = 0
  for (let p = from; p < to - 1e-15; p += dtProg) {
    const next = Math.min(to, p + dtProg)
    const mid = (p + next) / 2
    const raw = worldSpeedAtView(camera.viewAt(mid), screenSpeed, speedZoomExp, refScale)
    covered += applySettleSpeedGate(mid, raw, gate) * (next - p) * durationSeconds
  }
  return covered
}

/**
 * 从 `endProgress` 倒推跑完 `worldLength` 所需的进度跨度（有时钟时走二分，与绘制同尺）。
 *
 * @param worldLength 世界路径长度
 * @param endProgress 到达进度
 * @param camera 运镜（无时钟时退回逐步积分）
 * @param screenSpeed 统一 NDC/秒
 * @param durationSeconds 整段秒数
 * @param frameCount 帧跨度（`totalFrames - 1`）
 * @param clock 可选路程时钟；传入则 O(log n) 且与正程一致
 */
export const progressSpanForWorldPathAtSpeed = (
  worldLength: number,
  endProgress: number,
  camera: DollyCamera,
  screenSpeed: number,
  durationSeconds: number,
  frameCount: number,
  clock?: SpeedClock,
): number => {
  const length = Math.max(0, worldLength)
  const dtProg = 1 / Math.max(1, frameCount)
  if (!(length > 0)) return dtProg
  const end = clamp01(endProgress)

  if (clock !== undefined) {
    const endC = cumulativeAt(clock, end)
    if (endC < length - 1e-6) return Math.max(dtProg, end)
    // 最晚的 pathStart：cumulative(end) - cumulative(start) >= length
    // → cumulative(start) <= endC - length
    const target = endC - length
    let lo = 0
    let hi = end
    for (let refine = 0; refine < 24; refine += 1) {
      const mid = (lo + hi) / 2
      if (cumulativeAt(clock, mid) <= target) lo = mid
      else hi = mid
    }
    // lo 是累计仍 ≤ target 的最晚进度 ≈ 最晚 pathStart
    return Math.max(dtProg, end - lo)
  }

  if (
    worldLengthCoveredBetween(0, end, camera, screenSpeed, durationSeconds, frameCount)
    < length - 1e-6
  ) {
    return Math.max(dtProg, end)
  }

  // 无时钟：倒积分 + 末步按比例切开，再正向二分收紧。
  let covered = 0
  let p = end
  let steps = 0
  const maxSteps = Math.max(2, frameCount) + 2
  while (covered < length && p > 0 && steps < maxSteps) {
    const prev = Math.max(0, p - dtProg)
    const mid = (p + prev) / 2
    const spanProg = p - prev
    const stepLen = worldSpeedAtView(camera.viewAt(mid), screenSpeed) * spanProg * durationSeconds
    if (covered + stepLen >= length) {
      const frac = stepLen > 0 ? (length - covered) / stepLen : 1
      p -= spanProg * clamp01(frac)
      covered = length
      break
    }
    covered += stepLen
    p = prev
    steps += 1
  }
  const guessStart = Math.max(0, Math.min(end, p))
  let lo: number
  let hi: number
  const coveredFromGuess = worldLengthCoveredBetween(
    guessStart,
    end,
    camera,
    screenSpeed,
    durationSeconds,
    frameCount,
  )
  if (coveredFromGuess >= length) {
    lo = guessStart
    hi = end
  } else {
    lo = 0
    hi = guessStart
  }
  for (let refine = 0; refine < 20; refine += 1) {
    const mid = (lo + hi) / 2
    if (
      worldLengthCoveredBetween(mid, end, camera, screenSpeed, durationSeconds, frameCount)
      >= length
    ) {
      lo = mid
    } else {
      hi = mid
    }
  }
  return Math.max(dtProg, end - lo)
}
