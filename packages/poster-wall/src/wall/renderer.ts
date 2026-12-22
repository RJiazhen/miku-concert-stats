/**
 * The renderer: one function that paints one frame of the infinite wall.
 *
 * ### How the wall is finite but looks infinite
 * Each row's posters repeat every `period` world units, and the stack of rows repeats every
 * `stackPeriod`. So a painted copy is addressed by two integers — which vertical tile and
 * which horizontal copy — and the painter only visits the tiles/copies whose bounds overlap
 * the viewport. That is why zooming out costs more work but never creates DOM nodes.
 *
 * ### Cached cells and row strips
 * Each poster is baked once into an offscreen cell at a fixed density, and a row period is
 * composed into a strip when that strip fits the memory budget. Later frames blit those
 * bitmaps. Zoom only changes the blit scale, so the wall never rebakes or switches paint
 * modes in the middle of a gesture.
 *
 * ### What it returns
 * The painted copies, newest last, so the click hit-test can match exactly what is on screen,
 * plus counters the dev build writes onto the canvas for the performance suite.
 */

import { POSTER_FILL, POSTER_RADIUS, ROW_GAP } from './config'
import { hitTest, overlapsViewport, wrap } from './geometry'
import type { PosterImages } from './images'
import {
  DEFAULT_LOD_CONFIG,
  lodPaintPlanOf,
  type LodConfig,
  type LodPaintPlan,
} from './lod'
import { blitCachedRowCopy, paintWallSlot, preparePosterCache } from './poster-cache'
import { cornersVisibleAt, paintTitle, smoothingQualityFor } from './paint'
import type { DrawnPoster, Point, Poster, Row, ViewportSize } from './types'

/** Everything one frame depends on. */
type Scene = {
  /** Optional cutoff for extra cell bakes during a scrolling frame. */
  bakeDeadline?: number
  context: CanvasRenderingContext2D
  /** Canvas backing size, so the painter can derive the ratio it was configured with. */
  backing: { width: number; height: number }
  viewport: ViewportSize
  rows: readonly Row[]
  rowHeight: number
  /** World height of one full row stack. */
  stackPeriod: number
  /** Eased zoom (not the target). */
  zoom: number
  pan: Point
  tiltDegrees: number
  /** Per-row horizontal travel accumulated by the animation loop. */
  rowTravel: ReadonlyMap<number, number>
  images: PosterImages
  /** Pointer position for the title overlay, or null when the pointer left the wall. */
  hover: Point | null
  /** Key of the cell hidden because it is flying into the dialog, or null. */
  liftedKey: string | null
  /** Cells hidden because their poster is currently flying to or from the mosaic. */
  hiddenKeys?: ReadonlySet<string>
  /** Paint over the existing pixels instead of clearing (the mosaic flight composes layers). */
  clear?: boolean
  /** Opacity of the whole wall pass, so it can fade while the posters fly away. */
  alpha?: number
  /** Localized tour label painted into the hover overlay. */
  labelFor: (poster: Poster) => string
  /** Use dark text on a light fade, matching the site's light theme. */
  lightTitle?: boolean
}

/** What one frame produced. */
type PaintResult = {
  /** Reused record array; only the first `drawnCount` entries belong to this frame. */
  drawn: DrawnPoster[]
  /** Copies actually painted inside the viewport. */
  drawnCount: number
  /**
   * Copy under the pointer, found while painting. Returned so the wall does not hit-test the
   * same frame a second time for the cursor and for clicks.
   */
  hovered: DrawnPoster | null
}

/** Reused across frames so a 60 fps loop does not allocate one record per copy. */
const recorded: DrawnPoster[] = []

/**
 * Paints one frame and returns the copies that landed inside the viewport.
 *
 * The canvas transform is set to `pixelRatio` so every coordinate below is in CSS pixels;
 * the caller is responsible for clearing.
 */
