/**
 * Chrome assembly on-time bench: live vs pan-free stream world+mip composite.
 * Sweeps multiple fps so budgets (deadline = i/fps) can be compared side-by-side.
 *
 * `pnpm run bench:lookahead:browser` (headed Chrome + host load snapshots).
 */
import { describe, expect, test } from 'vitest'
import { commands } from 'vitest/browser'
import { posters } from 'virtual:posters'
import { meta } from 'virtual:portrait-meta'
import { slots as slotPlan } from 'virtual:portrait-slots'
import { MOSAIC_FIT } from '../src/wall/config'
import { PosterImages } from '../src/wall/images'
import {
  cameraForView,
  renderFrame,
  setupFrame,
  warmFilledTiersForEnter,
  type FrameSetup,
  type StreamLayerBlit,
} from '../src/lab/render/frame'
import type { Picture } from '../src/lab/scene'
import { emptyRawOptions } from '../src/lab/shared/normalize'
import {
  runLiveBaselineOnTime,
  scoreLookaheadResult,
  type LookaheadBenchHost,
  type LookaheadBenchResult,
} from '../src/lab/render/lookahead-bench-core'
import { readBrowserEnvSnapshot } from '../src/lab/render/lookahead-bench-env'
import {
  bakeStreamFlightMip,
  streamBoundsFromPlan,
} from '../src/lab/render/stream-flight-bake'
import {
  createStreamFlightLayer,
  streamMipsFromZoomRange,
} from '../src/lab/render/stream-flight-layer'
import { currentPlan } from '../src/lab/data/posters'
import type { OffscreenSurface } from '../src/wall/offscreen'
import { LAB_ANIMATION_FPS } from '../src/lab/shared/timeline'
import type { CameraLike } from '../src/lab/shared/camera'
import type { Poster } from '../src/wall/types'

const VIEWPORT = { width: 1920, height: 1080 }

type BenchFlags = {
  fillSeconds: number
  fpsSweep: number[]
  constrained: boolean
  skipLive: boolean
  bytesBudget: number
  surfacePool: number
}

/**
 * Derives cache budgets from host bench flags.
 *
 * @param flags From `getBenchFlags`
 */
const budgetsFromFlags = (flags: Omit<BenchFlags, 'bytesBudget' | 'surfacePool'>): BenchFlags => ({
  ...flags,
  fpsSweep: flags.fpsSweep.length > 0 ? flags.fpsSweep : [LAB_ANIMATION_FPS],
  bytesBudget: flags.constrained ? 96 * 1024 * 1024 : 256 * 1024 * 1024,
  surfacePool: flags.constrained ? 256 : 768,
})

type FpsSweepRow = {
  fps: number
  frameCount: number
  frameDurationMs: number
  /** Wall time to finish every planned stream frame×mip before play. */
  prebakeMs: number
  /** How many frame×mip surfaces were baked in the prebake pass. */
  prebakeItems: number
  prebakeBytes: number
  baseline: LookaheadBenchResult
  streamLayerComposite: LookaheadBenchResult
}

/**
 * Formats one result line for the Vitest log.
 *
 * @param row Metrics
 */
const formatRow = (row: LookaheadBenchResult): string =>
  `onTime=${row.onTimePct.toFixed(1)}% lateMax=${row.maxLateMs.toFixed(1)}ms `
  + `hit=${(row.hitRate * 100).toFixed(0)}% presentP95=${row.presentP95Ms.toFixed(1)}ms `
  + `presentOverFrame=${row.presentOverFramePct.toFixed(1)}%`

/**
 * Runs live baseline + world-mip stream composite on-time for one fps budget.
 *
 * @param input Shared scene + display + fps
 */
