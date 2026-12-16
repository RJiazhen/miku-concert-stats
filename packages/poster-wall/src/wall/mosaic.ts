/**
 * The mosaic: the fixed portrait the wall can fly into.
 *
 * This module is the whole runtime side of the feature, and it is deliberately framework-free like
 * the rest of `src/wall/`. The build decided the arrangement and rendered it (see
 * `scripts/mosaic.ts` and `scripts/portrait-assets.ts`), so everything here is geometry and blits:
 *
 * - `buildMosaic` turns the generated plan into world rectangles centred on the world origin;
 * - `mosaicFitFor` solves the camera framing that shows the whole portrait at a fixed share of
 *   the viewport, so the pull-back always lands in the same place;
 * - `paintPortrait` blits the prerendered image — one `drawImage` for the whole portrait;
 * - `paintMosaicBlocks` paints blocks individually, for when the visitor has zoomed past what the
 *   image can resolve;
 * - `hitTestBlock` resolves a click or hover to a block geometrically, so neither mode needs draw
 *   records.
 *
 * The posters that visibly travel all live inside the recorded entrance (`scripts/portrait-flight.ts`),
 * which is why nothing here paints a flight.
 *
 * Blocks abut with no gaps and no corner radius, and nothing is painted over the artwork.
 */

import {
  MAX_ZOOM,
  MAX_CANVAS_PIXEL_RATIO,
  MOSAIC_FIT,
  MOSAIC_WORLD_HEIGHT,
  PORTRAIT_IMAGE_EXIT_ZOOM,
  PORTRAIT_IMAGE_MAX_ZOOM,
  PORTRAIT_TILE_EXIT_ZOOM,
  PORTRAIT_TILE_MAX_ZOOM,
  POSTER_FILL,
} from './config'
import type { PosterImages } from './images'
import { resizeImage } from './resize'
import type {
  DrawnPoster,
  Mosaic,
  MosaicBlock,
  MosaicSource,
  Point,
  Poster,
  PortraitTileSource,
  ViewportSize,
} from './types'

/** A frame that blits the prerendered portrait. */
export type PortraitScene = {
  context: CanvasRenderingContext2D
  backing: { width: number; height: number }
  viewport: ViewportSize
  mosaic: Mosaic
  zoom: number
  pan: Point
  /** The decoded portrait image, or null while it downloads. */
  image: CanvasImageSource | null
  /** Block to leave as a hole because it is flying into the dialog, or null. */
  lifted: MosaicBlock | null
  /** Opacity of this pass, used by the crossfade from the entrance animation. */
  alpha: number
}

/** Maximum backing-store height of a poster in the fixed-height portrait bands. */
export const blockTextureHeight = (mosaic: Mosaic): number =>
  Math.ceil((mosaic.blocks[0]?.height ?? 0) * MAX_ZOOM * MAX_CANVAS_PIXEL_RATIO)

/** A frame that paints blocks individually (the zoomed-in mode). */
export type MosaicBlockScene = {
  context: CanvasRenderingContext2D
  backing: { width: number; height: number }
  viewport: ViewportSize
  mosaic: Mosaic
  zoom: number
  pan: Point
  images: PosterImages
  artwork?: ReadonlyMap<string, CanvasImageSource>
  liftedKey: string | null
}

/** Key of one portrait block, so the dialog can hide the block it lifted. */
export const mosaicBlockKey = (block: MosaicBlock): string =>
  `mosaic:${block.index}:${block.top}:${block.left}`

/**
 * Resolves the generated plan into world rectangles centred on the world origin.
 *
 * The plan and the poster table are produced by the same build, so an id that does not resolve
 * means the two outputs were mixed. Those blocks are skipped rather than crashing the page, and the
 * console says so in development.
 *
 * Blocks are stored band-major with only a poster index and a left edge; the width is derived from
 * the poster's aspect and the band's height, which is what keeps the shipped plan small.
 *
 * @param source The plan the build wrote (`virtual:mosaic`).
 * @param posters Every poster, keyed by id.
 */