export const paintWall = (scene: Scene): PaintResult => {
  const {
    context,
    backing,
    viewport,
    rows,
    rowHeight,
    stackPeriod,
    zoom,
    pan,
    tiltDegrees,
    rowTravel,
    images,
    hover,
    liftedKey,
    hiddenKeys,
    labelFor,
  } = scene

  const hasHiddenCells = liftedKey !== null || !!hiddenKeys?.size
  const alpha = scene.alpha ?? 1
  if (alpha <= 0) return { drawn: recorded, drawnCount: 0, hovered: null }

  const pixelRatio = backing.width / Math.max(1, viewport.width)
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  if (scene.clear !== false) context.clearRect(0, 0, viewport.width, viewport.height)

  // Device pixels per world unit: the backing ratio plus the zoom the context is about to apply.
  const deviceScale = pixelRatio * zoom
  // Far enough out a rounded corner is under two device pixels: paint the cell square, and let
  // the click record say so, so the flight starts from the shape that was on screen.
  const cornersVisible = cornersVisibleAt(deviceScale)

  const angle = tiltDegrees * Math.PI / 180
  const sine = Math.sin(angle)
  const cosine = Math.cos(angle)
  const absSine = Math.abs(sine)
  const absCosine = Math.abs(cosine)
  const verticalPan = wrap(pan.y, stackPeriod)
  const halfWorldWidth = viewport.width / (2 * zoom)
  const halfWorldHeight = viewport.height / (2 * zoom)

  let drawnCount = 0
  preparePosterCache(rowHeight, images.version, scene.bakeDeadline)

  context.save()
  if (alpha < 1) context.globalAlpha = alpha
  // Centre the world, apply the wrapped vertical pan and the zoom.
  context.translate(viewport.width / 2, viewport.height / 2 + verticalPan * zoom)
  context.scale(zoom, zoom)

  for (const row of rows) {
    if (row.posters.length === 0) continue
    const maxHalfX = (absCosine * row.maxPosterWidth + absSine * rowHeight) / 2
    const maxHalfY = (absSine * row.maxPosterWidth + absCosine * rowHeight) / 2
    // Bound the row's centre range by the rotated viewport box. This avoids scanning copies
    // one full row period beyond both edges at low row counts.
    const centerXLimit = halfWorldWidth + maxHalfX / Math.max(0.001, absCosine)
    const rowVerticalReach = halfWorldHeight + centerXLimit * absSine + maxHalfY
    const rowBaseY = row.index * (rowHeight + ROW_GAP) + rowHeight / 2 - stackPeriod / 2
    const firstTile = Math.ceil((-rowVerticalReach - verticalPan - rowBaseY) / stackPeriod)
    const lastTile = Math.floor((rowVerticalReach - verticalPan - rowBaseY) / stackPeriod)
    const rowOffset = wrap(pan.x + (rowTravel.get(row.index) ?? 0), row.period)
    const firstCopy = Math.ceil((-centerXLimit - rowOffset - row.maxCellCenter) / row.period)
    const lastCopy = Math.floor((centerXLimit - rowOffset - row.minCellCenter) / row.period)
    if (firstTile > lastTile || firstCopy > lastCopy) continue

    for (let tile = firstTile; tile <= lastTile; tile += 1) {
      const rowCenterY = tile * stackPeriod + rowBaseY
      context.save()
      context.translate(0, rowCenterY)
      context.rotate(angle)
      for (let copyIndex = firstCopy; copyIndex <= lastCopy; copyIndex += 1) {
        const copyStart = copyIndex * row.period + rowOffset
        blitCachedRowCopy(
          context,
          row,
          copyStart,
          rowHeight,
          images,
          /** Reports whether this copy's cell is flying and must stay empty. */
          hasHiddenCells ? (poster) => {
            const key = `${tile}:${row.index}:${copyIndex}:${poster.id}`
            return liftedKey === key || hiddenKeys?.has(key) === true
          } : undefined,
        )

        // Register what a click can hit. This mirrors the draw loop, so keyboard focus and
        // the shared-element flight always refer to a copy that is really on screen.
        for (const poster of row.posters) {
          const centerX = copyStart + poster.x + poster.width / 2
          const centerXScreen = viewport.width / 2 + centerX * cosine * zoom
          const centerYScreen = viewport.height / 2 + (verticalPan + rowCenterY + centerX * sine) * zoom
          const screenWidth = poster.width * zoom
          const screenHeight = rowHeight * zoom
          const halfX = (absCosine * screenWidth + absSine * screenHeight) / 2
          const halfY = (absSine * screenWidth + absCosine * screenHeight) / 2
          if (!overlapsViewport(centerXScreen, centerYScreen, halfX, halfY, viewport)) continue

          const key = `${tile}:${row.index}:${copyIndex}:${poster.id}`
          if (hiddenKeys?.has(key)) continue
          if (liftedKey === key) {
            paintWallSlot(context, copyStart + poster.x, -rowHeight / 2, poster.width, rowHeight)
            continue
          }
          const record: DrawnPoster = recorded[drawnCount] ?? {
            poster,
            row: row.index,
            key,
            centerX: 0,
            centerY: 0,
            width: 0,
            height: 0,
            angle,
            radius: 0,
          }
          record.poster = poster
          record.row = row.index
          record.key = key
          record.centerX = centerXScreen
          record.centerY = centerYScreen
          record.width = screenWidth
          record.height = screenHeight
          record.angle = angle
          record.radius = cornersVisible ? POSTER_RADIUS * zoom : 0
          recorded[drawnCount] = record
          drawnCount += 1
        }
      }
      context.restore()
    }
  }
  context.restore()

  const hovered = hover === null || alpha < 1 ? null : hitTest(hover, recorded, drawnCount)
  if (hovered !== null) {
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    paintTitle(context, hovered, labelFor(hovered.poster), scene.lightTitle)
  }

  return { drawn: recorded, drawnCount, hovered }
}

