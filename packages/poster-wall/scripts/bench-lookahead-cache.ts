/**
 * Node smoke bench for lookahead on-time metrics (secondary to Chrome).
 *
 * Primary product decisions: `pnpm run bench:lookahead:browser` (headed Chrome).
 * This script uses `@napi-rs/canvas` (CPU) — relative only; records host load.
 *
 * ```
 * pnpm run bench:lookahead -- --fps 15 --quick
 * pnpm run bench:lookahead -- --fps 30,45,60 --quick
 * ```
 */

import { access, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { MOSAIC_FIT } from '../src/wall/config.ts'
import { PosterImages, type DecodedBitmap } from '../src/wall/images.ts'
import type { Poster } from '../src/wall/types.ts'
import {
  generateMosaic,
  planGeometry,
  planSlots,
} from './mosaic.ts'
import { generatePosters, readGeneratedPosters, OUTPUT_DIR, wallFile } from './posters.ts'
import {
  cameraForView,
  renderFrame,
  setupFrame,
  type FrameSetup,
} from '../src/lab/render/frame.ts'
import type { Picture } from '../src/lab/scene.ts'
import { emptyRawOptions } from '../src/lab/shared/normalize.ts'
import { installNapiOffscreenCanvas } from '../src/lab/export/render-lab-frames.ts'
import {
  defaultLookaheadConfigs,
  runLiveBaselineOnTime,
  runLookaheadOnTime,
  type LookaheadBenchHost,
  type LookaheadBenchResult,
} from '../src/lab/render/lookahead-bench-core.ts'
import type { CameraLike } from '../src/lab/shared/camera.ts'
import type { SlotPlan } from './mosaic.ts'
import type { OffscreenSurface } from '../src/wall/offscreen.ts'
import { captureSystemLoad } from './system-load-snapshot.ts'

/**
 * Reads `--key value` from argv.
 *
 * @param argv Process args
 * @param key Flag name without dashes
 * @param fallback Default
 */
const argNumber = (argv: readonly string[], key: string, fallback: number): number => {
  const index = argv.indexOf(`--${key}`)
  if (index < 0) return fallback
  const raw = Number(argv[index + 1])
  return Number.isFinite(raw) ? raw : fallback
}

/**
 * Reads `--fps 45` or `--fps 30,45,60` into a unique positive list.
 *
 * @param argv Process args
 * @param fallback Default single fps
 */
const argFpsList = (argv: readonly string[], fallback: number): number[] => {
  const index = argv.indexOf('--fps')
  const raw = index < 0 ? String(fallback) : (argv[index + 1] ?? String(fallback))
  const values = raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && value > 0)
  return values.length === 0 ? [fallback] : [...new Set(values)]
}

/**
 * Whether a boolean flag is present.
 *
 * @param argv Process args
 * @param key Flag name
 */
const argFlag = (argv: readonly string[], key: string): boolean => argv.includes(`--${key}`)

/**
 * Builds posters from generated encodes.
 */
const postersFromEntries = (
  root: string,
  entries: Awaited<ReturnType<typeof readGeneratedPosters>>,
  fillById: Map<string, [number, number, number]>,
): Poster[] =>
  entries.map((entry) => ({
    id: entry.id,
    title: entry.id,
    aspect: entry.aspect,
    src: path.join(root, OUTPUT_DIR, wallFile(entry.id)),
    fill: fillById.get(entry.id),
  }))

/**
 * Formats one result line.
 *
 * @param row Metrics
 */
const formatRow = (row: LookaheadBenchResult): string =>
  `onTime=${row.onTimePct.toFixed(1)}% lateMax=${row.maxLateMs.toFixed(1)}ms `
  + `hit=${(row.hitRate * 100).toFixed(0)}% presentP95=${row.presentP95Ms.toFixed(1)}ms `
  + `presentOverFrame=${row.presentOverFramePct.toFixed(1)}% prewarm=${row.prewarmMs.toFixed(0)}ms `
  + `MB=${(row.bytesEstimate / (1024 * 1024)).toFixed(1)}`

/**
 * Runs baseline + lookahead configs for one fps and writes a report file.
 *
 * @param input Shared decoded scene + fps
 */