export const buildMosaic = (source: MosaicSource, posters: readonly Poster[]): Mosaic => {
  const byId = new Map(posters.map((poster) => [poster.id, poster]))
  const height = MOSAIC_WORLD_HEIGHT
  // The plan is in target pixels, so one scale factor turns it into world units.
  const scale = height / Math.max(1, source.size[1])
  const width = source.size[0] * scale
  const blocks: MosaicBlock[] = []
  const missing = new Set<string>()

  for (const band of source.bands) {
    const blockHeight = band.height * scale
    const top = band.top * scale - height / 2
    for (const [index, left] of band.blocks) {
      const entry = source.posters[index]
      const poster = entry === undefined ? undefined : byId.get(entry.id)
      if (entry === undefined || poster === undefined) {
        missing.add(entry?.id ?? String(index))
        continue
      }
      blocks.push({
        index,
        left,
        top: band.top,
        poster,
        fill: entry.fill,
        x: left * scale - width / 2,
        y: top,
        width: band.height * entry.aspect * scale,
        height: blockHeight,
      })
    }
  }

  if (missing.size > 0) {
    console.warn(`mosaic: no poster for ${[...missing].join(', ')} — regenerate the mosaic module`)
  }

  return { width, height, blocks }
}

/**
 * Solves the camera framing that shows the whole portrait at a fixed share of the viewport.
 *
 * The share is fixed rather than proportional to the current zoom: pressing the button must always
 * end with the portrait at the same size, whatever the visitor had zoomed to first.
 */
export const mosaicFitFor = (viewport: ViewportSize, mosaic: Mosaic): { zoom: number; pan: Point } => {
  const zoom = Math.min(
    (viewport.height * MOSAIC_FIT.height) / Math.max(1, mosaic.height),
    (viewport.width * MOSAIC_FIT.width) / Math.max(1, mosaic.width),
  )
  // A degenerate viewport (hidden tab, zero-size container) must not ask for a zero zoom.
  return { zoom: Math.max(0.001, zoom), pan: { x: 0, y: 0 } }
}

/** Which source paints the settled portrait. */
export type PortraitTier = 'image' | 'tiles' | 'blocks'

/**
 * Chooses the portrait's painter for this zoom.
 *
 * Three sources, each cheaper than the one above it at the zoom where it takes over:
 *
 * - **image**: the whole portrait in one blit. Sharp while it is downscaled, so it serves the wide
 *   framing where a settled frame costs a tenth of a millisecond.
 * - **tiles**: the same portrait at higher resolution, cut into a grid. Only the tiles under the
 *   viewport are drawn *and downloaded*, so a zoomed view stays sharp at the cost of a couple of
 *   `drawImage` calls.
 * - **blocks**: the artwork itself, painted block by block. Its cost grows with the number of
 *   visible blocks, which is why it is only worth it at high zoom — where a couple of thousand
 *   blocks cover the screen — and why it is the tier that stays sharp at the maximum zoom.
 *
 * @param zoom Eased zoom.
 * @param current The tier in use, so each boundary can have its own hysteresis.
 */
export const portraitTierFor = (zoom: number, current: PortraitTier): PortraitTier => {
  if (current === 'image') {
    // Leaving the image: switch as soon as it stops being comfortably downscaled.
    return zoom > PORTRAIT_IMAGE_MAX_ZOOM ? 'tiles' : 'image'
  }
  if (current === 'tiles') {
    // Both neighbours are reachable from here, so both boundaries use their own threshold.
    if (zoom > PORTRAIT_TILE_MAX_ZOOM) return 'blocks'
    return zoom < PORTRAIT_IMAGE_EXIT_ZOOM ? 'image' : 'tiles'
  }
  return zoom < PORTRAIT_TILE_EXIT_ZOOM ? 'tiles' : 'blocks'
}

/**
 * Whether the whole-portrait image is the right source at this zoom.
 *
 * Kept for the tests and for the export path, which always uses the image.
 */
export const portraitImageSuits = (zoom: number, currentlyImage: boolean): boolean =>
  currentlyImage ? zoom <= PORTRAIT_IMAGE_MAX_ZOOM : zoom < PORTRAIT_IMAGE_EXIT_ZOOM

/** World rectangle of the whole portrait. */
const portraitBox = (mosaic: Mosaic): { x: number; y: number; width: number; height: number } => ({
  x: -mosaic.width / 2,
  y: -mosaic.height / 2,
  width: mosaic.width,
  height: mosaic.height,
})

