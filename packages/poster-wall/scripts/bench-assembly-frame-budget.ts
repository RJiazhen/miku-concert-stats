/**
 * Measure per-frame `renderFrame` cost vs animation frame budget.
 *
 * Usage:
 *   pnpm exec tsx scripts/bench-assembly-frame-budget.ts
 *   pnpm exec tsx scripts/bench-assembly-frame-budget.ts --fps 15
 *   pnpm exec tsx scripts/bench-assembly-frame-budget.ts --fps 60
 *
 * Exit 0 always; prints which frames exceed the budget so we can tell if a fps
 * tier is safe and where peaks sit for possible front-loading.
 */

import { access } from 'node:fs/promises'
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
} from '../src/lab/render/frame.ts'
import type { Picture } from '../src/lab/scene.ts'
import { emptyRawOptions } from '../src/lab/shared/normalize.ts'
import { LAB_ANIMATION_FPS, labAnimationFrameMs } from '../src/lab/shared/timeline.ts'
import { installNapiOffscreenCanvas } from '../src/lab/export/render-lab-frames.ts'

/** One timed forward-play frame. */
type FrameSample = {
  frame: number
  progress: number
  totalMs: number
  computeMs: number
  paintMs: number
  drawn: number
  flying: number
  filled: number
  overBudget: boolean
}

/**
 * Parses `--fps N` from argv; defaults to {@link LAB_ANIMATION_FPS}.
 */
const fpsFromArgv = (argv: readonly string[]): number => {
  const index = argv.indexOf('--fps')
  if (index < 0) return LAB_ANIMATION_FPS
  const raw = Number(argv[index + 1])
  return Number.isFinite(raw) && raw > 0 ? raw : LAB_ANIMATION_FPS
}

/**
 * Builds posters list from generated wall encodes + mosaic fills.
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
 * Times every forward-play frame at the given fps against its budget.
 */
