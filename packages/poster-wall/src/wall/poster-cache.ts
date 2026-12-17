/**
 * Offscreen raster cache for wall posters and whole rows.
 *
 * Each poster is baked once into a rounded cell at a fixed high density, and a row's period
 * is composed from those cells when the strip stays inside a memory budget. Later frames
 * blit those bitmaps instead of clipping and resampling the decoded source again.
 *
 * The bake density does not follow zoom, so a gesture only changes the blit scale.
 */

import { POSTER_RADIUS } from './config'
import type { PosterImages } from './images'
import { createOffscreenCanvas, type OffscreenSurface } from './offscreen'
import type { Row, RowPoster } from './types'

/** Let the moving backdrop tint both loading slots and the space under a lifted poster. */
export const paintWallSlot = (
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = POSTER_RADIUS,
): void => {
  context.beginPath()
  context.roundRect(x, y, width, height, radius)
  context.fillStyle = '#dcfaff26'
  context.fill()
}

/** Pixel height of one baked cell. High enough that max zoom still downsamples. */
const CELL_BAKE_HEIGHT = 640

/** Largest strip the cache will allocate, in pixels. */
const MAX_STRIP_PIXELS = 4_000_000

/** Largest strip edge, matching a conservative canvas limit. */
const MAX_STRIP_EDGE = 8192

type CellEntry = {
  surface: OffscreenSurface
}

type StripEntry = {
  surface: OffscreenSurface
  /** True when every poster in the row had decoded pixels at bake time. */
  complete: boolean
  /** Poster ids in this row, so a layout rebuild cannot reuse another sequence. */
  key: string
  /** Poster ids already painted into this strip. */
  drawn: Set<string>
}

/** Bound queued GPU work even when canvas commands return before rasterization. */
const MAX_BAKES_PER_FRAME = 6
let bakeDeadline = 0
let bakedThisFrame = 0
let estimatedBakeMs = 0.5
let deferredBake = false

/**
 * Reports whether a decoded poster is still waiting for a later frame to bake it.
 */
export const posterCacheNeedsFrame = (): boolean => deferredBake

const cells = new Map<string, CellEntry>()
const strips = new Map<number, StripEntry>()
let cachedRowHeight = Number.NaN
let cachedVersion = -1

/**
 * Drops cached rasters when the row height changes, or when a decode may have replaced
 * a placeholder cell with real artwork.
 *
 * @param rowHeight Current wall row height in world units
 * @param version `PosterImages.version`
 * @param deadline Cutoff in performance.now() time. Synchronous repaints only bake one cell.
 */
export const preparePosterCache = (rowHeight: number, version: number, deadline = 0): void => {
  bakeDeadline = deadline
  bakedThisFrame = 0
  deferredBake = false
  if (rowHeight !== cachedRowHeight) {
    cells.clear()
    strips.clear()
    cachedRowHeight = rowHeight
    cachedVersion = version
    return
  }
  // Incomplete strips stay in place. Newly decoded posters are patched into them,
  // so a decode does not rebuild every loading row on the scroll frame.
  if (version !== cachedVersion) cachedVersion = version
}

/**
 * Returns a baked cell for one poster, creating it when the artwork is decoded.
 *
 * @param poster Artwork and cell width
 * @param rowHeight Wall row height in world units
 * @param images Decode cache
 */
export const cachedPosterCell = (
  poster: RowPoster,
  rowHeight: number,
  images: PosterImages,
): OffscreenSurface | null => {
  const existing = cells.get(poster.id)
  if (existing !== undefined) return existing.surface
  const image = images.imageFor(poster)
  if (image === null) return null
  // Always allow one cell so slow frames cannot starve the cache.
  const start = performance.now()
  if (bakedThisFrame >= MAX_BAKES_PER_FRAME || (bakedThisFrame > 0 && start + estimatedBakeMs >= bakeDeadline)) {
    deferredBake = true
    return null
  }
  bakedThisFrame += 1
  const height = CELL_BAKE_HEIGHT
  const width = Math.max(1, Math.round(height * (poster.width / Math.max(1, rowHeight))))
  const surface = createOffscreenCanvas(width, height)
  if (surface === null) return null
  const context = surface.getContext('2d')
  if (context === null) return null
  const radius = POSTER_RADIUS * (height / Math.max(1, rowHeight))
  context.clearRect(0, 0, width, height)
  context.beginPath()
  context.roundRect(0, 0, width, height, radius)
  context.clip()
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  cells.set(poster.id, { surface })
  estimatedBakeMs = 0.75 * estimatedBakeMs + 0.25 * (performance.now() - start)
  return surface
}