/**
 * Blits the prerendered portrait.
 *
 * A settled portrait is ~11 000 blocks; painting them all measured 12–23 ms per frame, while the
 * same picture blitted from file costs one `drawImage`. The lift hole is punched with
 * `destination-out` rather than re-rendering, because at this zoom the portrait is the only thing
 * on the canvas — so clearing the block leaves exactly the transparent gap the flying copy fills.
 */
export const paintPortrait = (scene: PortraitScene): void => {
  const { context, backing, viewport, mosaic, zoom, pan, image, lifted, alpha } = scene
  const pixelRatio = backing.width / Math.max(1, viewport.width)
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, viewport.width, viewport.height)
  if (image === null || alpha <= 0.004) return

  const box = portraitBox(mosaic)
  context.save()
  if (alpha < 0.996) context.globalAlpha = alpha
  context.translate(viewport.width / 2 + pan.x * zoom, viewport.height / 2 + pan.y * zoom)
  context.scale(zoom, zoom)
  context.imageSmoothingEnabled = true
  // Upscaling only happens near the switch to blocks, where a slightly softer filter is fine.
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, box.x, box.y, box.width, box.height)

  if (lifted !== null) {
    context.globalAlpha = 1
    context.globalCompositeOperation = 'destination-out'
    context.fillStyle = '#000'
    context.fillRect(lifted.x, lifted.y, lifted.width, lifted.height)
  }
  context.restore()
}

/** Paints one block: the artwork exactly as it is. */
const paintBlock = (
  context: CanvasRenderingContext2D,
  block: MosaicBlock,
  image: CanvasImageSource | null,
): void => {
  if (image === null) {
    // Still decoding: fill with the artwork's own average so the portrait is never a hole.
    const [r, g, b] = block.fill
    context.fillStyle = r === 0 && g === 0 && b === 0 ? POSTER_FILL : `rgb(${r}, ${g}, ${b})`
    context.fillRect(block.x, block.y, block.width, block.height)
    return
  }
  // The entire poster fills the block. No per-poster clipping or state changes.
  context.drawImage(image, block.x, block.y, block.width, block.height)
}

/**
 * Lazily loaded detail tiles.
 *
 * A tile is fetched the first time the view needs it and kept afterwards, so exploring one part of
 * the portrait costs a couple of files rather than the whole high-resolution portrait. Loading is
 * started a little before a tile is fully visible (see `paintPortraitTiles`), which is what stops a
 * pan from showing an empty band for a frame or two.
 */
export class PortraitDetail {
  private readonly cache = new Map<string, ImageBitmap | HTMLImageElement | null>()

  /** @param onReady Called when a tile finishes decoding, so the wall can repaint. */
  constructor(private readonly onReady: () => void) {}

  /** Share the serialized bitmap decoder so only one full tile decodes at a time. */
  imageFor(tile: PortraitTileSource): ImageBitmap | HTMLImageElement | null {
    if (!this.cache.has(tile.url)) {
      this.cache.set(tile.url, null)
      void this.load(tile)
    }
    return this.cache.get(tile.url) ?? null
  }

  /** Keep the full portrait in place on failure or while a tile is downloading. */
  private async load(tile: PortraitTileSource): Promise<void> {
    let image: ImageBitmap | HTMLImageElement
    try {
      image = await resizeImage(tile.url, { maxEdge: Math.max(tile.width, tile.height) })
    } catch {
      if (!this.cache.has(tile.url)) return
      image = new Image()
      image.decoding = 'async'
      image.src = tile.url
      try {
        await image.decode()
      } catch {
        return
      }
    }
    if (!this.cache.has(tile.url)) {
      if ('close' in image) image.close()
      return
    }
    this.cache.set(tile.url, image)
    this.onReady()
  }

  /** Release the decoded pixels when the host is removed. */
  destroy(): void {
    for (const image of this.cache.values()) {
      if (image && 'close' in image) image.close()
    }
    this.cache.clear()
  }

  /** How many tiles have been requested, for the dev readout. */
  get requested(): number {
    return this.cache.size
  }
}

/** A frame that blits the detail tiles. */
export type PortraitTileScene = {
  context: CanvasRenderingContext2D
  backing: { width: number; height: number }
  viewport: ViewportSize
  mosaic: Mosaic
  /** Full-resolution level size and the tiles covering it. */
  level: { width: number; height: number; tiles: readonly PortraitTileSource[] }
  zoom: number
  pan: Point
  detail: PortraitDetail
  /** Block to leave as a hole because it is flying into the dialog, or null. */
  lifted: MosaicBlock | null
  /** Opacity of this pass, used by the crossfade from the flight animation. */
  alpha: number
  /** Full portrait for pending or unavailable detail tiles. */
  fallback: HTMLImageElement | ImageBitmap
}