const main = async (): Promise<void> => {
  const root = process.cwd()
  const fps = fpsFromArgv(process.argv.slice(2))
  const budgetMs = 1000 / fps
  installNapiOffscreenCanvas()

  console.log(`bench-assembly-frame-budget: fps=${fps} budget=${budgetMs.toFixed(1)}ms`)
  console.log(`(module LAB_ANIMATION_FPS=${LAB_ANIMATION_FPS}, labAnimationFrameMs=${labAnimationFrameMs().toFixed(1)})`)

  let entries = await readGeneratedPosters(root)
  if (entries.length === 0) {
    console.log('generating posters…')
    entries = await generatePosters(root)
  }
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
  const decodeT0 = performance.now()
  await images.decodeAll(posters)
  console.log(`decode ${((performance.now() - decodeT0) / 1000).toFixed(1)}s`)

  const picture: Picture = {
    rows: geometry.rows,
    aspect: geometry.aspect,
    share: { ...MOSAIC_FIT },
  }
  const form = { ...emptyRawOptions() }
  // When probing --fps, progress steps are independent of plan fps.
  const setupT0 = performance.now()
  const setup = setupFrame({ posters, slotPlan, picture, form })
  console.log(
    `setupFrame ${(performance.now() - setupT0).toFixed(0)}ms `
    + `planFrames=${setup.totalFrames} duration=${setup.options.fillSeconds}s`,
  )

  const width = 1920
  const height = 1080
  const canvas = createCanvas(width, height)
  const camera = cameraForView(setup)
  const durationSeconds = setup.options.fillSeconds
  const frameCount = Math.max(2, Math.ceil(durationSeconds * fps))

  // Warm tier cache / JIT along the timeline.
  for (const warm of [0, 0.25, 0.5, 0.75, 1]) {
    renderFrame({
      canvas: canvas as unknown as HTMLCanvasElement,
      images,
      posters,
      slotPlan,
      picture,
      setup,
      view: camera.viewAt(warm),
      pixelRatio: 1,
      forwardPlay: true,
    })
  }

  const samples: FrameSample[] = []
  for (let frame = 0; frame < frameCount; frame += 1) {
    const progress = frameCount <= 1 ? 0 : frame / (frameCount - 1)
    const t0 = performance.now()
    const report = renderFrame({
      canvas: canvas as unknown as HTMLCanvasElement,
      images,
      posters,
      slotPlan,
      picture,
      setup,
      view: camera.viewAt(progress),
      pixelRatio: 1,
      forwardPlay: true,
    })
    const totalMs = performance.now() - t0
    samples.push({
      frame,
      progress,
      totalMs,
      computeMs: report.computeMs,
      paintMs: report.paintMs,
      drawn: report.drawn,
      flying: report.flying,
      filled: report.filled,
      overBudget: totalMs > budgetMs,
    })
  }

  const over = samples.filter((sample) => sample.overBudget)
  const sorted = [...samples].sort((a, b) => b.totalMs - a.totalMs)
  const mean = samples.reduce((sum, sample) => sum + sample.totalMs, 0) / samples.length
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(samples.length * 0.05))]!.totalMs

  console.log('')
  console.log(`frames=${frameCount} mean=${mean.toFixed(1)}ms p95=${p95.toFixed(1)}ms `
    + `max=${sorted[0]!.totalMs.toFixed(1)}ms overBudget=${over.length}/${frameCount} `
    + `(${((over.length / frameCount) * 100).toFixed(1)}%)`)
  console.log(
    over.length === 0
      ? `PASS: every frame finished within ${budgetMs.toFixed(1)}ms @ ${fps}fps`
      : `FAIL: ${over.length} frames exceeded ${budgetMs.toFixed(1)}ms @ ${fps}fps`,
  )

  console.log('\nTop 12 slowest frames:')
  console.log('frame  progress  total   compute  paint   drawn  flying  filled')
  for (const sample of sorted.slice(0, 12)) {
    console.log(
      `${String(sample.frame).padStart(5)}  `
      + `${sample.progress.toFixed(3).padStart(8)}  `
      + `${sample.totalMs.toFixed(1).padStart(6)}  `
      + `${sample.computeMs.toFixed(1).padStart(7)}  `
      + `${sample.paintMs.toFixed(1).padStart(6)}  `
      + `${String(sample.drawn).padStart(5)}  `
      + `${String(sample.flying).padStart(6)}  `
      + `${String(sample.filled).padStart(6)}`,
    )
  }

  if (over.length > 0) {
    console.log('\nOver-budget frame index ranges (compressed):')
    let start = over[0]!.frame
    let prev = start
    for (let index = 1; index <= over.length; index += 1) {
      const frame = over[index]?.frame
      if (frame === prev + 1) {
        prev = frame
        continue
      }
      console.log(start === prev ? `  ${start}` : `  ${start}–${prev}`)
      if (frame === undefined) break
      start = frame
      prev = frame
    }
  }

  // Rough front-load hint: peaks where filled jumps a lot vs previous sample.
  console.log('\nLargest filled-slot jumps (candidates to stamp earlier):')
  const jumps: { frame: number; progress: number; deltaFilled: number; totalMs: number }[] = []
  for (let index = 1; index < samples.length; index += 1) {
    const delta = samples[index]!.filled - samples[index - 1]!.filled
    if (delta > 0) {
      jumps.push({
        frame: samples[index]!.frame,
        progress: samples[index]!.progress,
        deltaFilled: delta,
        totalMs: samples[index]!.totalMs,
      })
    }
  }
  jumps.sort((a, b) => b.deltaFilled - a.deltaFilled || b.totalMs - a.totalMs)
  for (const jump of jumps.slice(0, 8)) {
    console.log(
      `  frame ${jump.frame} p=${jump.progress.toFixed(3)} `
      + `+${jump.deltaFilled} filled  render=${jump.totalMs.toFixed(1)}ms`,
    )
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