const measureAtFps = (input: {
  fps: number
  fillSeconds: number
  flags: BenchFlags
  images: PosterImages
  posters: readonly Poster[]
  slotPlan: typeof slotPlan
  picture: Picture
  setup: FrameSetup
  camera: CameraLike
  display: HTMLCanvasElement
}): FpsSweepRow => {
  const {
    fps,
    fillSeconds,
    flags,
    images,
    posters: posterList,
    slotPlan: plan,
    picture,
    setup,
    camera,
    display,
  } = input
  const frameCount = Math.max(2, Math.ceil(fillSeconds * fps))
  const frameDurationMs = 1000 / fps
  const { constrained, skipLive, bytesBudget, surfacePool } = flags

  /** Full live paint host. */
  const liveHost: LookaheadBenchHost = {
    paintFrame: (frameIndex, target) => {
      const progress = frameCount <= 1 ? 0 : frameIndex / (frameCount - 1)
      renderFrame({
        canvas: target as unknown as HTMLCanvasElement,
        images,
        posters: posterList,
        slotPlan: plan,
        picture,
        setup,
        view: camera.viewAt(progress),
        pixelRatio: 1,
        forwardPlay: true,
      })
    },
    blitToDisplay: (surface) => {
      const context = display.getContext('2d')
      if (context === null) return 0
      const t0 = performance.now()
      context.drawImage(surface as unknown as CanvasImageSource, 0, 0, display.width, display.height)
      return performance.now() - t0
    },
    display: display as unknown as OffscreenSurface,
  }

  let baseline: LookaheadBenchResult
  if (skipLive) {
    baseline = {
      mode: 'live',
      params: {
        ringSize: 0,
        minAhead: 0,
        prewarmFrames: 0,
        hotBands: false,
        pixelScale: 1,
        fps,
      },
      frameCount,
      frameDurationMs,
      prewarmMs: 0,
      onTimeCount: 0,
      lateCount: frameCount,
      onTimePct: 0,
      maxLateMs: 0,
      meanLateMs: 0,
      hitRate: 0,
      hits: 0,
      misses: frameCount,
      presentMeanMs: 0,
      presentP95Ms: 0,
      presentMaxMs: 0,
      presentOverFramePct: 0,
      hotBandPresentMeanMs: 0,
      hotBandPresentMaxMs: 0,
      bytesEstimate: 0,
      score: Number.POSITIVE_INFINITY,
    }
    // eslint-disable-next-line no-console
    console.log(`[${fps}fps] baseline live skipped (constrained / BENCH_SKIP_LIVE)`)
  } else {
    for (const warm of [0, Math.floor(frameCount * 0.4), Math.floor(frameCount * 0.75), frameCount - 1]) {
      liveHost.paintFrame(warm, liveHost.display)
    }
    baseline = runLiveBaselineOnTime({ frameCount, fps, host: liveHost })
    // eslint-disable-next-line no-console
    console.log(`[${fps}fps] baseline live ${formatRow(baseline)}`)
  }

  warmFilledTiersForEnter({
    setup,
    posters: posterList,
    slotPlan: plan,
    images,
  })

  const slots = currentPlan()?.slots ?? []
  const bounds = streamBoundsFromPlan({ slots, maxSpan: constrained ? 40 : 48 })
  const maxZoom = setup.framing.startZoom
  const targetZoom = setup.framing.targetZoom
  // Cap mip density so a full prebake finishes in bench time (still multi-mip).
  const mips = streamMipsFromZoomRange(maxZoom, targetZoom, constrained ? 0.3 : 0.35).map((mip) => ({
    zoom: mip.zoom,
    scale: Math.min(mip.scale, constrained ? 0.55 : 0.75),
  }))
  const poolNeed = Math.min(
    frameCount * Math.max(1, mips.length) + 8,
    surfacePool,
  )
  const layer = createStreamFlightLayer({
    bounds,
    frameCount,
    mips,
    bytesBudget,
    surfacePool: Math.max(64, poolNeed),
    maxEdge: constrained ? 1024 : 1536,
  })

  /**
   * Artwork lookup matching wall bake.
   *
   * @param posterIndex Slot artwork index
   */
  const artworkOf = (posterIndex: number): Poster | undefined => {
    const entry = plan.posters[posterIndex]
    if (entry === undefined) return undefined
    const base = posterList.find((poster) => poster.id === entry.id)
    if (base === undefined) return undefined
    return { ...base, fill: entry.fill ?? base.fill }
  }

  /**
   * Bakes one world mip if missing.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  const bakeOne = (frameIndex: number, mipIndex: number): boolean =>
    bakeStreamFlightMip(layer, frameIndex, mipIndex, {
      images,
      artworkOf,
      options: setup.options,
      rowHeight: setup.scene.rowHeight,
    })

  // Prebake in timeline order. Stop before the pool would evict frame 0 (constrained full-length).
  const prebakeStarted = performance.now()
  let prebakeItems = 0
  let prebakeFailures = 0
  let prebakeStoppedAt = frameCount
  const poolSoftCap = Math.max(8, surfacePool)
  for (let frame = 0; frame < frameCount; frame += 1) {
    const needed = layer.mipsForProgress(layer.progressOf(frame))
    if (layer.readyCount() + needed.length > poolSoftCap) {
      prebakeStoppedAt = frame
      break
    }
    for (const mipIndex of needed) {
      if (layer.getFrameMip(frame, mipIndex) !== null) continue
      if (bakeOne(frame, mipIndex)) prebakeItems += 1
      else prebakeFailures += 1
    }
  }
  const prebakeMs = performance.now() - prebakeStarted
  const prebakeBytes = layer.bytesEstimate()
  // eslint-disable-next-line no-console
  console.log(
    `[${fps}fps] prebake done items=${prebakeItems} fail=${prebakeFailures} `
    + `ready=${layer.readyCount()} stopFrame=${prebakeStoppedAt}/${frameCount} `
    + `ms=${prebakeMs.toFixed(0)} bytes=${(prebakeBytes / (1024 * 1024)).toFixed(1)}MB`,
  )
  if (prebakeFailures > 0 && !constrained) {
    throw new Error(`[${fps}fps] stream prebake incomplete: ${prebakeFailures} failures`)
  }

  const presentSamples: number[] = []
  const hotPresent: number[] = []
  let onTimeCount = 0
  let lateSum = 0
  let maxLateMs = 0
  let hits = 0
  let misses = 0
  let wall = 0

  const playAhead = constrained ? 8 : 0
  for (let frame = 0; frame < frameCount; frame += 1) {
    const progress = frameCount <= 1 ? 0 : frame / (frameCount - 1)
    const view = camera.viewAt(progress)
    const deadline = frame * frameDurationMs
    // Prefetch missing ahead (product-like) before presenting this frame.
    if (playAhead > 0) {
      for (const needed of layer.producePlan(frame, playAhead, 6)) {
        const t0 = performance.now()
        bakeOne(needed.frameIndex, needed.mipIndex)
        wall += performance.now() - t0
      }
    }
    let surface = layer.getFrame(frame, view.zoom)
    let committedAt = 0
    if (surface === null) {
      misses += 1
      const t0 = performance.now()
      if (!bakeOne(frame, layer.mipIndexForZoom(view.zoom))) {
        throw new Error(`[${fps}fps] play miss and bake failed at frame ${frame}`)
      }
      wall += performance.now() - t0
      committedAt = wall
      surface = layer.getFrame(frame, view.zoom)
    } else {
      hits += 1
    }
    const lateMs = Math.max(0, committedAt - deadline)
    if (lateMs <= 0) onTimeCount += 1
    else {
      lateSum += lateMs
      if (lateMs > maxLateMs) maxLateMs = lateMs
    }
    wall = Math.max(wall, deadline)
    const streamLayer: StreamLayerBlit | null = surface === null
      ? null
      : { surface, bounds: layer.bounds }
    const t0 = performance.now()
    renderFrame({
      canvas: display,
      images,
      posters: posterList,
      slotPlan: plan,
      picture,
      setup,
      view,
      pixelRatio: 1,
      forwardPlay: true,
      skipStream: true,
      streamLayer,
    })
    const presentMs = performance.now() - t0
    wall += presentMs
    presentSamples.push(presentMs)
    if (progress >= 0.35 && progress <= 0.52) hotPresent.push(presentMs)
    if (playAhead > 0) layer.releaseThrough(Math.max(0, frame - 2))
  }

  const lateCount = frameCount - onTimeCount
  const compositeRow: Omit<LookaheadBenchResult, 'score'> = {
    mode: 'lookahead',
    params: {
      ringSize: layer.mips.length,
      minAhead: 0,
      prewarmFrames: layer.readyCount(),
      hotBands: false,
      pixelScale: 0.5,
      fps,
    },
    frameCount,
    frameDurationMs,
    prewarmMs: prebakeMs,
    onTimeCount,
    lateCount,
    onTimePct: (onTimeCount / Math.max(1, frameCount)) * 100,
    maxLateMs,
    meanLateMs: lateCount === 0 ? 0 : lateSum / lateCount,
    hitRate: hits / Math.max(1, hits + misses),
    hits,
    misses,
    presentMeanMs: presentSamples.reduce((a, b) => a + b, 0) / Math.max(1, presentSamples.length),
    presentP95Ms: [...presentSamples].sort((a, b) => a - b)[
      Math.min(presentSamples.length - 1, Math.max(0, Math.ceil(0.95 * presentSamples.length) - 1))
    ] ?? 0,
    presentMaxMs: presentSamples.length === 0 ? 0 : Math.max(...presentSamples),
    presentOverFramePct:
      (presentSamples.filter((ms) => ms > frameDurationMs).length / Math.max(1, presentSamples.length))
      * 100,
    hotBandPresentMeanMs:
      hotPresent.length === 0 ? 0 : hotPresent.reduce((a, b) => a + b, 0) / hotPresent.length,
    hotBandPresentMaxMs: hotPresent.length === 0 ? 0 : Math.max(...hotPresent),
    bytesEstimate: layer.bytesEstimate(),
  }
  const streamLayerComposite: LookaheadBenchResult = {
    ...compositeRow,
    score: scoreLookaheadResult(compositeRow),
  }
  // eslint-disable-next-line no-console
  console.log(`[${fps}fps] stream world+mip composite ${formatRow(streamLayerComposite)}`)
  layer.clear()

  return {
    fps,
    frameCount,
    frameDurationMs,
    prebakeMs,
    prebakeItems,
    prebakeBytes,
    baseline,
    streamLayerComposite,
  }
}

describe('assembly stream-flight on-time (browser)', () => {
  test('world+mip stream product fps with optional constrained full-length run', async () => {
    const flags = budgetsFromFlags(await commands.getBenchFlags())
    await commands.clearStorage()
    const loadBefore = await commands.captureHostLoad('before')
    const browserEnv = readBrowserEnvSnapshot()

    // eslint-disable-next-line no-console
    console.log(
      `bench flags: fill=${flags.fillSeconds}s fps=${flags.fpsSweep.join('/')} `
      + `constrained=${flags.constrained ? 1 : 0} skipLive=${flags.skipLive ? 1 : 0} `
      + `cacheBudgetMb=${(flags.bytesBudget / (1024 * 1024)).toFixed(0)}`,
    )

    const images = new PosterImages(() => {})
    await images.decodeAll(posters)

    const picture: Picture = {
      rows: meta.rows,
      aspect: meta.aspect,
      share: { ...MOSAIC_FIT },
    }
    const form = { ...emptyRawOptions(), fillSeconds: flags.fillSeconds }
    const setup = setupFrame({ posters, slotPlan, picture, form })
    const camera = cameraForView(setup)

    const display = document.createElement('canvas')
    display.width = VIEWPORT.width
    display.height = VIEWPORT.height
    display.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:1'
    document.body.append(display)

    const byFps: FpsSweepRow[] = []
    for (const fps of flags.fpsSweep) {
      byFps.push(
        measureAtFps({
          fps,
          fillSeconds: flags.fillSeconds,
          flags,
          images,
          posters,
          slotPlan,
          picture,
          setup,
          camera,
          display,
        }),
      )
    }

    // eslint-disable-next-line no-console
    console.log('\n=== fps comparison (full prebake then play) ===')
    for (const row of byFps) {
      // eslint-disable-next-line no-console
      console.log(
        `${row.fps}fps  prebake=${row.prebakeMs.toFixed(0)}ms/${row.prebakeItems}items  `
        + `budget=${row.frameDurationMs.toFixed(1)}ms  `
        + `live=${flags.skipLive ? 'skipped' : `${row.baseline.onTimePct.toFixed(1)}%`}  `
        + `composite=${row.streamLayerComposite.onTimePct.toFixed(1)}%  `
        + `hit=${(row.streamLayerComposite.hitRate * 100).toFixed(0)}%  `
        + `presentP95=${row.streamLayerComposite.presentP95Ms.toFixed(1)}ms`,
      )
    }

    const loadMid = await commands.captureHostLoad('mid')
    display.getContext('2d')?.fillRect(0, 0, 1, 1)
    const loadAfter = await commands.captureHostLoad('after')
    display.remove()

    const productRow = byFps.find((row) => row.fps === LAB_ANIMATION_FPS) ?? byFps[0]
    const reportPath = await commands.writeLookaheadReport({
      role: 'chrome-primary',
      environment: 'chrome',
      metricsNote:
        'Full stream prebake before play when budget allows; prebakeMs separate from play onTimePct. '
        + 'Product path is 60fps world+mip composite. Constrained runs skip live baseline and tighten cache budget.',
      fillSeconds: flags.fillSeconds,
      fpsSweep: [...flags.fpsSweep],
      productFps: LAB_ANIMATION_FPS,
      constrained: flags.constrained,
      skipLive: flags.skipLive,
      streamBytesBudgetMb: flags.bytesBudget / (1024 * 1024),
      viewport: VIEWPORT,
      browserEnv,
      hostLoad: { before: loadBefore, mid: loadMid, after: loadAfter },
      byFps,
      fps: LAB_ANIMATION_FPS,
      baseline: productRow?.baseline ?? null,
      streamLayerComposite: productRow?.streamLayerComposite ?? null,
      prebakeMs: productRow?.prebakeMs ?? null,
      prebakeItems: productRow?.prebakeItems ?? null,
      recordedAt: new Date().toISOString(),
    })

    expect(reportPath).toMatch(/lookahead-bench-chrome\.json$/)
    expect(LAB_ANIMATION_FPS).toBe(60)
    expect(byFps.length).toBeGreaterThan(0)
    expect(productRow).toBeDefined()
    expect(productRow!.prebakeItems).toBeGreaterThan(0)
    expect(productRow!.prebakeMs).toBeGreaterThan(0)
    if (!flags.constrained) {
      expect(productRow!.streamLayerComposite.hitRate).toBe(1)
      expect(productRow!.streamLayerComposite.onTimePct).toBeGreaterThanOrEqual(
        flags.skipLive ? 90 : productRow!.baseline.onTimePct - 5,
      )
    } else {
      // Full-length under pressure: ring cannot hold every frame; require strong present path.
      expect(productRow!.streamLayerComposite.presentP95Ms).toBeLessThan(1000 / LAB_ANIMATION_FPS)
      expect(productRow!.streamLayerComposite.onTimePct).toBeGreaterThanOrEqual(50)
    }
  }, 1_200_000)
})
