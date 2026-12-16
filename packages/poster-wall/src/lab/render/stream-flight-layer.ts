/**
 * Pan-free stream flight layer: world-space frames × zoom LOD mips.
 *
 * Bake in canonical assembly space with `showOffscreen` (no view.box cull). Playback blits
 * under the live Dolly `viewAt` (pan/zoom applied by the caller’s world transform), optionally
 * translating by the live `assemblyWorldOffsetOf` delta vs the bake origin.
 *
 * Late timeline frames only keep lower mips (zoom has settled near targetZoom).
 */

import {
  createOffscreenCanvas,
  type OffscreenSurface,
} from '../../wall/offscreen'
import type { WorldBounds } from './filled-layer'

/** One zoom mip: world pixels-per-unit and the zoom it is intended to cover. */
export type StreamMipSpec = {
  /** Reference zoom this mip is baked for (pick when live zoom ≤ this, prefer higher). */
  zoom: number
  /** World → canvas scale (px per world unit). */
  scale: number
}

/** Construction options. */
export type StreamFlightLayerConfig = {
  /** Canonical world AABB covering stream flight. */
  bounds: WorldBounds
  /** Timeline frame count. */
  frameCount: number
  /** Zoom mips, highest zoom first. */
  mips: readonly StreamMipSpec[]
  /** Soft RGBA byte budget across all ready surfaces. */
  bytesBudget?: number
  /** Ring / pool capacity in surfaces (not frames×mips). */
  surfacePool?: number
  /**
   * Progress after which only the lowest mip is retained/baked.
   * @default 0.55
   */
  lateProgress?: number
  /** Max canvas edge in px (clamps huge world×scale). @default 2048 */
  maxEdge?: number
  /**
   * Optional surface factory (tests / Node).
   *
   * @param width Px
   * @param height Px
   */
  createSurface?: (width: number, height: number) => OffscreenSurface | null
}

/** One cached surface. */
type Slot = {
  frameIndex: number
  mipIndex: number
  surface: OffscreenSurface
  ready: boolean
}

/** Key for frame+mip. */
const slotKey = (frameIndex: number, mipIndex: number): string =>
  `${frameIndex}:${mipIndex}`

/** Public API. */
export type StreamFlightLayer = {
  readonly bounds: WorldBounds
  readonly frameCount: number
  readonly mips: readonly StreamMipSpec[]
  readonly worldWidth: number
  readonly worldHeight: number
  /**
   * Maps progress to frame index.
   *
   * @param progress 0–1
   */
  frameIndexOf: (progress: number) => number
  /**
   * Progress at frame centre.
   *
   * @param frameIndex Frame
   */
  progressOf: (frameIndex: number) => number
  /**
   * Mip indices that should exist for this progress (late = lowest only).
   *
   * @param progress 0–1
   */
  mipsForProgress: (progress: number) => number[]
  /**
   * Best ready surface for frame + live zoom, or null.
   *
   * @param frameIndex Frame
   * @param liveZoom Current view zoom
   */
  getFrame: (frameIndex: number, liveZoom: number) => OffscreenSurface | null
  /**
   * Ready surface for an exact mip, or null.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  getFrameMip: (frameIndex: number, mipIndex: number) => OffscreenSurface | null
  /**
   * Picks mip index for live zoom (highest mip with zoom ≥ live, else top).
   *
   * @param liveZoom Zoom
   */
  mipIndexForZoom: (liveZoom: number) => number
  /**
   * Canvas pixel size for a mip.
   *
   * @param mipIndex Mip
   */
  surfaceSizeOf: (mipIndex: number) => { width: number; height: number }
  /**
   * Borrows a surface to paint stream-only world content.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  beginProduce: (frameIndex: number, mipIndex: number) => OffscreenSurface | null
  /**
   * Marks a produced frame+mip ready.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  commitFrame: (frameIndex: number, mipIndex: number) => void
  /**
   * Drops frames at or behind the playhead.
   *
   * @param frameIndex Last consumed frame
   */
  releaseThrough: (frameIndex: number) => void
  /** Clears all slots. */
  clear: () => void
  /**
   * Imports a ready bitmap into a frame+mip slot (IDB hydrate).
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   * @param source Decoded bitmap / canvas
   */
  importReady: (
    frameIndex: number,
    mipIndex: number,
    source: CanvasImageSource,
  ) => boolean
  /** How many ready slots. */
  readyCount: () => number
  /** Estimated RGBA bytes of allocated surfaces. */
  bytesEstimate: () => number
  /** Soft budget. */
  bytesBudget: number
  /**
   * Work items to produce (frame, mip) ahead of the playhead / for prebake.
   *
   * @param playheadFrame Current frame (−1 = prebake from 0)
   * @param minAhead Window ahead of playhead (0 = only fill missing for plan)
   * @param maxItems Cap returned items
   */
  producePlan: (
    playheadFrame: number,
    minAhead: number,
    maxItems?: number,
  ) => Array<{ frameIndex: number; mipIndex: number }>
}

