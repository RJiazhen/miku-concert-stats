/**
 * Shared lookahead bench runner: on-time / late is the primary pass/fail signal.
 *
 * A frame is on-time iff its pixels were committed at or before presentation deadline
 * `i * (1000/fps)`. Blit cost is recorded separately (display path), not as “over budget”
 * for produce work. Usable from Node smoke benches and Chrome browser tests.
 */

import {
  createFrameLookaheadCache,
  DEFAULT_HOT_BANDS,
  type FrameLookaheadCache,
  type HotBand,
} from './frame-lookahead-cache'
import type { OffscreenSurface } from '../../wall/offscreen'

/** Lookahead configuration under test. */
export type LookaheadBenchParams = {
  ringSize: number
  minAhead: number
  prewarmFrames: number
  hotBands: boolean
  pixelScale: number
  fps: number
}

/** One timed run (baseline or lookahead). */
export type LookaheadBenchResult = {
  mode: 'live' | 'lookahead'
  params: LookaheadBenchParams
  frameCount: number
  frameDurationMs: number
  prewarmMs: number
  onTimeCount: number
  lateCount: number
  onTimePct: number
  maxLateMs: number
  meanLateMs: number
  hitRate: number
  hits: number
  misses: number
  /** Display-path blit (lookahead hits) or full live paint (baseline). */
  presentMeanMs: number
  presentP95Ms: number
  presentMaxMs: number
  /** Secondary: present cost above one frame duration (not the primary fail signal). */
  presentOverFramePct: number
  hotBandPresentMeanMs: number
  hotBandPresentMaxMs: number
  bytesEstimate: number
  score: number
}

/** Painting hooks supplied by Node or browser hosts. */
export type LookaheadBenchHost = {
  /**
   * Paints one forward-play frame into `target`.
   *
   * @param frameIndex Quantized frame
   * @param target Canvas / offscreen surface
   */
  paintFrame: (frameIndex: number, target: OffscreenSurface) => void
  /**
   * Blits a cached surface onto the display canvas; returns wall ms.
   *
   * @param surface Ready cache surface
   */
  blitToDisplay: (surface: OffscreenSurface) => number
  /** Display surface used for live baseline and blits. */
  display: OffscreenSurface
}

/**
 * Percentile from samples.
 *
 * @param values Samples
 * @param p Percentile 0–1
 */
export const percentile = (values: readonly number[], p: number): number => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))
  return sorted[index]!
}

/**
 * Whether progress sits in a hot band.
 *
 * @param progress 0–1
 * @param bands Hot bands
 */
export const inHotBand = (progress: number, bands: readonly HotBand[]): boolean =>
  bands.some((band) => progress >= band.start && progress <= band.end)

/**
 * Ranking: late% dominates, then present cost, then VRAM, then prewarm.
 *
 * @param row Metrics without score
 */
export const scoreLookaheadResult = (row: Omit<LookaheadBenchResult, 'score'>): number =>
  (100 - row.onTimePct) * 1000
  + row.meanLateMs * 10
  + Math.round(row.presentP95Ms)
  + row.bytesEstimate / (1024 * 1024)
  + row.prewarmMs * 0.01

/**
 * Live baseline: paint each frame on the display; on-time iff finish ≤ deadline.
 *
 * @param input Frame count, fps, host
 */