const runAtFps = async (input: {
  fps: number
  fillSeconds: number
  images: PosterImages
  posters: Poster[]
  slotPlan: SlotPlan
  picture: Picture
  setup: FrameSetup
  camera: CameraLike
  loadBefore: Awaited<ReturnType<typeof captureSystemLoad>>
  root: string
}): Promise<void> => {
  const {
    fps,
    fillSeconds,
    images,
    posters,
    slotPlan,
    picture,
    setup,
    camera,
    loadBefore,
    root,
  } = input
  const frameCount = Math.max(2, Math.ceil(fillSeconds * fps))
  const viewportWidth = 1920
  const viewportHeight = 1080
  const display = createCanvas(viewportWidth, viewportHeight)

  /**
   * Paints one frame onto a surface.
   *
   * @param frameIndex Frame
   * @param target Surface
   */
  const paintFrame = (frameIndex: number, target: OffscreenSurface): void => {
    const progress = frameCount <= 1 ? 0 : frameIndex / (frameCount - 1)
    renderFrame({
      canvas: target as unknown as HTMLCanvasElement,
      images,
      posters,
      slotPlan: slotPlan as SlotPlan,
      picture,
      setup,
      view: camera.viewAt(progress),
      pixelRatio: 1,
      forwardPlay: true,
    })
  }

  const host: LookaheadBenchHost = {
    paintFrame,
    blitToDisplay: (surface) => {
      const context = display.getContext('2d')
      const t0 = performance.now()
      context.drawImage(surface as unknown as typeof display, 0, 0, display.width, display.height)
      return performance.now() - t0
    },
    display: display as unknown as OffscreenSurface,
  }

  for (const warm of [0, Math.floor(frameCount * 0.4), Math.floor(frameCount * 0.75), frameCount - 1]) {
    paintFrame(warm, host.display)
  }

  console.log(`\n=== ${fps}fps baseline live (on-time = paint finish ≤ deadline) ===`)
  const baseline = runLiveBaselineOnTime({ frameCount, fps, host })
  console.log(formatRow(baseline))

  const configs = defaultLookaheadConfigs(fps)
  const results: LookaheadBenchResult[] = []
  console.log(`=== ${fps}fps lookahead configs ===`)
  for (const params of configs) {
    const row = runLookaheadOnTime({
      params,
      frameCount,
      viewportWidth,
      viewportHeight,
      host,
    })
    results.push(row)
    console.log(
      `ring=${params.ringSize} ahead=${params.minAhead} pre=${params.prewarmFrames} `
      + `hot=${params.hotBands ? 1 : 0} scale=${params.pixelScale} → ${formatRow(row)}`,
    )
  }

  const ranked = [...results].sort((a, b) => a.score - b.score)
  const best = ranked[0]!
  const loadAfter = await captureSystemLoad(`after-${fps}fps`)

  const report = {
    role: 'node-smoke-secondary',
    environment: 'node-napi-canvas',
    primaryDecisionEnv: 'chrome-browser-bench',
    fps,
    fillSeconds,
    frameCount,
    metricsNote:
      'Primary: onTimePct / lateMs (ready before i/fps). presentOverFramePct is secondary display-path cost.',
    hostLoad: { before: loadBefore, after: loadAfter },
    baseline,
    best,
    ranked,
  }
  const outDir = path.join(root, 'temp')
  await mkdir(outDir, { recursive: true })
  const outFile = path.join(outDir, `lookahead-bench-node-${fps}fps.json`)
  await writeFile(outFile, `${JSON.stringify(report, null, 2)}\n`)
  console.log(`Best @${fps}fps (Node smoke): ${JSON.stringify(best.params)}`)
  console.log(`Wrote ${outFile}`)
}

/**
 * Entry.
 */
const main = async (): Promise<void> => {
  const argv = process.argv.slice(2)
  const fpsList = argFpsList(argv, 15)
  const quick = argFlag(argv, 'quick')
  const fillSeconds = argNumber(argv, 'fill-seconds', quick ? 3 : 11)
  const root = process.cwd()
  installNapiOffscreenCanvas()

  const loadBefore = await captureSystemLoad('before')
  console.log(
    `bench-lookahead-cache (Node smoke): fps=${fpsList.join(',')} fillSeconds=${fillSeconds}`,
  )
  console.log('PRIMARY metrics: on-time% / late (deadline = i/fps). Blit-over-frame is secondary.')
  console.log('environment: node-napi-canvas (CPU) — use bench:lookahead:browser for product numbers')
  console.log(
    `host load: ${loadBefore.loadPerCpu.toFixed(2)}/cpu usedMem=${loadBefore.usedMemPct}% — ${loadBefore.note}`,
  )

  let entries = await readGeneratedPosters(root)
  if (entries.length === 0) entries = await generatePosters(root)
  const mosaic = await generateMosaic(root)
  const geometry = planGeometry(mosaic)
  const slotPlan = planSlots(mosaic)
  const fillById = new Map<string, [number, number, number]>()
  for (const poster of mosaic.data.posters) fillById.set(poster.id, poster.fill)
  const posters = postersFromEntries(root, entries, fillById)
  await access(posters[0]!.src)

  const images = new PosterImages(() => {}, {
    loadImage: async (src): Promise<DecodedBitmap> => {
      const image = await loadImage(src)
      Object.defineProperty(image, 'naturalWidth', { value: image.width, configurable: true })
      Object.defineProperty(image, 'naturalHeight', { value: image.height, configurable: true })
      return image as unknown as DecodedBitmap
    },
  })
  console.log(`decoding ${posters.length} posters…`)
  await images.decodeAll(posters)

  const picture: Picture = {
    rows: geometry.rows,
    aspect: geometry.aspect,
    share: { ...MOSAIC_FIT },
  }
  const form = { ...emptyRawOptions(), fillSeconds }
  const setup: FrameSetup = setupFrame({ posters, slotPlan, picture, form })
  const camera: CameraLike = cameraForView(setup)

  for (const fps of fpsList) {
    await runAtFps({
      fps,
      fillSeconds,
      images,
      posters,
      slotPlan: slotPlan as SlotPlan,
      picture,
      setup,
      camera,
      loadBefore,
      root,
    })
  }

  if (fpsList.length > 1) {
    console.log(`\n=== fps sweep done (${fpsList.join('/')}) — compare temp/lookahead-bench-node-*.json ===`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
