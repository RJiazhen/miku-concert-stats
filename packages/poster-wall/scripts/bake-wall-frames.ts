import { posterWallPlaceholders } from '../../../shared/poster-wall-placeholders.ts'
import { gzipSync } from 'node:zlib'
import type { SlotPlan } from './mosaic'
import { driftOffset } from '../src/lab/data/flight'
import { buildPlan } from '../src/lab/data/build-plan'
import { buildLabScene, cameraFor, computeFraming, LAB_DEFAULTS } from '../src/lab/scene'
import { DESIGN_VIEWPORT } from '../src/lab/shared/viewport'
import { PICTURE_CENTRE } from '../src/lab/shared/world'
import { pathFractionFromSpeedEase } from '../src/lab/shared/bezier'
import { MIN_ZOOM, MOSAIC_FIT, MOSAIC_MOTION, ROW_GAP } from '../src/wall/config'
import { HEADER_WORDS, WALL_FRAME_MAGIC } from '../src/wall/wall-frames'

/** Size the shared pool for a QHD viewport in CSS pixels, independent of device DPR. */
export const openingCapacity = (rows: number, padRows: number) => {
  const viewport = { width: 2560, height: 1440 }
  const posters = posterWallPlaceholders().map(slot => ({ ...slot, title: slot.id, src: '' }))
  const scene = buildLabScene(posters, { ...LAB_DEFAULTS, rows }, viewport)
  const height = scene.rowHeight
  const bands = 1 + Math.floor((viewport.height / MIN_ZOOM + height) / (height + ROW_GAP)) + 2 * padRows
  const width = viewport.width / MIN_ZOOM
  // For each possible leftmost cell, put its right edge on the viewport boundary.
  // Include partial posters on both edges and allow each row to drift independently.
  const maxima = scene.rows.map(row => {
    let max = 0
    for (const first of row.posters) {
      const end = first.x + first.width + width
      let count = 0
      for (const cell of row.posters) {
        const start = cell.x < first.x ? cell.x + row.period : cell.x
        if (start <= end) count += 1 + Math.floor((end - start) / row.period)
      }
      max = Math.max(max, count)
    }
    return max
  })
  return Math.max(...maxima.map((_, start) => {
    let total = 0
    for (let i = 0; i < bands; i++) total += maxima[(start + i) % maxima.length]!
    return total
  }))
}

/**
 * The fixed field uses a design-space opening, never a visitor's wall snapshot.
 * Encode only airborne coordinates, ordered by latest arrival first. Quantisation
 * is shared by all frames so second differences compress well along accelerated paths.
 */
export const bakeWallFrames = (slots: SlotPlan, rows: number, aspect: number) => {
  const viewport = DESIGN_VIEWPORT
  const options = { ...LAB_DEFAULTS }
  const keys = new Map(posterWallPlaceholders().map(p => [p.id, p.posterKey]))
  const posters = slots.posters.map(p => ({ ...p, posterKey: keys.get(p.id), title: p.id, src: '' }))
  const scene = buildLabScene(posters, options, viewport)
  const picture = { rows, aspect, share: MOSAIC_FIT }
  const framing = computeFraming(viewport, scene, options, picture, { startZoom: MIN_ZOOM })
  const camera = cameraFor(framing, options, viewport)
  const plan = buildPlan(scene, camera, slots, options, PICTURE_CENTRE, {
    reserveCount: openingCapacity(options.rows, options.openingPadRows),
  })
  const fps = MOSAIC_MOTION.playbackFps
  const count = Math.ceil(plan.durationSeconds * fps)
  const arrival = plan.slots.map(slot => Math.ceil(slot.fillAt * count))
  if (count > 65535 || arrival.some(f => !(f > 0 && f <= count))) throw new Error('Invalid arrival schedule')
  const reserved = plan.slots.flatMap((slot, i) => slot.lander < 0 ? [i] : [])
  const flights = plan.stream.sort((a, b) => arrival[b.slot]! - arrival[a.slot]!)
  if (flights.length + reserved.length !== plan.slots.length || !reserved.length) throw new Error('Invalid slot partition')
  let extent = 1
  for (const f of flights) {
    if (f.fromOpening || f.swirl || f.bend || f.launch || f.timeFrom || f.poster !== plan.slots[f.slot]!.poster) {
      throw new Error('Unsupported fixed flight geometry')
    }
    const pad = Math.abs(f.initialVx ?? 0) * arrival[f.slot]! / fps / 2
    extent = Math.max(extent, Math.abs(f.spawnX - PICTURE_CENTRE.x) + pad, Math.abs(f.targetX - PICTURE_CENTRE.x) + pad,
      Math.abs(f.spawnY - PICTURE_CENTRE.y), Math.abs(f.targetY - PICTURE_CENTRE.y))
  }
  const scale = Math.floor(32767 * scene.rowHeight / extent)
  if (scale < 1) throw new Error('Flight field too large')
  const quantise = scale / scene.rowHeight
  const lengths = new Uint32Array(count)
  for (const f of flights) lengths[arrival[f.slot]! - 1]! += 1
  for (let i = count - 2; i >= 0; i--) lengths[i]! += lengths[i + 1]!
  const n = plan.slots.length
  const words = (HEADER_WORDS + count + n) * 2 + n + lengths.reduce((sum, v) => sum + 2 * v, 0)
  const raw = new ArrayBuffer(words * 2)
  const header = new Uint32Array(raw, 0, HEADER_WORDS + count + n)
  header.set([WALL_FRAME_MAGIC, fps, count, n, reserved.length, scale, words])
  header.set(lengths, HEADER_WORDS)
  header.set(reserved.sort((a, b) => arrival[a]! - arrival[b]!), HEADER_WORDS + count)
  header.set(flights.map(f => f.slot), HEADER_WORDS + count + reserved.length)
  new Uint16Array(raw, header.byteLength, n).set(arrival)
  const data = new Int16Array(raw, header.byteLength + n * 2)
  // Deltas are independent per flight. Writing by frame keeps playback contiguous.
  let offset = 0
  const prev = new Int16Array(flights.length * 2)
  const older = new Int16Array(prev.length)
  for (let frame = 0; frame < count; frame++) {
    let lastArrival = -1
    let u = 0
    let drift = 0
    for (let i = 0; i < lengths[frame]!; i++) {
      const f = flights[i]!
      const end = arrival[f.slot]!
      if (end !== lastArrival) {
        lastArrival = end
        u = plan.pathEaseAffectsSpeed ? pathFractionFromSpeedEase(plan.speedEase, frame / end) : frame / end
        drift = driftOffset(1, end / fps, frame / end, u)
      }
      const x = Math.round((f.spawnX + (f.targetX - f.spawnX) * u + (f.initialVx ?? 0) * drift - PICTURE_CENTRE.x) * quantise)
      const y = Math.round((f.spawnY + (f.targetY - f.spawnY) * u - PICTURE_CENTRE.y) * quantise)
      const j = i * 2
      data[offset++] = frame < 2 ? x : x - 2 * prev[j]! + older[j]!
      data[offset++] = frame < 2 ? y : y - 2 * prev[j + 1]! + older[j + 1]!
      older[j] = prev[j]!
      older[j + 1] = prev[j + 1]!
      prev[j] = x
      prev[j + 1] = y
    }
  }
  const rowSpeeds = Float32Array.from(flights, f => f.initialVx ?? 0)
  return { rowSpeeds, asset: gzipSync(new Uint8Array(raw), { level: 6 }), bytes: raw.byteLength }
}