export const runLiveBaselineOnTime = (input: {
  frameCount: number
  fps: number
  host: LookaheadBenchHost
}): LookaheadBenchResult => {
  const frameDurationMs = 1000 / input.fps
  const presentSamples: number[] = []
  const hotPresent: number[] = []
  let onTimeCount = 0
  let lateSum = 0
  let maxLateMs = 0
  let wall = 0

  for (let frame = 0; frame < input.frameCount; frame += 1) {
    const progress = input.frameCount <= 1 ? 0 : frame / (input.frameCount - 1)
    const deadline = frame * frameDurationMs
    const t0 = performance.now()
    input.host.paintFrame(frame, input.host.display)
    const paintMs = performance.now() - t0
    wall += paintMs
    presentSamples.push(paintMs)
    if (inHotBand(progress, DEFAULT_HOT_BANDS)) hotPresent.push(paintMs)
    const lateMs = Math.max(0, wall - deadline)
    if (lateMs <= 0) onTimeCount += 1
    else {
      lateSum += lateMs
      if (lateMs > maxLateMs) maxLateMs = lateMs
    }
    wall = Math.max(wall, deadline)
  }

  const lateCount = input.frameCount - onTimeCount
  const row: Omit<LookaheadBenchResult, 'score'> = {
    mode: 'live',
    params: {
      ringSize: 0,
      minAhead: 0,
      prewarmFrames: 0,
      hotBands: false,
      pixelScale: 1,
      fps: input.fps,
    },
    frameCount: input.frameCount,
    frameDurationMs,
    prewarmMs: 0,
    onTimeCount,
    lateCount,
    onTimePct: (onTimeCount / Math.max(1, input.frameCount)) * 100,
    maxLateMs,
    meanLateMs: lateCount === 0 ? 0 : lateSum / lateCount,
    hitRate: 0,
    hits: 0,
    misses: input.frameCount,
    presentMeanMs: presentSamples.reduce((a, b) => a + b, 0) / Math.max(1, presentSamples.length),
    presentP95Ms: percentile(presentSamples, 0.95),
    presentMaxMs: presentSamples.length === 0 ? 0 : Math.max(...presentSamples),
    presentOverFramePct:
      (presentSamples.filter((ms) => ms > frameDurationMs).length / Math.max(1, presentSamples.length)) * 100,
    hotBandPresentMeanMs: hotPresent.length === 0 ? 0 : hotPresent.reduce((a, b) => a + b, 0) / hotPresent.length,
    hotBandPresentMaxMs: hotPresent.length === 0 ? 0 : Math.max(...hotPresent),
    bytesEstimate: 0,
  }
  return { ...row, score: scoreLookaheadResult(row) }
}

/**
 * Lookahead run with idle-time produce-ahead and on-time deadlines after prewarm.
 *
 * @param input Params, sizes, host
 */
