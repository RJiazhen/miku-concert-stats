/**
 * World-space stream bake helpers: bounds sampling + paint into a mip surface.
 */

import { POSTER_FILL } from '../../wall/config'
import type { PosterImages } from '../../wall/images'
import type { OffscreenSurface } from '../../wall/offscreen'
import {
  lodConfigFromOptions,
  lodPaintPlanOf,
} from '../../wall/lod'
import type { Poster } from '../../wall/types'
import { computePosterFrame } from '../data/posters'
import type { Options } from '../shared/normalize'
import { boundsFromSlots, type WorldBounds } from './filled-layer'
import type { SlotRecord } from '../data/plan/types'
import type { StreamFlightLayer, StreamMipSpec } from './stream-flight-layer'

/**
 * Pads a world AABB.
 *
 * @param bounds Tight box
 * @param padFrac Relative pad
 */
export const padWorldBounds = (bounds: WorldBounds, padFrac = 0.35): WorldBounds => {
  const w = Math.max(1e-6, bounds.right - bounds.left)
  const h = Math.max(1e-6, bounds.bottom - bounds.top)
  return {
    left: bounds.left - w * padFrac,
    right: bounds.right + w * padFrac,
    top: bounds.top - h * padFrac,
    bottom: bounds.bottom + h * padFrac,
  }
}

/**
 * Unions slot bounds with sampled stream poster rects (showOffscreen, no pan cull).
 *
 * @param input Slots + sample count
 */
export const streamBoundsFromPlan = (input: {
  slots: readonly SlotRecord[]
  sampleCount?: number
  /** Soft cap on world span per axis after pad. @default 80 */
  maxSpan?: number
}): WorldBounds => {
  let bounds: WorldBounds | null = input.slots.length > 0
    ? boundsFromSlots(input.slots)
    : null
  const samples = Math.max(4, Math.floor(input.sampleCount ?? 24))
  for (let step = 0; step < samples; step += 1) {
    const progress = samples === 1 ? 0 : step / (samples - 1)
    const frame = computePosterFrame(progress, {
      showOffscreen: true,
      skipOpening: true,
      skipStream: false,
    })
    for (let at = 0; at < frame.count; at += 1) {
      const halfW = frame.width[at]! / 2
      const halfH = frame.height[at]! / 2
      const box: WorldBounds = {
        left: frame.x[at]! - halfW,
        right: frame.x[at]! + halfW,
        top: frame.y[at]! - halfH,
        bottom: frame.y[at]! + halfH,
      }
      if (bounds === null) bounds = box
      else {
        bounds = {
          left: Math.min(bounds.left, box.left),
          right: Math.max(bounds.right, box.right),
          top: Math.min(bounds.top, box.top),
          bottom: Math.max(bounds.bottom, box.bottom),
        }
      }
    }
  }
  if (bounds === null) {
    return { left: -1, right: 1, top: -1, bottom: 1 }
  }
  const padded = padWorldBounds(bounds, 0.2)
  const maxSpan = Math.max(8, input.maxSpan ?? 80)
  const width = padded.right - padded.left
  const height = padded.bottom - padded.top
  if (width <= maxSpan && height <= maxSpan) return padded
  const cx = (padded.left + padded.right) / 2
  const cy = (padded.top + padded.bottom) / 2
  const halfW = Math.min(width, maxSpan) / 2
  const halfH = Math.min(height, maxSpan) / 2
  return {
    left: cx - halfW,
    right: cx + halfW,
    top: cy - halfH,
    bottom: cy + halfH,
  }
}

/** Paint one stream world frame into a surface. */
export type PaintStreamWorldInput = {
  surface: OffscreenSurface
  bounds: WorldBounds
  mip: StreamMipSpec
  progress: number
  images: PosterImages
  artworkOf: (posterIndex: number) => Poster | undefined
  options: Options
  rowHeight: number
}