/**
 * Paints one poster cell from its sharpest decoded source.
 *
 * Exported because the animation lab (`src/lab/`) draws individual cells at positions it chooses;
 * reusing this keeps a moving poster's rounding, smoothing and placeholder identical to a still one.
 *
 * Two shapes, decided by the corner's size in device pixels:
 * - rounded: a path plus a clip, which the corner needs so artwork cannot spill past it;
 * - square (far out): one `drawImage` with no path, no clip and no fill. At the minimum zoom
 *   the radius is under two device pixels, where the corner is invisible but the path work is
 *   not — 1600 such cells cost 15.7 ms per frame rounded against 5.9 ms square.
 *
 * @param deviceScale Device pixels per world unit for this context (the bake ratio plus the
 * camera zoom). It decides both the corner shape and the smoothing filter.
 */
export const paintPosterCell = (
  context: CanvasRenderingContext2D,
  poster: Poster,
  x: number,
  y: number,
  width: number,
  height: number,
  images: PosterImages,
  deviceScale: number,
  /**
   * Lab LOD: pass `rowHeight * zoom` to pick thumb / mono bands.
   * Omit on the showcase wall (always full encode).
   */
  posterPx?: number,
  /** LOD gates / bake heights; ignored when `posterPx` is omitted. */
  lod?: LodConfig,
  /** 覆盖自动混合计划（调用方已画过单色垫底时用）。 */
  paintPlan?: LodPaintPlan,
): void => {
  const lodConfig = lod ?? DEFAULT_LOD_CONFIG
  const plan = paintPlan ?? (posterPx === undefined
    ? null
    : lodPaintPlanOf(posterPx, lodConfig))
  const image = posterPx === undefined
    ? images.imageFor(poster)
    : plan !== null && plan.imageLevel !== null && plan.imageAlpha > 0.004
      ? images.sourceFor(poster, posterPx, lodConfig, plan.imageLevel)
      : null
  const rounded = cornersVisibleAt(deviceScale)
  const useSolid = plan !== null && plan.solidUnderlay
  const solidFill = useSolid && poster.fill !== undefined
    ? `rgb(${poster.fill[0]} ${poster.fill[1]} ${poster.fill[2]})`
    : POSTER_FILL
  const imageAlpha = plan?.imageAlpha ?? 1

  if (!rounded) {
    if (useSolid) {
      context.fillStyle = solidFill
      context.fillRect(x, y, width, height)
    }
    if (image === null) {
      if (!useSolid) {
        context.fillStyle = POSTER_FILL
        context.fillRect(x, y, width, height)
      }
      return
    }
    const previous = context.globalAlpha
    context.globalAlpha = previous * imageAlpha
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = image instanceof HTMLImageElement
      ? smoothingQualityFor(image, width, deviceScale)
      : 'low'
    context.drawImage(image, x, y, width, height)
    context.globalAlpha = previous
    return
  }

  if (useSolid) {
    context.beginPath()
    context.roundRect(x, y, width, height, POSTER_RADIUS)
    context.fillStyle = solidFill
    context.fill()
  }

  if (image === null) {
    if (!useSolid) {
      context.beginPath()
      context.roundRect(x, y, width, height, POSTER_RADIUS)
      context.fillStyle = POSTER_FILL
      context.fill()
    }
    return
  }

  context.save()
  context.beginPath()
  context.roundRect(x, y, width, height, POSTER_RADIUS)
  context.clip()
  context.globalAlpha *= imageAlpha
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = image instanceof HTMLImageElement
    ? smoothingQualityFor(image, width, deviceScale)
    : 'low'
  context.drawImage(image, x, y, width, height)
  context.restore()
}