export const runLookaheadOnTime = (input: {
  params: LookaheadBenchParams
  frameCount: number
  viewportWidth: number
  viewportHeight: number
  host: LookaheadBenchHost
  /**
   * Optional surface factory (tests). Defaults to cache’s `createOffscreenCanvas`.
   *
   * @param width Px
   * @param height Px
   */
  createSurface?: (width: number, height: number) => OffscreenSurface | null
}): LookaheadBenchResult => {
  const { params } = input
  const frameDurationMs = 1000 / params.fps
  const width = Math.max(1, Math.round(input.viewportWidth * params.pixelScale))
  const height = Math.max(1, Math.round(input.viewportHeight * params.pixelScale))
  const cache = createFrameLookaheadCache({
    width,
    height,
    ringSize: params.ringSize,
    frameCount: input.frameCount,
    createSurface: input.createSurface,
  })
  const bands = params.hotBands ? DEFAULT_HOT_BANDS : []
  const readyAt = new Map<number, number>()

  /**
   * Produces one frame into the ring; returns paint wall ms.
   *
   * @param frameIndex Frame to paint
   * @param wall Clock before produce
   */
  const produceAt = (frameIndex: number, wall: number): { wall: number; ms: number } => {
    const surface = cache.beginProduce(frameIndex)
    if (surface === null) return { wall, ms: 0 }
    const t0 = performance.now()
    input.host.paintFrame(frameIndex, surface)
    const ms = performance.now() - t0
    cache.commitFrame(frameIndex)
    const nextWall = wall + ms
    readyAt.set(frameIndex, nextWall)
    return { wall: nextWall, ms }
  }

  const prewarmT0 = performance.now()
  const hotBudget = params.hotBands
    ? Math.max(0, params.ringSize - Math.max(params.minAhead, params.prewarmFrames))
    : 0
  const sequentialBudget = Math.max(
    0,
    Math.min(params.prewarmFrames, params.ringSize - hotBudget, input.frameCount),
  )
  let wall = 0
  for (let frameIndex = 0; frameIndex < sequentialBudget; frameIndex += 1) {
    const produced = produceAt(frameIndex, wall)
    wall = produced.wall
    // Prewarm commits count as ready at t=0 for play deadlines.
    readyAt.set(frameIndex, 0)
  }
  if (hotBudget > 0) {
    const hotPlan = cache.producePlan(0, 0, bands, hotBudget)
    for (const frameIndex of hotPlan) {
      if (cache.readyCount() >= params.ringSize) break
      if (cache.getFrame(frameIndex) !== null) continue
      const produced = produceAt(frameIndex, wall)
      wall = produced.wall
      readyAt.set(frameIndex, 0)
    }
  }
  const prewarmMs = performance.now() - prewarmT0

  // Play clock starts after prewarm.
  wall = 0
  const presentSamples: number[] = []
  const hotPresent: number[] = []
  let onTimeCount = 0
  let lateSum = 0
  let maxLateMs = 0
  let hits = 0
  let misses = 0

  for (let frame = 0; frame < input.frameCount; frame += 1) {
    const progress = input.frameCount <= 1 ? 0 : frame / (input.frameCount - 1)
    const deadline = frame * frameDurationMs

    if (cache.getFrame(frame) === null) {
      misses += 1
      const produced = produceAt(frame, wall)
      wall = produced.wall
    } else {
      hits += 1
    }

    const committedAt = readyAt.get(frame) ?? wall
    const lateMs = Math.max(0, committedAt - deadline)
    if (lateMs <= 0) onTimeCount += 1
    else {
      lateSum += lateMs
      if (lateMs > maxLateMs) maxLateMs = lateMs
    }

    // Spend remaining time until deadline producing ahead (same thread).
    while (wall < deadline) {
      const needed = cache.producePlan(frame, params.minAhead, [], params.minAhead)
      const next = needed.find((frameIndex) => cache.getFrame(frameIndex) === null)
      if (next === undefined) break
      const produced = produceAt(next, wall)
      wall = produced.wall
    }
    wall = Math.max(wall, deadline)

    const cached = cache.getFrame(frame)
    let presentMs = 0
    if (cached !== null) {
      presentMs = input.host.blitToDisplay(cached)
    } else {
      const t0 = performance.now()
      input.host.paintFrame(frame, input.host.display)
      presentMs = performance.now() - t0
    }
    wall += presentMs
    presentSamples.push(presentMs)
    if (inHotBand(progress, DEFAULT_HOT_BANDS)) hotPresent.push(presentMs)
    cache.releaseThrough(frame)
  }

  const lateCount = input.frameCount - onTimeCount
  const row: Omit<LookaheadBenchResult, 'score'> = {
    mode: 'lookahead',
    params,
    frameCount: input.frameCount,
    frameDurationMs,
    prewarmMs,
    onTimeCount,
    lateCount,
    onTimePct: (onTimeCount / Math.max(1, input.frameCount)) * 100,
    maxLateMs,
    meanLateMs: lateCount === 0 ? 0 : lateSum / lateCount,
    hitRate: hits / Math.max(1, hits + misses),
    hits,
    misses,
    presentMeanMs: presentSamples.reduce((a, b) => a + b, 0) / Math.max(1, presentSamples.length),
    presentP95Ms: percentile(presentSamples, 0.95),
    presentMaxMs: presentSamples.length === 0 ? 0 : Math.max(...presentSamples),
    presentOverFramePct:
      (presentSamples.filter((ms) => ms > frameDurationMs).length / Math.max(1, presentSamples.length)) * 100,
    hotBandPresentMeanMs: hotPresent.length === 0 ? 0 : hotPresent.reduce((a, b) => a + b, 0) / hotPresent.length,
    hotBandPresentMaxMs: hotPresent.length === 0 ? 0 : Math.max(...hotPresent),
    bytesEstimate: cache.bytesEstimate(),
  }
  return { ...row, score: scoreLookaheadResult(row) }
}

/**
 * Compact quality / VRAM configs to compare (not a full grid).
 *
 * @param fps Timeline fps
 */
export const defaultLookaheadConfigs = (fps: number): LookaheadBenchParams[] => [
  { ringSize: 4, minAhead: 2, prewarmFrames: 0, hotBands: false, pixelScale: 1, fps },
  { ringSize: 8, minAhead: 4, prewarmFrames: 0, hotBands: false, pixelScale: 1, fps },
  { ringSize: 8, minAhead: 4, prewarmFrames: 8, hotBands: false, pixelScale: 0.5, fps },
  { ringSize: 8, minAhead: 4, prewarmFrames: 8, hotBands: true, pixelScale: 1, fps },
]

/** Re-export hot bands for hosts. */
export { DEFAULT_HOT_BANDS }
export type { FrameLookaheadCache, HotBand }