/**
 * Paints stream-only posters in canonical world space onto `surface` (mip scale).
 *
 * Uses `showOffscreen` so membership does not depend on camera pan.
 *
 * @param input Bake inputs
 */
export const paintStreamWorldFrame = (input: PaintStreamWorldInput): number => {
  const context = input.surface.getContext('2d')
  if (context === null) return 0
  const { bounds, mip, progress, images, options, rowHeight } = input
  const width = input.surface.width
  const height = input.surface.height
  const worldW = Math.max(1e-6, bounds.right - bounds.left)
  const worldH = Math.max(1e-6, bounds.bottom - bounds.top)
  // Prefer actual surface density (may be clamped by maxEdge).
  const scale = Math.min(width / worldW, height / worldH)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, width, height)

  const frame = computePosterFrame(progress, {
    showOffscreen: true,
    skipOpening: true,
    skipStream: false,
  })
  const posterPx = rowHeight * mip.zoom
  const lod = lodConfigFromOptions(options)
  const lodPlan = lodPaintPlanOf(posterPx, lod)
  let drawn = 0

  /** Paints one stacking layer in encounter order. Layer 1 stays above layer 0. */
  const paintLayer = (layer: number): void => {
    for (let at = 0; at < frame.count; at += 1) {
      if ((frame.layer[at] ?? 0) !== layer) continue
      const poster = input.artworkOf(frame.poster[at]!)
      if (poster === undefined) continue
      const alpha = frame.alpha[at]!
      if (alpha <= 0.004) continue
      const w = frame.width[at]!
      const h = frame.height[at]!
      const left = (frame.x[at]! - w / 2 - bounds.left) * scale
      const top = (frame.y[at]! - h / 2 - bounds.top) * scale
      const pw = w * scale
      const ph = h * scale
      const solidCss = lodPlan.solidUnderlay
        ? (poster.fill !== undefined
          ? `rgb(${poster.fill[0]} ${poster.fill[1]} ${poster.fill[2]})`
          : POSTER_FILL)
        : null
      const source = images.sourceFor(poster, posterPx, lod, lodPlan.imageLevel)
      if (solidCss !== null) {
        context.globalAlpha = alpha
        context.fillStyle = solidCss
        context.fillRect(left, top, pw, ph)
      }
      if (source !== null && lodPlan.imageAlpha > 0.004) {
        context.globalAlpha = alpha * lodPlan.imageAlpha
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'low'
        context.drawImage(source, left, top, pw, ph)
      } else if (solidCss === null && source === null) {
        context.globalAlpha = alpha
        context.fillStyle = poster.fill !== undefined
          ? `rgb(${poster.fill[0]} ${poster.fill[1]} ${poster.fill[2]})`
          : POSTER_FILL
        context.fillRect(left, top, pw, ph)
      }
      context.globalAlpha = 1
      drawn += 1
    }
  }
  paintLayer(0)
  paintLayer(1)
  return drawn
}

/**
 * Bakes one frame+mip into the layer when missing.
 *
 * @param layer Store
 * @param frameIndex Frame
 * @param mipIndex Mip
 * @param paint Shared paint deps
 */
export const bakeStreamFlightMip = (
  layer: StreamFlightLayer,
  frameIndex: number,
  mipIndex: number,
  paint: Omit<PaintStreamWorldInput, 'surface' | 'bounds' | 'mip' | 'progress'>,
): boolean => {
  if (layer.getFrameMip(frameIndex, mipIndex) !== null) return true
  const surface = layer.beginProduce(frameIndex, mipIndex)
  if (surface === null) return false
  const mip = layer.mips[mipIndex]
  if (mip === undefined) return false
  paintStreamWorldFrame({
    ...paint,
    surface,
    bounds: layer.bounds,
    mip,
    progress: layer.progressOf(frameIndex),
  })
  layer.commitFrame(frameIndex, mipIndex)
  return true
}
