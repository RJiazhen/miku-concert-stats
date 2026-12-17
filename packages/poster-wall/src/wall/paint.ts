/**
 * Painting primitives shared by the wall and the mosaic.
 *
 * Both surfaces draw poster artwork into a rectangle that may be rotated, clipped to a corner
 * radius, and labelled with a title painted into the canvas. Keeping those three pieces here
 * means the two painters cannot drift apart in how a poster looks or how a hover title is
 * drawn — the mosaic cells read as the same artwork, just placed by a different plan.
 */

import { POSTER_RADIUS, SQUARE_CORNER_BELOW_DEVICE_PX } from './config'
import type { DecodedBitmap } from './images'
import type { DrawnPoster } from './types'

/**
 * Picks the smoothing filter for one draw.
 *
 * `high` (a windowed filter) only pays for itself on a *large* downscale, where the cheap
 * filter aliases thin poster detail. Smaller ratios — upscaling at high zoom, or drawing a
 * 900 px source into a 660 px cell — gain nothing visible from it, and it costs a filtered
 * rescale per poster per frame: measured 18 fps versus 60 fps on a 3× screen at maximum zoom,
 * and ~13 ms of paint while a zoom drag passes through the source-drawn range.
 */
export const smoothingQualityFor = (
  image: DecodedBitmap,
  width: number,
  deviceScale: number,
): ImageSmoothingQuality => (image.naturalWidth / Math.max(1, width * deviceScale) > 1.5 ? 'high' : 'low')

const titleWords = new Intl.Segmenter(undefined, { granularity: 'word' })
const titleCharacters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const titleLineHeight = 16
/** Row drift changes the title position every frame but usually leaves the line breaks intact. */
let lastTitle: { label: string; width: number; limit: number; lines: string[] } | undefined

/** Wraps at word boundaries, splitting only words wider than the poster's text area. */
const titleLines = (context: CanvasRenderingContext2D, label: string, width: number, limit: number): string[] => {
  if (lastTitle?.label === label && lastTitle.width === width && lastTitle.limit === limit) {
    return lastTitle.lines
  }
  /** Measures at the painted font size without asking canvas to condense the glyphs. */
  const fits = (text: string): boolean => context.measureText(text).width <= width
  const lines: string[] = []
  let line = ''
  for (const { segment } of titleWords.segment(label)) {
    if (fits(line + segment)) {
      line += segment
      continue
    }
    if (line.trim()) lines.push(line.trimEnd())
    line = segment.trimStart()
    if (fits(line)) continue
    const word = line
    line = ''
    for (const { segment: character } of titleCharacters.segment(word)) {
      if (line && !fits(line + character)) {
        lines.push(line)
        line = ''
      }
      line += character
    }
  }
  if (line.trim()) lines.push(line.trimEnd())
  if (lines.length > limit) {
    lines.length = limit
    const tail = Array.from(titleCharacters.segment(lines[limit - 1]!), part => part.segment)
    while (tail.length && !fits(tail.join('') + '…')) tail.pop()
    lines[limit - 1] = tail.join('').trimEnd() + '…'
  }
  lastTitle = { label, width, limit, lines }
  return lines
}

/**
 * Paints the hovered artwork's title into the canvas.
 *
 * Doing it in the canvas (instead of a DOM tooltip) is what lets each surface stay one element:
 * the overlay follows the poster's rotation and never allocates a node per artwork.
 */
export const paintTitle = (context: CanvasRenderingContext2D, item: DrawnPoster, label: string, light = false): void => {
  context.save()
  context.translate(item.centerX, item.centerY)
  context.rotate(item.angle)
  const width = item.width
  const height = item.height
  const inset = Math.min(10, width * 0.12)
  const bottom = height / 2 - 9
  const limit = Math.max(1, Math.floor((height - 18) / titleLineHeight))
  context.font = '600 12px -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif'
  const lines = titleLines(context, label, width - inset * 2, limit)
  const firstLineTop = bottom - lines.length * titleLineHeight
  const top = Math.max(-height / 2, Math.min(height * 0.05, firstLineTop - 18))
  context.beginPath()
  context.roundRect(-width / 2, -height / 2, width, height, item.radius)
  context.clip()
  const gradient = context.createLinearGradient(0, top, 0, height / 2)
  // Match the home banner, keeping the entire label over the denser part of the fade.
  const base = light ? '#fafafa' : '#05070d'
  gradient.addColorStop(0, base + '00')
  gradient.addColorStop(Math.max(0, (firstLineTop - top) / (height / 2 - top)), base + 'b3')
  gradient.addColorStop(1, base + 'e6')
  context.fillStyle = gradient
  context.fillRect(-width / 2, top, width, height / 2 - top)
  context.fillStyle = light ? '#171717' : '#f4f4f5'
  context.textBaseline = 'bottom'
  for (const [index, line] of lines.entries()) {
    context.fillText(line, -width / 2 + inset, bottom - (lines.length - 1 - index) * titleLineHeight)
  }
  context.restore()
}

/**
 * Whether a cell's corner radius is large enough in device pixels to read as a curve.
 *
 * Shared so the wall and the mosaic both paint a square cell at the same visual size, and a
 * hit record reports `radius: 0` exactly when no corner was drawn.
 */
export const cornersVisibleAt = (deviceScale: number): boolean =>
  POSTER_RADIUS * deviceScale >= SQUARE_CORNER_BELOW_DEVICE_PX

/**
 * Paints one artwork's crop into a rectangle, clipped to a corner radius.
 *
 * The image is already decoded; `crop` is the source rectangle in the image's own pixels, so
 * the mosaic can show a square of a poster while the wall shows all of it. `tint` blends an
 * sRGB colour over the crop by `strength` (0–1), which is how a mosaic cell is nudged toward
 * the target portrait without losing the artwork underneath.
 */
export const paintCrop = (
  context: CanvasRenderingContext2D,
  image: DecodedBitmap,
  crop: { x: number; y: number; width: number; height: number },
  box: { x: number; y: number; width: number; height: number },
  radius: number,
  tint: { color: readonly [number, number, number]; strength: number } | null,
): void => {
  context.save()
  if (radius > 0) {
    context.beginPath()
    context.roundRect(box.x, box.y, box.width, box.height, radius)
    context.clip()
  }
  context.imageSmoothingEnabled = true
  context.drawImage(
    image,
    crop.x, crop.y, crop.width, crop.height,
    box.x, box.y, box.width, box.height,
  )
  if (tint !== null && tint.strength > 0) {
    const [r, g, b] = tint.color
    context.fillStyle = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${tint.strength})`
    context.fillRect(box.x, box.y, box.width, box.height)
  }
  context.restore()
}