/**
 * Blits the detail tiles that cover the viewport.
 *
 * This is the middle tier, and the reason the portrait does not stutter when the visitor zooms in:
 * the whole portrait is never redrawn. A tile is drawn with its own source rectangle, so a tile
 * that is only partly on screen still costs one `drawImage` of the visible part. Tiles just outside
 * the viewport are requested early, so panning reveals pixels instead of holes.
 */
export const paintPortraitTiles = (scene: PortraitTileScene): void => {
  const {
    context, backing, viewport, mosaic, level, zoom, pan, detail, lifted, alpha, fallback,
  } = scene
  const pixelRatio = backing.width / Math.max(1, viewport.width)
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, viewport.width, viewport.height)
  if (alpha <= 0.004) return

  // World units per level pixel, so a tile's rectangle can be placed in the world.
  const scale = mosaic.width / Math.max(1, level.width)
  const halfWorldWidth = viewport.width / (2 * zoom)
  const halfWorldHeight = viewport.height / (2 * zoom)
  const left = -pan.x - halfWorldWidth
  const right = -pan.x + halfWorldWidth
  const top = -pan.y - halfWorldHeight
  const bottom = -pan.y + halfWorldHeight
  // Prefetch near a viewport edge in world units. Each decoded tile costs about 66 MiB.
  const margin = Math.min(halfWorldWidth, halfWorldHeight) / 4

  context.save()
  if (alpha < 0.996) context.globalAlpha = alpha
  context.translate(viewport.width / 2 + pan.x * zoom, viewport.height / 2 + pan.y * zoom)
  context.scale(zoom, zoom)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'

  // While a tile decodes, sample the corresponding region of the full portrait.
  // Redrawing individual posters here costs thousands of blits per frame.
  const sourceWidth = 'naturalWidth' in fallback ? fallback.naturalWidth : fallback.width
  const sourceHeight = 'naturalHeight' in fallback ? fallback.naturalHeight : fallback.height
  for (const tile of level.tiles) {
    const x = tile.x * scale - mosaic.width / 2
    const y = tile.y * scale - mosaic.height / 2
    const width = tile.width * scale
    const height = tile.height * scale
    if (x + width < left - margin || x > right + margin) continue
    if (y + height < top - margin || y > bottom + margin) continue
    const image = detail.imageFor(tile)
    // Visible tiles are drawn; the margin tiles are only requested, which is the point of the loop.
    if (x + width < left || x > right || y + height < top || y > bottom) continue
    const sx = Math.max(0, (left - x) / width)
    const sy = Math.max(0, (top - y) / height)
    const sw = Math.min(1, (right - x) / width) - sx
    const sh = Math.min(1, (bottom - y) / height) - sy
    if (sw <= 0 || sh <= 0) continue
    const srcX = tile.x + sx * tile.width
    const srcY = tile.y + sy * tile.height
    context.drawImage(
      image ?? fallback,
      image ? sx * tile.width : srcX * sourceWidth / level.width,
      image ? sy * tile.height : srcY * sourceHeight / level.height,
      image ? sw * tile.width : sw * tile.width * sourceWidth / level.width,
      image ? sh * tile.height : sh * tile.height * sourceHeight / level.height,
      x + sx * width, y + sy * height, sw * width, sh * height,
    )
  }

  if (lifted !== null) {
    context.globalAlpha = 1
    context.globalCompositeOperation = 'destination-out'
    context.fillStyle = '#000'
    context.fillRect(lifted.x, lifted.y, lifted.width, lifted.height)
  }
  context.restore()
}

/**
 * Paints the portrait block by block, for the zoomed-in mode.
 *
 * Only blocks whose rectangle overlaps the viewport are visited, which at these zooms is a few
 * hundred to a few thousand — the image is used everywhere else, precisely because this costs more.
 *
 * @returns How many blocks were painted, for the dev frame readout.
 */
