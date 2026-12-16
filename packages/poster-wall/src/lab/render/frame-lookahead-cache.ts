/**
 * Forward-play whole-frame lookahead cache (ring of offscreen canvases).
 *
 * Library only: no wall / lab UI wiring. Benches and tests drive produce/consume.
 * Quantizes progress to frame indices so float keys do not miss.
 */

import {
  createOffscreenCanvas,
  type OffscreenSurface,
} from '../../wall/offscreen'

/** Inclusive progress band treated as a hot region for preferred prewarm order. */
export type HotBand = { readonly start: number; readonly end: number }

/** Construction options for {@link createFrameLookaheadCache}. */
export type FrameLookaheadCacheConfig = {
  /** Pixel width of each cached frame. */
  width: number
  /** Pixel height of each cached frame. */
  height: number
  /** Ring capacity (number of offscreen slots). */
  ringSize: number
  /** Timeline frame count (`ceil(duration * fps)`). */
  frameCount: number
  /**
   * Optional factory override (tests). Defaults to {@link createOffscreenCanvas}.
   *
   * @param width Pixel width
   * @param height Pixel height
   */
  createSurface?: (width: number, height: number) => OffscreenSurface | null
}

/** One ring slot. */
type RingSlot = {
  frameIndex: number
  surface: OffscreenSurface
  ready: boolean
}

/** Public cache API. */
export type FrameLookaheadCache = {
  /** Ring capacity. */
  readonly ringSize: number
  /** Timeline length in frames. */
  readonly frameCount: number
  /** Backing pixel width. */
  readonly width: number
  /** Backing pixel height. */
  readonly height: number
  /** Estimated RGBA bytes for all slots. */
  bytesEstimate: () => number
  /**
   * Maps progress 0–1 to a stable frame index in `[0, frameCount)`.
   *
   * @param progress Normalized progress
   */
  frameIndexOf: (progress: number) => number
  /**
   * Inverse of {@link frameIndexOf}: centre progress of a frame index.
   *
   * @param frameIndex Quantized frame
   */
  progressOf: (frameIndex: number) => number
  /**
   * Returns a ready surface for this progress, or null on miss.
   *
   * @param progress Normalized progress
   */
  get: (progress: number) => OffscreenSurface | null
  /**
   * Returns a ready surface by frame index, or null.
   *
   * @param frameIndex Quantized frame
   */
  getFrame: (frameIndex: number) => OffscreenSurface | null
  /**
   * Borrows an empty (or recyclable) surface for `frameIndex` so the caller can paint into it.
   *
   * Marks the slot not-ready until {@link commitFrame}. Evicts the oldest other slot if full.
   *
   * @param frameIndex Target frame
   */
  beginProduce: (frameIndex: number) => OffscreenSurface | null
  /**
   * Marks a frame produced via {@link beginProduce} as ready to consume.
   *
   * @param frameIndex Target frame
   */
  commitFrame: (frameIndex: number) => void
  /**
   * Drops one frame from the ring (tests / invalidation).
   *
   * @param frameIndex Frame to drop
   */
  invalidateFrame: (frameIndex: number) => void
  /**
   * Drops every cached frame with index `<= frameIndex` (already displayed).
   *
   * Frees ring capacity so forward produce / hot prewarm are not LRU-evicted early.
   *
   * @param frameIndex Last consumed frame
   */
  releaseThrough: (frameIndex: number) => void
  /** Drops every slot. */
  clear: () => void
  /** How many slots currently hold a ready frame. */
  readyCount: () => number
  /** Sorted ready frame indices (ascending). */
  readyFrames: () => number[]
  /**
   * Frame indices to produce next: gaps in `(playhead, playhead+minAhead]`, then hot-band gaps.
   *
   * Does not pad with far-ahead frames when the window is already warm (avoids LRU-evicting the playhead).
   *
   * @param playheadFrame Current playback frame index
   * @param minAhead Minimum frames ahead of playhead to keep filled when possible
   * @param hotBands Optional expensive progress bands (preferred after the immediate ahead window)
   * @param limit Max indices to return
   */
  producePlan: (
    playheadFrame: number,
    minAhead: number,
    hotBands: readonly HotBand[],
    limit: number,
  ) => number[]
}