/**
 * Returns a baked period strip for one row, or null when the strip would be too large
 * or a cell cannot be baked yet.
 *
 * @param row Row whose posters form one horizontal period
 * @param rowHeight Wall row height in world units
 * @param images Decode cache
 */
export const cachedRowStrip = (
  row: Row,
  rowHeight: number,
  images: PosterImages,
): OffscreenSurface | null => {
  const key = row.posters.map((poster) => poster.id).join(',')
  const existing = strips.get(row.index)
  if (existing !== undefined && existing.key === key && existing.complete) return existing.surface

  const scale = CELL_BAKE_HEIGHT / Math.max(1, rowHeight)
  const stripWidth = Math.max(1, Math.ceil(row.period * scale))
  const stripHeight = CELL_BAKE_HEIGHT
  if (
    stripWidth > MAX_STRIP_EDGE
    || stripHeight > MAX_STRIP_EDGE
    || stripWidth * stripHeight > MAX_STRIP_PIXELS
  ) {
    return null
  }

  if (existing !== undefined && existing.key === key && !existing.complete) {
    const context = existing.surface.getContext('2d')
    if (context === null) return existing.surface
    let complete = row.posters.length > 0
    for (const poster of row.posters) {
      if (existing.drawn.has(poster.id)) continue
      const cell = cachedPosterCell(poster, rowHeight, images)
      if (cell === null) {
        complete = false
        continue
      }
      context.drawImage(
        cell as CanvasImageSource,
        poster.x * scale,
        0,
        poster.width * scale,
        stripHeight,
      )
      existing.drawn.add(poster.id)
    }
    existing.complete = complete
    return existing.surface
  }

  let complete = row.posters.length > 0
  const baked: Array<OffscreenSurface | null> = []
  for (const poster of row.posters) {
    const cell = cachedPosterCell(poster, rowHeight, images)
    baked.push(cell)
    if (cell === null) complete = false
  }

  const surface = createOffscreenCanvas(stripWidth, stripHeight)
  if (surface === null) return null
  const context = surface.getContext('2d')
  if (context === null) return null
  context.clearRect(0, 0, stripWidth, stripHeight)
  const drawn = new Set<string>()
  for (let index = 0; index < row.posters.length; index += 1) {
    const poster = row.posters[index]!
    const cell = baked[index]
    const x = poster.x * scale
    const width = poster.width * scale
    if (cell !== null && cell !== undefined) {
      context.drawImage(cell as CanvasImageSource, x, 0, width, stripHeight)
      drawn.add(poster.id)
      continue
    }
    paintWallSlot(context, x, 0, width, stripHeight, POSTER_RADIUS * scale)
  }
  strips.set(row.index, { surface, complete, key, drawn })
  return surface
}

/**
 * Paints one cached cell, or a rounded placeholder while its artwork is still decoding.
 *
 * @param context Destination already in row-local world space
 * @param poster Cell to paint
 * @param x Left edge in world units
 * @param y Top edge in world units
 * @param width Cell width in world units
 * @param height Cell height in world units
 * @param rowHeight Wall row height, used when the cell has not been baked yet
 * @param images Decode cache
 */
export const blitCachedPoster = (
  context: CanvasRenderingContext2D,
  poster: RowPoster,
  x: number,
  y: number,
  width: number,
  height: number,
  rowHeight: number,
  images: PosterImages,
): void => {
  const cell = cachedPosterCell(poster, rowHeight, images)
  if (cell === null) {
    paintWallSlot(context, x, y, width, height)
    return
  }
  context.drawImage(cell as CanvasImageSource, x, y, width, height)
}

/**
 * Blits one period of a row, using the strip when it exists and cells otherwise.
 *
 * @param context Destination in row-local world space
 * @param row Source row
 * @param copyStart World x of this period
 * @param rowHeight Wall row height
 * @param images Decode cache
 * @param skip Returns true when a cell must stay empty
 */
export const blitCachedRowCopy = (
  context: CanvasRenderingContext2D,
  row: Row,
  copyStart: number,
  rowHeight: number,
  images: PosterImages,
  skip: (poster: RowPoster) => boolean,
): void => {
  let holed = false
  for (const poster of row.posters) {
    if (skip(poster)) {
      holed = true
      break
    }
  }
  const strip = holed ? null : cachedRowStrip(row, rowHeight, images)
  if (strip !== null) {
    context.drawImage(strip as CanvasImageSource, copyStart, -rowHeight / 2, row.period, rowHeight)
    return
  }
  for (const poster of row.posters) {
    if (skip(poster)) continue
    blitCachedPoster(
      context,
      poster,
      copyStart + poster.x,
      -rowHeight / 2,
      poster.width,
      rowHeight,
      rowHeight,
      images,
    )
  }
}