export const paintMosaicBlocks = (scene: MosaicBlockScene): number => {
  const { context, backing, viewport, mosaic, zoom, pan, images, liftedKey } = scene
  const pixelRatio = backing.width / Math.max(1, viewport.width)
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, viewport.width, viewport.height)

  const halfWorldWidth = viewport.width / (2 * zoom)
  const halfWorldHeight = viewport.height / (2 * zoom)
  const leftLimit = -pan.x - halfWorldWidth
  const rightLimit = -pan.x + halfWorldWidth
  const topLimit = -pan.y - halfWorldHeight
  const bottomLimit = -pan.y + halfWorldHeight

  context.save()
  context.translate(viewport.width / 2 + pan.x * zoom, viewport.height / 2 + pan.y * zoom)
  context.scale(zoom, zoom)
  context.imageSmoothingEnabled = true
  const painted = paintVisibleBlocks(context, mosaic, images, liftedKey, leftLimit, rightLimit, topLimit, bottomLimit, scene.artwork)
  context.restore()
  return painted
}

/** Find the first intersecting band in the vertically ordered portrait. */
const firstVisibleBlock = (blocks: MosaicBlock[], top: number): number => {
  let low = 0
  let high = blocks.length
  while (low < high) {
    const mid = (low + high) >>> 1
    const block = blocks[mid]!
    if (block.y + block.height < top) low = mid + 1
    else high = mid
  }
  return low
}

/** Paint decoded artwork in world space for the block tier. */
const paintVisibleBlocks = (
  context: CanvasRenderingContext2D, mosaic: Mosaic, images: PosterImages, liftedKey: string | null,
  left: number, right: number, top: number, bottom: number,
  artwork?: ReadonlyMap<string, CanvasImageSource>,
): number => {
  let painted = 0
  for (let i = firstVisibleBlock(mosaic.blocks, top); i < mosaic.blocks.length; i++) {
    const block = mosaic.blocks[i]!
    if (block.y > bottom) break
    if (block.y + block.height < top || block.x + block.width < left || block.x > right) continue
    if (liftedKey !== null && mosaicBlockKey(block) === liftedKey) continue
    paintBlock(context, block, artwork?.get(block.poster.id) ?? images.imageFor(block.poster))
    painted += 1
  }
  return painted
}

/**
 * Finds the block under a client point, by geometry.
 *
 * Both modes need this and neither has draw records to reuse: the image mode paints nothing per
 * block, and the block mode would have to keep thousands of records alive. Comparing the point
 * against the plan's rectangles is a single pass over ~11 000 cheap comparisons, and it only runs
 * on a pointer move or a click. Later blocks win, matching the paint order.
 *
 * @param point Client coordinates.
 * @param mosaic The resolved plan.
 * @param zoom Painted zoom.
 * @param pan Painted pan.
 * @param viewport CSS size of the canvas.
 */
export const hitTestBlock = (
  point: Point,
  mosaic: Mosaic,
  zoom: number,
  pan: Point,
  viewport: ViewportSize,
): MosaicBlock | null => {
  // Client point → world point, the inverse of the painter's transform.
  const worldX = (point.x - viewport.width / 2) / zoom - pan.x
  const worldY = (point.y - viewport.height / 2) / zoom - pan.y
  let hit: MosaicBlock | null = null
  for (let index = firstVisibleBlock(mosaic.blocks, worldY); index < mosaic.blocks.length; index++) {
    const block = mosaic.blocks[index]!
    if (block.y > worldY) break
    if (worldX < block.x || worldX > block.x + block.width) continue
    if (worldY < block.y || worldY > block.y + block.height) continue
    hit = block
  }
  return hit
}

/**
 * Turns a block into the record the dialog's flight expects.
 *
 * The dialog lays out its copy from a `DrawnPoster`, so a geometric hit has to be expressed the
 * same way: screen centre, screen size, no rotation, no corner radius (blocks abut).
 */
export const blockToDrawn = (
  block: MosaicBlock,
  zoom: number,
  pan: Point,
  viewport: ViewportSize,
): DrawnPoster => ({
  poster: block.poster,
  row: -1,
  key: mosaicBlockKey(block),
  centerX: viewport.width / 2 + (pan.x + block.x + block.width / 2) * zoom,
  centerY: viewport.height / 2 + (pan.y + block.y + block.height / 2) * zoom,
  width: block.width * zoom,
  height: block.height * zoom,
  angle: 0,
  radius: 0,
})