/**
 * Clamps progress into `[0, 1]`.
 *
 * @param progress Raw progress
 */
const clamp01 = (progress: number): number => {
  if (!(progress > 0)) return 0
  if (progress >= 1) return 1
  return progress
}

/**
 * Creates an empty lookahead ring.
 *
 * @param config Size and capacity
 */
export const createFrameLookaheadCache = (
  config: FrameLookaheadCacheConfig,
): FrameLookaheadCache => {
  const width = Math.max(1, Math.floor(config.width))
  const height = Math.max(1, Math.floor(config.height))
  const ringSize = Math.max(1, Math.floor(config.ringSize))
  const frameCount = Math.max(2, Math.floor(config.frameCount))
  const createSurface = config.createSurface ?? createOffscreenCanvas

  const slots: Array<RingSlot | null> = Array.from({ length: ringSize }, () => null)
  /** frameIndex → ring slot index */
  const indexByFrame = new Map<number, number>()
  /** Insertion order for eviction (oldest first). */
  const order: number[] = []
  /** Recycled canvases so release/evict never grow past `ringSize` surfaces. */
  const freeSurfaces: OffscreenSurface[] = []

  /**
   * Maps progress to frame index.
   *
   * @param progress Normalized progress
   */
  const frameIndexOf = (progress: number): number => {
    const u = clamp01(progress)
    if (frameCount <= 1) return 0
    return Math.min(frameCount - 1, Math.round(u * (frameCount - 1)))
  }

  /**
   * Maps frame index to progress.
   *
   * @param frameIndex Quantized frame
   */
  const progressOf = (frameIndex: number): number => {
    if (frameCount <= 1) return 0
    const index = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
    return index / (frameCount - 1)
  }

  /**
   * Returns a surface to the free pool when non-null.
   *
   * @param surface Recycled canvas
   */
  const recycleSurface = (surface: OffscreenSurface | null | undefined): void => {
    if (surface !== null && surface !== undefined) freeSurfaces.push(surface)
  }

  /**
   * Clears one occupied slot and recycles its surface.
   *
   * @param slotIndex Ring index
   * @param frameIndex Frame key to drop from maps
   */
  const vacateSlot = (slotIndex: number, frameIndex: number): void => {
    recycleSurface(slots[slotIndex]?.surface)
    slots[slotIndex] = null
    indexByFrame.delete(frameIndex)
    removeFromOrder(frameIndex)
  }

  /**
   * Removes a frame from order tracking.
   *
   * @param frameIndex Frame to remove
   */
  const removeFromOrder = (frameIndex: number): void => {
    const at = order.indexOf(frameIndex)
    if (at >= 0) order.splice(at, 1)
  }

  /**
   * Finds a free ring slot index, or evicts the oldest ready/non-target slot.
   *
   * @param keepFrame Frame that must not be evicted
   */
  const allocSlot = (keepFrame: number): { slotIndex: number; surface: OffscreenSurface | null } | null => {
    for (let slot = 0; slot < ringSize; slot += 1) {
      if (slots[slot] === null) {
        return { slotIndex: slot, surface: freeSurfaces.pop() ?? null }
      }
    }
    while (order.length > 0) {
      const victimFrame = order[0]!
      if (victimFrame === keepFrame) {
        order.push(order.shift()!)
        if (order[0] === keepFrame) return null
        continue
      }
      const victimSlot = indexByFrame.get(victimFrame)
      if (victimSlot === undefined) {
        order.shift()
        continue
      }
      const recycled = slots[victimSlot]?.surface ?? null
      order.shift()
      indexByFrame.delete(victimFrame)
      slots[victimSlot] = null
      return { slotIndex: victimSlot, surface: recycled }
    }
    return null
  }

  /**
   * Returns ready surface for a frame index.
   *
   * @param frameIndex Quantized frame
   */
  const getFrame = (frameIndex: number): OffscreenSurface | null => {
    const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
    const slotIndex = indexByFrame.get(clamped)
    if (slotIndex === undefined) return null
    const slot = slots[slotIndex]
    if (slot === null || slot === undefined || !slot.ready) return null
    return slot.surface
  }

  return {
    ringSize,
    frameCount,
    width,
    height,
    bytesEstimate: () => ringSize * width * height * 4,
    frameIndexOf,
    progressOf,
    get: (progress) => getFrame(frameIndexOf(progress)),
    getFrame,
    beginProduce: (frameIndex) => {
      const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
      const existing = indexByFrame.get(clamped)
      if (existing !== undefined) {
        const slot = slots[existing]
        if (slot !== null && slot !== undefined) {
          slot.ready = false
          removeFromOrder(clamped)
          order.push(clamped)
          return slot.surface
        }
      }
      const allocated = allocSlot(clamped)
      if (allocated === null) return null
      let surface = allocated.surface
      if (surface === null) {
        surface = createSurface(width, height)
        if (surface === null) return null
      }
      slots[allocated.slotIndex] = { frameIndex: clamped, surface, ready: false }
      indexByFrame.set(clamped, allocated.slotIndex)
      removeFromOrder(clamped)
      order.push(clamped)
      return surface
    },
    commitFrame: (frameIndex) => {
      const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
      const slotIndex = indexByFrame.get(clamped)
      if (slotIndex === undefined) return
      const slot = slots[slotIndex]
      if (slot === null || slot === undefined) return
      slot.ready = true
    },
    invalidateFrame: (frameIndex) => {
      const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
      const slotIndex = indexByFrame.get(clamped)
      if (slotIndex === undefined) return
      vacateSlot(slotIndex, clamped)
    },
    releaseThrough: (frameIndex) => {
      const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
      const stale: number[] = []
      for (const frame of indexByFrame.keys()) {
        if (frame <= clamped) stale.push(frame)
      }
      for (const frame of stale) {
        const slotIndex = indexByFrame.get(frame)
        if (slotIndex === undefined) continue
        vacateSlot(slotIndex, frame)
      }
    },
    clear: () => {
      for (let slot = 0; slot < ringSize; slot += 1) {
        recycleSurface(slots[slot]?.surface)
        slots[slot] = null
      }
      indexByFrame.clear()
      order.length = 0
    },
    readyCount: () => {
      let count = 0
      for (const slot of slots) {
        if (slot !== null && slot.ready) count += 1
      }
      return count
    },
    readyFrames: () =>
      [...indexByFrame.entries()]
        .filter(([frame, slotIndex]) => slots[slotIndex]?.ready === true && slots[slotIndex]?.frameIndex === frame)
        .map(([frame]) => frame)
        .sort((a, b) => a - b),
    producePlan: (playheadFrame, minAhead, hotBands, limit) => {
      const head = Math.max(0, Math.min(frameCount - 1, Math.floor(playheadFrame)))
      const ahead = Math.max(0, Math.floor(minAhead))
      const maxOut = Math.max(0, Math.floor(limit))
      if (maxOut === 0) return []
      const wanted: number[] = []
      const seen = new Set<number>()
      /**
       * Enqueues a frame if missing and under the limit.
       *
       * @param frame Frame index
       */
      const push = (frame: number): void => {
        if (wanted.length >= maxOut) return
        const clamped = Math.max(0, Math.min(frameCount - 1, frame))
        if (seen.has(clamped)) return
        if (getFrame(clamped) !== null) return
        seen.add(clamped)
        wanted.push(clamped)
      }
      // Only the forward window + optional hot bands. Do **not** pad with far-ahead
      // frames when the window is already warm — that LRU-evicts the playhead.
      for (let step = 1; step <= ahead; step += 1) push(head + step)
      for (const band of hotBands) {
        const start = frameIndexOf(band.start)
        const end = frameIndexOf(band.end)
        const lo = Math.min(start, end)
        const hi = Math.max(start, end)
        for (let frame = lo; frame <= hi; frame += 1) push(frame)
      }
      return wanted
    },
  }
}

/**
 * Default expensive progress bands from Node frame-budget benches (approx).
 *
 * Used when `hotBands` is enabled in sweeps; not product defaults.
 *
 * Bench quality pick (15fps Node sweep, page wiring deferred):
 * `{ ringSize: 4, minAhead: 2, prewarmFrames: 0, hotBands: false, pixelScale: 1, fps: 15 }`
 * See `docs/lookahead-frame-cache.md`.
 */
export const DEFAULT_HOT_BANDS: readonly HotBand[] = [
  { start: 0.35, end: 0.52 },
  { start: 0.62, end: 0.68 },
  { start: 0.72, end: 0.80 },
]