/**
 * Builds default mip ladder from max enter zoom down to target zoom.
 *
 * @param maxZoom Highest expected startZoom
 * @param targetZoom Settled zoom
 * @param quality Scale multiplier vs zoom (0.5 = half density)
 */
export const streamMipsFromZoomRange = (
  maxZoom: number,
  targetZoom: number,
  quality = 0.5,
): StreamMipSpec[] => {
  const high = Math.max(targetZoom, maxZoom)
  const low = Math.max(1e-6, Math.min(high, targetZoom))
  const mid = Math.sqrt(high * low)
  const zooms = high / low > 1.35 ? [high, mid, low] : high / low > 1.08 ? [high, low] : [low]
  const unique: number[] = []
  for (const zoom of zooms) {
    if (unique.some((existing) => Math.abs(existing - zoom) / zoom < 0.08)) continue
    unique.push(zoom)
  }
  return unique.map((zoom) => ({
    zoom,
    scale: Math.max(0.25, zoom * quality),
  }))
}

/**
 * Creates an empty pan-free stream-flight store.
 *
 * @param config Bounds, mips, budget
 */
export const createStreamFlightLayer = (
  config: StreamFlightLayerConfig,
): StreamFlightLayer => {
  const bounds = config.bounds
  const worldWidth = Math.max(1e-6, bounds.right - bounds.left)
  const worldHeight = Math.max(1e-6, bounds.bottom - bounds.top)
  const mips = config.mips.length > 0
    ? config.mips
    : [{ zoom: 1, scale: 0.5 }]
  const frameCount = Math.max(2, Math.floor(config.frameCount))
  const bytesBudget = Math.max(8 * 1024 * 1024, config.bytesBudget ?? 96 * 1024 * 1024)
  const poolCap = Math.max(mips.length * 4, Math.floor(config.surfacePool ?? 48))
  const lateProgress = Math.min(1, Math.max(0, config.lateProgress ?? 0.55))
  const maxEdge = Math.max(256, Math.floor(config.maxEdge ?? 2048))
  const createSurface = config.createSurface ?? createOffscreenCanvas
  const lowestMip = mips.length - 1

  const slots: Array<Slot | null> = Array.from({ length: poolCap }, () => null)
  const indexByKey = new Map<string, number>()
  const order: string[] = []
  const freeByMip = new Map<number, OffscreenSurface[]>()

  /**
   * Progress → frame index.
   *
   * @param progress 0–1
   */
  const frameIndexOf = (progress: number): number => {
    const u = !(progress > 0) ? 0 : progress >= 1 ? 1 : progress
    if (frameCount <= 1) return 0
    return Math.min(frameCount - 1, Math.round(u * (frameCount - 1)))
  }

  /**
   * Frame → progress.
   *
   * @param frameIndex Frame
   */
  const progressOf = (frameIndex: number): number => {
    if (frameCount <= 1) return 0
    const index = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
    return index / (frameCount - 1)
  }

  /**
   * Mips required at this progress.
   *
   * @param progress 0–1
   */
  const mipsForProgress = (progress: number): number[] => {
    if (progress >= lateProgress) return [lowestMip]
    return mips.map((_, index) => index)
  }

  /**
   * Pixel size for a mip.
   *
   * @param mipIndex Mip
   */
  const surfaceSizeOf = (mipIndex: number): { width: number; height: number } => {
    const mip = mips[Math.max(0, Math.min(mips.length - 1, mipIndex))]!
    let width = Math.max(1, Math.ceil(worldWidth * mip.scale))
    let height = Math.max(1, Math.ceil(worldHeight * mip.scale))
    if (width > maxEdge || height > maxEdge) {
      const shrink = maxEdge / Math.max(width, height)
      width = Math.max(1, Math.ceil(width * shrink))
      height = Math.max(1, Math.ceil(height * shrink))
    }
    return { width, height }
  }

  /**
   * Recycles a surface into the mip pool.
   *
   * @param mipIndex Mip
   * @param surface Canvas
   */
  const recycle = (mipIndex: number, surface: OffscreenSurface | null | undefined): void => {
    if (surface === null || surface === undefined) return
    const list = freeByMip.get(mipIndex) ?? []
    list.push(surface)
    freeByMip.set(mipIndex, list)
  }

  /**
   * Removes a key from LRU order.
   *
   * @param key Slot key
   */
  const removeFromOrder = (key: string): void => {
    const at = order.indexOf(key)
    if (at >= 0) order.splice(at, 1)
  }

  /**
   * Vacates one slot.
   *
   * @param slotIndex Slot
   * @param key Map key
   */
  const vacate = (slotIndex: number, key: string): void => {
    const slot = slots[slotIndex]
    if (slot !== null && slot !== undefined) recycle(slot.mipIndex, slot.surface)
    slots[slotIndex] = null
    indexByKey.delete(key)
    removeFromOrder(key)
  }

  /**
   * Current RGBA bytes of ready/in-use surfaces.
   */
  const bytesEstimate = (): number => {
    let bytes = 0
    for (const slot of slots) {
      if (slot === null) continue
      bytes += slot.surface.width * slot.surface.height * 4
    }
    return bytes
  }

  /**
   * Allocates a pool slot, evicting LRU (not keepKey) if needed.
   *
   * @param keepKey Key that must not be evicted
   * @param mipIndex Mip for surface recycle match
   */
  const allocSlot = (
    keepKey: string,
    mipIndex: number,
  ): { slotIndex: number; surface: OffscreenSurface | null } | null => {
    for (let slot = 0; slot < poolCap; slot += 1) {
      if (slots[slot] === null) {
        const free = freeByMip.get(mipIndex)
        return { slotIndex: slot, surface: free?.pop() ?? null }
      }
    }
    while (order.length > 0) {
      const victimKey = order[0]!
      if (victimKey === keepKey) {
        order.push(order.shift()!)
        if (order[0] === keepKey) return null
        continue
      }
      const victimSlot = indexByKey.get(victimKey)
      if (victimSlot === undefined) {
        order.shift()
        continue
      }
      const victim = slots[victimSlot]
      const recycled = victim !== null && victim.mipIndex === mipIndex
        ? victim.surface
        : null
      if (victim !== null && victim.mipIndex !== mipIndex) {
        recycle(victim.mipIndex, victim.surface)
      }
      order.shift()
      indexByKey.delete(victimKey)
      slots[victimSlot] = null
      return { slotIndex: victimSlot, surface: recycled }
    }
    return null
  }

  /**
   * Exact mip lookup.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  const getFrameMip = (frameIndex: number, mipIndex: number): OffscreenSurface | null => {
    const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
    const mip = Math.max(0, Math.min(mips.length - 1, Math.floor(mipIndex)))
    const key = slotKey(clamped, mip)
    const slotIndex = indexByKey.get(key)
    if (slotIndex === undefined) return null
    const slot = slots[slotIndex]
    if (slot === null || slot === undefined || !slot.ready) return null
    return slot.surface
  }

  /**
   * Picks mip for live zoom (prefer covering mip with smallest zoom ≥ live).
   *
   * @param liveZoom Zoom
   */
  const mipIndexForZoom = (liveZoom: number): number => {
    const z = Math.max(1e-6, liveZoom)
    let best = 0
    for (let index = 0; index < mips.length; index += 1) {
      if (mips[index]!.zoom + 1e-9 >= z) best = index
    }
    // If live zoom is higher than every mip, use the sharpest (index 0).
    if (z > mips[0]!.zoom) return 0
    // Prefer the tightest covering mip (last with zoom >= z when mips are descending).
    for (let index = mips.length - 1; index >= 0; index -= 1) {
      if (mips[index]!.zoom + 1e-9 >= z) return index
    }
    return best
  }

  /**
   * Best ready surface for frame + zoom.
   *
   * @param frameIndex Frame
   * @param liveZoom Zoom
   */
  const getFrame = (frameIndex: number, liveZoom: number): OffscreenSurface | null => {
    const preferred = mipIndexForZoom(liveZoom)
    const exact = getFrameMip(frameIndex, preferred)
    if (exact !== null) return exact
    // Prefer sharper (lower index) then softer.
    for (let index = preferred - 1; index >= 0; index -= 1) {
      const hit = getFrameMip(frameIndex, index)
      if (hit !== null) return hit
    }
    for (let index = preferred + 1; index < mips.length; index += 1) {
      const hit = getFrameMip(frameIndex, index)
      if (hit !== null) return hit
    }
    return null
  }

  /**
   * Borrows / allocates a surface for painting.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  const beginProduce = (frameIndex: number, mipIndex: number): OffscreenSurface | null => {
    const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
    const mip = Math.max(0, Math.min(mips.length - 1, Math.floor(mipIndex)))
    const key = slotKey(clamped, mip)
    const existing = indexByKey.get(key)
    if (existing !== undefined) {
      const slot = slots[existing]
      if (slot !== null && slot !== undefined) {
        slot.ready = false
        removeFromOrder(key)
        order.push(key)
        return slot.surface
      }
    }
    if (bytesEstimate() >= bytesBudget) {
      while (order.length > 0 && bytesEstimate() >= bytesBudget) {
        const victimKey = order[0]!
        if (victimKey === key) break
        const victimSlot = indexByKey.get(victimKey)
        if (victimSlot === undefined) {
          order.shift()
          continue
        }
        vacate(victimSlot, victimKey)
      }
    }
    const allocated = allocSlot(key, mip)
    if (allocated === null) return null
    let surface = allocated.surface
    const size = surfaceSizeOf(mip)
    if (
      surface === null
      || surface.width !== size.width
      || surface.height !== size.height
    ) {
      surface = createSurface(size.width, size.height)
      if (surface === null) return null
    }
    slots[allocated.slotIndex] = {
      frameIndex: clamped,
      mipIndex: mip,
      surface,
      ready: false,
    }
    indexByKey.set(key, allocated.slotIndex)
    removeFromOrder(key)
    order.push(key)
    return surface
  }

  /**
   * Marks a produced frame+mip ready.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   */
  const commitFrame = (frameIndex: number, mipIndex: number): void => {
    const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
    const mip = Math.max(0, Math.min(mips.length - 1, Math.floor(mipIndex)))
    const slotIndex = indexByKey.get(slotKey(clamped, mip))
    if (slotIndex === undefined) return
    const slot = slots[slotIndex]
    if (slot === null || slot === undefined) return
    slot.ready = true
  }

  /**
   * Imports a decoded bitmap into a ready slot.
   *
   * @param frameIndex Frame
   * @param mipIndex Mip
   * @param source Bitmap
   */
  const importReady = (
    frameIndex: number,
    mipIndex: number,
    source: CanvasImageSource,
  ): boolean => {
    const surface = beginProduce(frameIndex, mipIndex)
    if (surface === null) return false
    const context = surface.getContext('2d')
    if (context === null) return false
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, surface.width, surface.height)
    context.drawImage(source, 0, 0, surface.width, surface.height)
    commitFrame(frameIndex, mipIndex)
    return true
  }

  return {
    bounds,
    frameCount,
    mips,
    worldWidth,
    worldHeight,
    frameIndexOf,
    progressOf,
    mipsForProgress,
    getFrame,
    getFrameMip,
    mipIndexForZoom,
    surfaceSizeOf,
    beginProduce,
    commitFrame,
    releaseThrough: (frameIndex) => {
      const clamped = Math.max(0, Math.min(frameCount - 1, Math.floor(frameIndex)))
      const stale: string[] = []
      for (const [key, slotIndex] of indexByKey) {
        const slot = slots[slotIndex]
        if (slot !== null && slot !== undefined && slot.frameIndex <= clamped) stale.push(key)
      }
      for (const key of stale) {
        const slotIndex = indexByKey.get(key)
        if (slotIndex === undefined) continue
        vacate(slotIndex, key)
      }
    },
    clear: () => {
      for (let slot = 0; slot < poolCap; slot += 1) {
        const entry = slots[slot]
        if (entry !== null) recycle(entry.mipIndex, entry.surface)
        slots[slot] = null
      }
      indexByKey.clear()
      order.length = 0
    },
    importReady,
    readyCount: () => {
      let count = 0
      for (const slot of slots) {
        if (slot !== null && slot.ready) count += 1
      }
      return count
    },
    bytesEstimate,
    bytesBudget,
    producePlan: (playheadFrame, minAhead, maxItems = 32) => {
      const head = playheadFrame < 0
        ? -1
        : Math.max(0, Math.min(frameCount - 1, Math.floor(playheadFrame)))
      const ahead = Math.max(0, Math.floor(minAhead))
      const wanted: Array<{ frameIndex: number; mipIndex: number }> = []
      const start = head < 0 ? 0 : head
      const end = head < 0
        ? frameCount - 1
        : Math.min(frameCount - 1, head + ahead)
      for (let frame = start; frame <= end; frame += 1) {
        if (head >= 0 && frame === head && getFrame(frame, mips[0]!.zoom) !== null) {
          // Playhead already has some mip; still fill ahead.
        }
        const progress = progressOf(frame)
        for (const mipIndex of mipsForProgress(progress)) {
          if (getFrameMip(frame, mipIndex) !== null) continue
          wanted.push({ frameIndex: frame, mipIndex })
          if (wanted.length >= maxItems) return wanted
        }
      }
      return wanted
    },
  }
}
