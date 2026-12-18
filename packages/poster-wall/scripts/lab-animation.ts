import { gunzipSync } from 'node:zlib'
import { randomUUID } from 'node:crypto'
import { workerData, parentPort } from 'node:worker_threads'
import { bakeWallFrames } from './bake-wall-frames'
import { decodeWallFrames, type WallFrames } from '../src/wall/wall-frames'
import { MOSAIC_FIT, MOSAIC_MOTION } from '../src/wall/config'
import { DESIGN_VIEWPORT } from '../src/lab/shared/viewport'
import { buildPlan } from '../src/lab/data/build-plan'
import { placeAssemblyLayout } from '../src/lab/scene'
import { frameBufferFor, samplePosterFrame } from '../src/lab/data/posters'
import { normalizeOptions, type RawOptions } from '../src/lab/shared/normalize'
import { CHUNK_SIZE, encodeFrame, type AnimationInfo } from '../src/lab/shared/animation-data'

const { posters, slots, meta } = workerData as
  Pick<typeof import('virtual:posters'), 'posters'> &
  Pick<typeof import('virtual:portrait-slots'), 'slots'> &
  Pick<typeof import('virtual:portrait-meta'), 'meta'>

let baked: WallFrames | undefined
const defaults = normalizeOptions()
const fieldKeys = [
  'fillBrakePercent',
  'anchorX', 'anchorY', 'pullProgress', 'fillSeconds', 'assembleProgress', 'frontierNoise',
  'openingMatchMinProgress', 'openingPadRows', 'nearMatchCount', 'nearMatchRadius',
  'flightEdgeDensity', 'pathEaseAffectsSpeed', 'assemblyOnly', 'pictureOnly',
  'speedEaseX1', 'speedEaseY1', 'speedEaseX2', 'speedEaseY2',
  'fillEaseX1', 'fillEaseY1', 'fillEaseX2', 'fillEaseY2',
  'flightDensityEaseX1', 'flightDensityEaseY1', 'flightDensityEaseX2', 'flightDensityEaseY2',
] as const

/** Use the production encoder and decoder, including quantization and reserved landing order. */
const compiledField = () => {
  if (!baked) {
    const { asset, rowSpeeds } = bakeWallFrames(slots, meta.rows, meta.aspect)
    baked = decodeWallFrames(Uint8Array.from(gunzipSync(asset)).buffer)
    baked.rowSpeeds = rowSpeeds
  }
  return baked
}

const prepare = (form: RawOptions) => {
  const options = normalizeOptions(form)
  const frames = fieldKeys.every(key => options[key] === defaults[key]) ? compiledField() : undefined
  const started = performance.now()
  const { camera, scene, framing, planOptions, pictureCentre } = placeAssemblyLayout({
    posters,
    picture: { rows: meta.rows, aspect: meta.aspect, share: MOSAIC_FIT },
  }, options, DESIGN_VIEWPORT)
  const plan = buildPlan(scene, camera, slots, planOptions, pictureCentre, frames)
  const fps = frames?.fps ?? MOSAIC_MOTION.playbackFps
  const setup = {
    scene, framing, options: planOptions, viewport: DESIGN_VIEWPORT,
    totalFrames: Math.ceil(options.fillSeconds * fps) + 1, setupMs: performance.now() - started,
  }
  const views = Array.from({ length: setup.totalFrames }, (_, i) => camera.viewAt(i / (setup.totalFrames - 1)))
  const info: AnimationInfo = {
    id: randomUUID(), fps, setup, views,
    plan: {
      slots: plan.slots, extraPosterIds: plan.extraPosterIds, report: plan.report, opening: plan.opening,
      compiled: frames && { flights: frames.order.length, reserved: frames.reserved.length, count: frames.count },
    },
  }
  return { info, plan, output: frameBufferFor(plan) }
}

// Retain separate immutable plans for concurrent previews. Each sample reads its own plan.
const previews = new Map<string, ReturnType<typeof prepare>>()
/** Cache a plan for subsequent frame requests. */
export const begin = (form: RawOptions) => {
  const preview = prepare(form)
  if (previews.size >= 4) previews.delete(previews.keys().next().value!)
  previews.set(preview.info.id, preview)
  return preview.info
}

export const chunk = (id: string, first: number, offscreen: boolean, single: boolean) => {
  const preview = previews.get(id)
  if (!preview || first < 0 || first >= preview.info.views.length) return
  previews.delete(id)
  previews.set(id, preview)
  const frames = preview.info.views.slice(first, first + (single ? 1 : CHUNK_SIZE))
  return Buffer.concat(frames.map(view =>
    encodeFrame(samplePosterFrame(preview.plan, preview.output, view.progress, { showOffscreen: offscreen }))))
}

// Keep the plan and frame buffers in the worker across chunk requests.
parentPort!.on('message', ({ id, form, args }) => {
  try {
    const data = form ? Buffer.from(JSON.stringify(begin(form))) : chunk(...args as Parameters<typeof chunk>)
    parentPort!.postMessage({ id, data })
  } catch (error) {
    parentPort!.postMessage({ id, error: String(error) })
  }
})
