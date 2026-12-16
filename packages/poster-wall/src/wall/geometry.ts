/**
 * The small pieces of math the wall needs, kept separate so the renderer and the input
 * controller agree instead of each carrying their own version.
 */

import type { DrawnPoster, Point, ViewportSize } from './types'

/**
 * Wraps `value` into `[0, period)`.
 *
 * Rows and the vertical stack repeat forever, so every offset the wall stores would grow
 * without bound. Wrapping it keeps the numbers small (float precision) and lets the painter
 * treat a repeating row as a single period.
 */
export const wrap = (value: number, period: number): number =>
  period > 0 ? ((value % period) + period) % period : 0

/**
 * Tests a screen point against one tilted poster.
 *
 * The painted posters are rotated by the tilt, so the point is rotated back into the
 * poster's own axis-aligned frame and compared with its half width and height. Iterating
 * backwards matches what is on top: the painter draws later copies last.
 */
export const hitTest = (point: Point, candidates: readonly DrawnPoster[], count = candidates.length): DrawnPoster | null => {
  for (let index = count - 1; index >= 0; index -= 1) {
    const item = candidates[index]
    if (!item) continue
    const dx = point.x - item.centerX
    const dy = point.y - item.centerY
    const localX = dx * Math.cos(item.angle) + dy * Math.sin(item.angle)
    const localY = -dx * Math.sin(item.angle) + dy * Math.cos(item.angle)
    if (Math.abs(localX) <= item.width / 2 && Math.abs(localY) <= item.height / 2) return item
  }
  return null
}

/** Returns the painted copy whose centre is nearest to a point; the keyboard fallback. */
export const nearestPoster = (point: Point, candidates: readonly DrawnPoster[], count = candidates.length): DrawnPoster | null => {
  let closest: DrawnPoster | null = null
  let closestDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < count; index += 1) {
    const candidate = candidates[index]
    if (!candidate) continue
    const distance = Math.hypot(candidate.centerX - point.x, candidate.centerY - point.y)
    if (distance < closestDistance) {
      closest = candidate
      closestDistance = distance
    }
  }
  return closest
}

/** Whether a box overlaps the viewport at all; used before registering a drawn copy. */
export const overlapsViewport = (
  centerX: number,
  centerY: number,
  halfX: number,
  halfY: number,
  viewport: ViewportSize,
): boolean =>
  !(
    centerX + halfX < 0
    || centerX - halfX > viewport.width
    || centerY + halfY < 0
    || centerY - halfY > viewport.height
  )

/**
 * Copies a painted record into a stable snapshot.
 *
 * The renderer reuses one record object per painted slot and rewrites its fields every frame,
 * so a caller that keeps the record (the dialog holds it for the whole flight) would see it
 * mutate into whatever poster lands on that slot next — that reads as "the clicked poster
 * turned into a different one". Anything that outlives the current frame must snapshot it.
 */
export const snapshotPoster = (item: DrawnPoster): DrawnPoster => ({ ...item })
