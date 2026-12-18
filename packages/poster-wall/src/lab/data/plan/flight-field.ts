/**
 * Generated flight starts outside the initial poster wall.
 *
 * Starts sit on the wall's own rows, packed against the initial wall without
 * overlap. Density begins at the filled-wall density and follows a curve toward
 * the density set for the outer edge. The radius grows until that field holds
 * every generated poster.
 */

import { DESIGN_ROW_HEIGHT } from '../../scene'
import { POSTER_GAP, ROW_GAP } from '../../../wall/config'
import type { FrameBox } from '../../shared/camera'
import { easeAt, type BezierEase } from '../../shared/bezier'
import { hash } from '../../shared/normalize'
import type { SlotRecord } from './types'
import type { WallFrames } from '../../../wall/wall-frames'
import { reserveLateSlots, type NearMatchRule, type SlotFlightAssign } from './wall-assign'
import type { WallLatticeCell } from './wall-lattice'

/** One generated start, before it is paired with a slot. */
export type FlightPoint = { x: number; y: number }

/** Opening-wall cell used to pack generated posters against the initial wall. */
export type OpeningExtentCell = {
  poster?: number
  x: number
  y: number
  width: number
}

/** Inputs for placing generated flight starts. */
export type FlightFieldInput = {
  artwork?: readonly string[]
  /** How many starts to place. */
  count: number
  /** Assembly start, the circle centre. */
  centre: { x: number; y: number }
  /** Initial poster wall, which generated starts stay outside. */
  openingPatch: FrameBox
  /** Opening-wall cells, used for the packed edges beside that wall. */
  openingCells: readonly OpeningExtentCell[]
  /** Wall row indices, used to rebuild the lattice row centres. */
  rows: readonly { index: number }[]
  /** Vertical repeat of the wall stack. */
  stackPeriod: number
  /** Mean wall poster width. */
  meanWidth: number
  /** Wall row height. */
  rowHeight: number
  /** Edge density as a multiple of the filled-wall density. */
  edgeDensity: number
  /** Blend from wall density to edge density. */
  ease: BezierEase
  /** Top edge of the farthest camera view. Generated posters must sit entirely below it. */
  maxViewTop?: number
}

/** Placed starts, the containing circle radius, and the density span they use. */
export type FlightField = {
  points: FlightPoint[]
  radius: number
  span: number
}

/**
 * Filled-wall density, in posters per square world unit.
 *
 * @param meanWidth Mean poster width
 * @param rowHeight Row height
 */
export const wallDensityOf = (meanWidth: number, rowHeight: number): number =>
  1 / (Math.max(1, meanWidth + POSTER_GAP) * Math.max(1, rowHeight + ROW_GAP))

/**
 * Distance from the assembly start to the farthest corner of the initial wall.
 *
 * @param patch Initial wall box
 * @param centre Assembly start
 */
const patchRadiusOf = (patch: FrameBox, centre: { x: number; y: number }): number => {
  const xs = [patch.left, patch.right]
  const ys = [patch.top, patch.bottom]
  let max = 0
  for (const x of xs) {
    for (const y of ys) {
      max = Math.max(max, Math.hypot(x - centre.x, y - centre.y))
    }
  }
  return max
}

/**
 * Density at a normalized radius, blending wall density toward the edge density.
 *
 * @param wallDensity Filled-wall density
 * @param edgeDensity Edge density
 * @param ease Blend curve
 * @param u Radius fraction from the initial wall to the outer edge
 */
const densityAt = (
  wallDensity: number,
  edgeDensity: number,
  ease: BezierEase,
  u: number,
): number => {
  const blend = easeAt(ease, u)
  return wallDensity * (edgeDensity / wallDensity) ** blend
}

/** Horizontal span of opening-wall cells on one row. */
type RowExtent = { left: number; right: number; first?: number; last?: number }

/**
 * Rounds a row centre so cells on the same lattice row share one key.
 *
 * @param y Row centre
 */
const rowKeyOf = (y: number): number => Math.round(y * 1000)

/**
 * Opening-wall extents keyed by row centre.
 *
 * @param cells Opening-wall cells
 */
const extentsOf = (cells: readonly OpeningExtentCell[]): Map<number, RowExtent> => {
  const extents = new Map<number, RowExtent>()
  for (const cell of cells) {
    const key = rowKeyOf(cell.y)
    const left = cell.x - cell.width / 2
    const right = cell.x + cell.width / 2
    const current = extents.get(key)
    if (current === undefined) {
      extents.set(key, { left, right, first: cell.poster, last: cell.poster })
      continue
    }
    if (left < current.left) current.first = cell.poster
    if (right > current.right) current.last = cell.poster
    current.left = Math.min(current.left, left)
    current.right = Math.max(current.right, right)
  }
  return extents
}

/** Swap nearby starts only when both destination neighbourhoods remain distinct. */
const separateArtwork = <T>(row: T[], artwork: (item: T) => string, boundary?: string) => {
  let previous = boundary
  for (let i = 0; i < row.length; i++) {
    const key = artwork(row[i]!)
    if (key === previous) {
      for (let distance = 1; distance < row.length; distance++) {
        let swapped = false
        for (const j of [i + distance, i - distance]) {
          if (j < 0 || j >= row.length) continue
          const other = artwork(row[j]!)
          if (other === key || (i + 1 < row.length && i + 1 !== j && artwork(row[i + 1]!) === other)) continue
          if (j === 0 && key === boundary) continue
          if (j > 0 && j - 1 !== i && artwork(row[j - 1]!) === key) continue
          if (j + 1 < row.length && artwork(row[j + 1]!) === key) continue
          const displaced = row[i]!
          row[i] = row[j]!
          row[j] = displaced
          swapped = true
          break
        }
        if (swapped) break
      }
    }
    previous = artwork(row[i]!)
  }
}

const packedRows = new WeakMap<Int16Array, { bands: Map<number, number[]>; rows: number[] }>()

/** Reuse the immutable left-to-right order across prewarming, pan changes and playback. */
const packedRowsOf = (xy: Int16Array) => {
  const cached = packedRows.get(xy)
  if (cached) return cached
  const bands = new Map<number, number[]>()
  for (let i = 0; i < xy.length / 2; i++) {
    const y = xy[2 * i + 1]!
    const band = bands.get(y)
    if (band) band.push(i)
    else bands.set(y, [i])
  }
  const rows = [...bands.keys()].sort((a, b) => a - b)
  for (const band of bands.values()) band.sort((a, b) => xy[2 * a]! - xy[2 * b]!)
  const result = { bands, rows }
  packedRows.set(xy, result)
  return result
}

/**
 * Align packed starts to the live opening without editing the shared frame asset.
 * Store a world-space offset and inverse landing frame in packed flight order.
 * Both renderers release the offset with the baked travel fraction.
 */
export const alignPackedStarts = (
  frames: WallFrames, slots: readonly SlotRecord[], centre: { x: number; y: number },
  height: number, cells: readonly OpeningExtentCell[], artwork: readonly string[],
): Float32Array => {
  const offsets = new Float32Array(frames.order.length * 3)
  const xy = frames.positions[0]
  if (!xy || !cells.length) return offsets
  const unit = height / frames.scale
  const extents = extentsOf(cells)
  const wallRows = [...extents.keys()].sort((a, b) => a - b)
  const top = wallRows[0]! / 1000
  const bottom = wallRows[wallRows.length - 1]! / 1000
  const { bands, rows } = packedRowsOf(xy)
  // Match consecutive rows as a group. Nearest-row rounding per poster can
  // skip a band on phones, where the scaled baked pitch is smaller.
  const middle = (top + bottom) / 2
  let start = 0
  let error = Infinity
  for (let i = 0; i + wallRows.length <= rows.length; i++) {
    const mid = (rows[i]! + rows[i + wallRows.length - 1]!) / 2
    const distance = Math.abs(centre.y + mid * unit - middle)
    if (distance < error) {
      error = distance
      start = i
    }
  }
  const end = start + wallRows.length - 1
  const pitch = height + ROW_GAP
  // Move neighbouring bands out with the seam if a taller live wall needs room.
  const above = Math.min(0, top - pitch - (centre.y + (rows[start - 1] ?? -Infinity) * unit))
  const below = Math.max(0, bottom + pitch - (centre.y + (rows[end + 1] ?? Infinity) * unit))
  for (let r = 0; r < rows.length; r++) {
    const y = rows[r]!
    const band = bands.get(y)!
    const key = wallRows[r - start]
    const dy = key === undefined ? (r < start ? above : below) : key / 1000 - centre.y - y * unit
    for (const i of band) {
      offsets[i * 3 + 1] = dy
      offsets[i * 3 + 2] = 1 / frames.arrival[frames.order[i]!]!
    }
    if (key === undefined) {
      // Zooming in can leave the baked opening empty above or below the
      // smaller live wall. Close that hole without stretching individual cards.
      const left = band[0]!, right = band[band.length - 1]!
      const leftEdge = xy[2 * left]! * unit - slots[frames.order[left]!]!.width / 2
      const rightEdge = xy[2 * right]! * unit + slots[frames.order[right]!]!.width / 2
      const gap = POSTER_GAP * height / DESIGN_ROW_HEIGHT
      let width = (band.length - 1) * gap
      for (const i of band) width += slots[frames.order[i]!]!.width
      if (rightEdge - leftEdge - width < height) continue
      const packed = band.slice()
      separateArtwork(packed, i => artwork[slots[frames.order[i]!]!.poster]!)
      let edge = (leftEdge + rightEdge - width) / 2
      for (const i of packed) {
        const w = slots[frames.order[i]!]!.width
        offsets[i * 3] = edge + w / 2 - xy[2 * i]! * unit
        edge += w + gap
      }
      continue
    }
    const extent = extents.get(key)!
    const midpoint = (extent.left + extent.right) / 2
    let split = 0
    while (split < band.length && centre.x + xy[2 * band[split]!]! * unit < midpoint) split++
    if (band.length > 1) split = Math.max(1, Math.min(band.length - 1, split))
    for (const direction of [-1, 1]) {
      let edge = direction < 0 ? extent.left : extent.right
      const side = direction < 0 ? band.slice(0, split).reverse() : band.slice(split)
      const boundary = direction < 0 ? extent.first : extent.last
      separateArtwork(side, i => artwork[slots[frames.order[i]!]!.poster]!, artwork[boundary ?? -1])
      for (const i of side) {
        const half = slots[frames.order[i]!]!.width / 2
        const x = edge + direction * (POSTER_GAP + half)
        offsets[i * 3] = x - centre.x - xy[2 * i]! * unit
        edge = x + direction * half
      }
    }
  }
  return offsets
}

/**
 * Wall row centres covering a vertical span, using the same lattice as the wall.
 *
 * @param input Field inputs
 * @param top Top of the span
 * @param bottom Bottom of the span
 */
const rowCentersBetween = (input: FlightFieldInput, top: number, bottom: number): number[] => {
  const seen = new Set<number>()
  const ys: number[] = []
  for (const row of input.rows) {
    const rowBaseY = row.index * (input.rowHeight + ROW_GAP) + input.rowHeight / 2 - input.stackPeriod / 2
    const tierLow = Math.floor((top - rowBaseY) / input.stackPeriod) - 1
    const tierHigh = Math.ceil((bottom - rowBaseY) / input.stackPeriod) + 1
    for (let tier = tierLow; tier <= tierHigh; tier += 1) {
      const y = tier * input.stackPeriod + rowBaseY
      const key = rowKeyOf(y)
      if (seen.has(key)) continue
      seen.add(key)
      ys.push(y)
    }
  }
  ys.sort((left, right) => left - right)
  return ys
}

/**
 * Distance from a poster centre to the initial wall rectangle.
 *
 * @param x Centre x
 * @param y Centre y
 * @param patch Initial wall box
 */
const distanceToPatch = (x: number, y: number, patch: FrameBox): number => {
  const dx = x < patch.left ? patch.left - x : x > patch.right ? x - patch.right : 0
  const dy = y < patch.top ? patch.top - y : y > patch.bottom ? y - patch.bottom : 0
  return Math.hypot(dx, dy)
}

/**
 * True when a generated poster sits entirely below the farthest view's top edge.
 *
 * A poster whose top edge is on or above that boundary is rejected, including one
 * that only touches the boundary.
 *
 * @param y Poster centre y
 * @param rowHeight Poster height
 * @param maxViewTop Top edge of the farthest camera view
 */
const belowMaxViewTop = (y: number, rowHeight: number, maxViewTop: number | undefined): boolean => {
  if (maxViewTop === undefined) return true
  return y - rowHeight / 2 > maxViewTop
}

/** Interpolate along the ray from the wall boundary to the generation circle.
 * If the anchor leaves the wall, start rays at its nearest point on the wall
 * while keeping the generation circle centred on the original anchor.
 */
export const densityRatioAt = (
  input: Pick<FlightFieldInput, 'centre' | 'openingPatch' | 'ease'>,
  wallDensity: number,
  edgeDensity: number,
  x: number,
  y: number,
  span: number,
): number => {
  if (edgeDensity === wallDensity) return 1
  const { centre, openingPatch: box } = input
  if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return 1
  const ox = Math.max(box.left, Math.min(box.right, centre.x))
  const oy = Math.max(box.top, Math.min(box.bottom, centre.y))
  const dx = x - ox
  const dy = y - oy
  const distance = Math.hypot(dx, dy)
  // Ray parameter 1 is the sample. The first side reached is the wall exit.
  const tx = dx === 0 ? Infinity : ((dx > 0 ? box.right : box.left) - ox) / dx
  const ty = dy === 0 ? Infinity : ((dy > 0 ? box.bottom : box.top) - oy) / dy
  const start = distance * Math.min(tx, ty)
  let end = span
  if (ox !== centre.x || oy !== centre.y) {
    const cx = centre.x - ox
    const cy = centre.y - oy
    const projection = (cx * dx + cy * dy) / distance
    end = projection + Math.sqrt(Math.max(0, span * span - cx * cx - cy * cy + projection * projection))
  }
  if (distance >= end) return edgeDensity / wallDensity
  const u = Math.max(0, (distance - start) / (end - start))
  return densityAt(wallDensity, edgeDensity, input.ease, u) / wallDensity
}

/**
 * Horizontal pitch scale for a density ratio. The square root shares the density drop with row skipping.
 *
 * @param ratio Local density relative to the wall
 */
const pitchScaleOf = (ratio: number): number => 1 / Math.sqrt(Math.max(1e-6, ratio))

/**
 * Horizontal gap beside a poster of `width`. Wall density keeps `POSTER_GAP`; lower density opens the gap.
 *
 * @param width Poster width
 * @param ratio Local density relative to the wall
 */
const gapForWidth = (width: number, ratio: number): number => {
  const scale = pitchScaleOf(ratio)
  return Math.max(POSTER_GAP, (width + POSTER_GAP) * scale - width)
}

/**
 * Expected lab gap at a density ratio, using the mean of the random side gaps.
 *
 * @param width Poster width
 * @param ratio Local density relative to the wall
 */
const expectedLabGap = (width: number, ratio: number): number => {
  const room = (width + POSTER_GAP) * (1 / Math.max(ratio, 0.0001) - 1)
  return POSTER_GAP + room * 0.5
}

/**
 * Empty rows to leave after a kept row, synced to the x gap.
 *
 * A gap at or below one row height leaves none. Once the gap exceeds the row
 * height, the empty count is how many row heights fit in that gap.
 *
 * @param gap Horizontal gap between posters
 * @param rowHeight Row height
 */
const emptyRowsForGap = (gap: number, rowHeight: number): number => {
  if (!(gap > rowHeight)) return 0
  return Math.max(1, Math.floor(gap / Math.max(1, rowHeight)))
}

/**
 * Rows kept when empty-row spacing grows outward with the x gap.
 *
 * Wall-band rows stay filled. Rows above and below walk outward and each kept row
 * is followed by the empty-row count matching that row's x gap. The count never
 * shrinks while walking outward, so spacing increases smoothly.
 *
 * @param rows Sorted row centres
 * @param wallFlags Whether each row belongs to the initial wall band
 * @param rowHeight Row height
 * @param gapAt Expected x gap on that row
 */
const keptRowKeysOf = (
  rows: readonly number[],
  wallFlags: readonly boolean[],
  rowHeight: number,
  gapAt: (y: number) => number,
): Set<number> => {
  const kept = new Set<number>()
  const firstWall = wallFlags.indexOf(true)
  const lastWall = wallFlags.lastIndexOf(true)
  if (firstWall >= 0) {
    for (let index = firstWall; index <= lastWall; index += 1) {
      kept.add(rowKeyOf(rows[index]!))
    }
  }
  let empties = 0
  const startBelow = lastWall >= 0 ? lastWall + 1 : 0
  for (let index = startBelow; index < rows.length; ) {
    const y = rows[index]!
    kept.add(rowKeyOf(y))
    empties = Math.max(empties, emptyRowsForGap(gapAt(y), rowHeight))
    index += 1 + empties
  }
  empties = 0
  const startAbove = firstWall >= 0 ? firstWall - 1 : -1
  for (let index = startAbove; index >= 0; ) {
    const y = rows[index]!
    kept.add(rowKeyOf(y))
    empties = Math.max(empties, emptyRowsForGap(gapAt(y), rowHeight))
    index -= 1 + empties
  }
  return kept
}

/**
 * Fits the circle radius so kept rows hold the requested count.
 *
 * Density is normalized by the circle radius itself, so the row pattern keeps the
 * same normalized shape at every radius and the capacity grows with the radius.
 * That makes a binary search on the radius well behaved.
 *
 * @param input Field inputs
 * @param wallDensity Filled-wall density
 * @param edgeDensity Edge density
 * @param extents Opening-wall extents by row
 * @param lab Whether to use the lab picker (random side gaps) or the site picker
 * @param inner Radius of the initial wall plus margin
 * @param margin Half-diagonal of a poster
 */
const fitFieldRows = (
  input: FlightFieldInput,
  wallDensity: number,
  edgeDensity: number,
  extents: Map<number, RowExtent>,
  lab: boolean,
  inner: number,
  margin: number,
): FlightField => {
  const place = lab ? placeLabOnRows : placeOnRows
  // Integrate density over concentric rings (area weight 2r), not just the rim.
  let average = 0
  const samples = 64
  for (let i = 0; i < samples; i++) {
    const r = (i + 0.5) / samples
    average += 2 * r * densityAt(wallDensity, edgeDensity, input.ease, r) / samples
  }
  const estimate = Math.sqrt(input.count / average / Math.PI)
  /** Count only until capacity is known. Both row walkers already exclude hidden rows. */
  const fits = (radius: number): boolean => {
    let count = 0
    place(input, radius, wallDensity, edgeDensity, extents, radius, () => ++count >= input.count)
    return count >= input.count
  }
  let low = inner
  let high = inner + Math.max(1, estimate * 1.15) + margin
  for (let guard = 0; !fits(high); guard++) {
    if (guard >= 10) throw new Error('Unable to fit flight field within search bounds')
    low = high
    high = inner + (high - inner) * 1.6
  }
  for (let step = 0; step < 18; step++) {
    const mid = (low + high) / 2
    if (fits(mid)) high = mid
    else low = mid
  }
  // Keep the full final ring for the distance sort before trimming.
  const points: FlightPoint[] = []
  place(input, high, wallDensity, edgeDensity, extents, high, (x, y) => {
    points.push({ x, y })
    return false
  })
  return { points, radius: high, span: high }
}

/**
 * Places generated starts on wall rows inside `outer`, packed against the initial wall.
 *
 * @param input Field inputs
 * @param outer Circle radius
 * @param wallDensity Filled-wall density
 * @param edgeDensity Edge density
 * @param extents Opening-wall extents by row
 * @param span Density scale: farthest placed distance from the initial wall
 * @param visit Return true to stop once enough positions have been counted
 */
const placeOnRows = (
  input: FlightFieldInput,
  outer: number,
  wallDensity: number,
  edgeDensity: number,
  extents: Map<number, RowExtent>,
  span: number,
  visit: (x: number, y: number) => boolean,
): void => {
  const patch = input.openingPatch
  const width = input.meanWidth
  const rows = rowCentersBetween(
    input,
    input.centre.y - outer - input.rowHeight,
    input.centre.y + outer + input.rowHeight,
  )
  const wallFlags = rows.map((y) => {
    const extent = extents.get(rowKeyOf(y))
    return extent !== undefined
      || (y + input.rowHeight / 2 > patch.top && y - input.rowHeight / 2 < patch.bottom)
  })
  const keptRows = keptRowKeysOf(rows, wallFlags, input.rowHeight, (y) =>
    gapForWidth(width, densityRatioAt(input, wallDensity, edgeDensity, input.centre.x, y, span)),
  )
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const y = rows[rowIndex]!
    if (!belowMaxViewTop(y, input.rowHeight, input.maxViewTop)) continue
    if (!keptRows.has(rowKeyOf(y))) continue
    const dy = y - input.centre.y
    if (Math.abs(dy) > outer) continue
    const half = Math.sqrt(Math.max(0, outer * outer - dy * dy))
    const leftLimit = input.centre.x - half
    const rightLimit = input.centre.x + half
    const extent = extents.get(rowKeyOf(y))
    const wallRow = wallFlags[rowIndex] === true
    if (wallRow) {
      const leftEdge = extent?.left ?? patch.left
      const rightEdge = extent?.right ?? patch.right
      let edge = leftEdge
      let placed = 0
      while (placed < 100_000) {
        const probe = edge - POSTER_GAP - width / 2
        const gap = gapForWidth(width, densityRatioAt(input, wallDensity, edgeDensity, probe, y, span))
        const x = edge - gap - width / 2
        if (placed > 0 && x < leftLimit) break
        if (visit(x, y)) return
        edge = x - width / 2
        placed += 1
        if (x < leftLimit) break
      }
      edge = rightEdge
      placed = 0
      while (placed < 100_000) {
        const probe = edge + POSTER_GAP + width / 2
        const gap = gapForWidth(width, densityRatioAt(input, wallDensity, edgeDensity, probe, y, span))
        const x = edge + gap + width / 2
        if (placed > 0 && x > rightLimit) break
        if (visit(x, y)) return
        edge = x + width / 2
        placed += 1
        if (x > rightLimit) break
      }
      continue
    }
    let edge = leftLimit - width / 2
    let placed = 0
    while (placed < 100_000) {
      const probe = edge + (placed === 0 ? 0 : POSTER_GAP) + width / 2
      const gap = placed === 0
        ? 0
        : gapForWidth(width, densityRatioAt(input, wallDensity, edgeDensity, probe, y, span))
      const x = edge + gap + width / 2
      if (x + width / 2 > rightLimit + width) break
      if (x >= leftLimit - 1e-6 && x <= rightLimit + 1e-6 && visit(x, y)) return
      edge = x + width / 2
      placed += 1
      if (x > rightLimit) break
    }
  }
}

/**
 * Random extra gap on both sides of an inserted poster.
 *
 * Wall density adds nothing. Lower density adds a random share of the missing pitch
 * on each side, so spacing varies while posters stay apart.
 *
 * @param width Poster width
 * @param ratio Local density relative to the wall
 * @param seed Deterministic seed for this insertion
 */
const randomSideGap = (width: number, ratio: number, seed: number): number => {
  const room = (width + POSTER_GAP) * (1 / Math.max(ratio, 0.0001) - 1)
  const left = hash(seed * 2246822519 + 17) * room * 0.5
  const right = hash(seed * 40503 + 29) * room * 0.5
  return POSTER_GAP + left + right
}

/**
 * Places generated starts on wall rows inside one circle, flush with the initial wall.
 *
 * Each row fills the circle chord, so the field spreads sideways as well as vertically.
 * Density falls by adding random gaps on both sides of each inserted poster.
 * Empty rows then grow outward with that x gap.
 *
 * @param input Field inputs
 * @param outer Circle radius
 * @param wallDensity Filled-wall density
 * @param edgeDensity Edge density
 * @param extents Opening-wall extents by row
 * @param span Density scale: farthest placed distance from the initial wall
 * @param visit Return true to stop once enough positions have been counted
 */
const placeLabOnRows = (
  input: FlightFieldInput,
  outer: number,
  wallDensity: number,
  edgeDensity: number,
  extents: Map<number, RowExtent>,
  span: number,
  visit: (x: number, y: number) => boolean,
): void => {
  const patch = input.openingPatch
  const width = input.meanWidth
  const rows = rowCentersBetween(
    input,
    input.centre.y - outer - input.rowHeight,
    input.centre.y + outer + input.rowHeight,
  )
  const wallFlags = rows.map((y) => {
    const extent = extents.get(rowKeyOf(y))
    return extent !== undefined
      || (y + input.rowHeight / 2 > patch.top && y - input.rowHeight / 2 < patch.bottom)
  })
  const gapAt = (y: number): number =>
    expectedLabGap(width, densityRatioAt(input, wallDensity, edgeDensity, input.centre.x, y, span))
  const keptRows = keptRowKeysOf(rows, wallFlags, input.rowHeight, gapAt)
  let serial = 0
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const y = rows[rowIndex]!
    if (!belowMaxViewTop(y, input.rowHeight, input.maxViewTop)) continue
    if (!keptRows.has(rowKeyOf(y))) continue
    const dy = y - input.centre.y
    if (Math.abs(dy) > outer) continue
    const half = Math.sqrt(Math.max(0, outer * outer - dy * dy))
    const leftLimit = input.centre.x - half
    const rightLimit = input.centre.x + half
    const extent = extents.get(rowKeyOf(y))
    const wallRow = wallFlags[rowIndex] === true
    if (wallRow) {
      const leftEdge = extent?.left ?? patch.left
      const rightEdge = extent?.right ?? patch.right
      let edge = leftEdge
      let placed = 0
      while (placed < 100_000) {
        serial += 1
        const probe = edge - POSTER_GAP - width / 2
        const ratio = densityRatioAt(input, wallDensity, edgeDensity, probe, y, span)
        const gap = placed === 0 ? POSTER_GAP : randomSideGap(width, ratio, serial)
        const x = edge - gap - width / 2
        if (placed > 0 && x < leftLimit) break
        if (visit(x, y)) return
        edge = x - width / 2
        placed += 1
        if (x < leftLimit) break
      }
      edge = rightEdge
      placed = 0
      while (placed < 100_000) {
        serial += 1
        const probe = edge + POSTER_GAP + width / 2
        const ratio = densityRatioAt(input, wallDensity, edgeDensity, probe, y, span)
        const gap = placed === 0 ? POSTER_GAP : randomSideGap(width, ratio, serial)
        const x = edge + gap + width / 2
        if (placed > 0 && x > rightLimit) break
        if (visit(x, y)) return
        edge = x + width / 2
        placed += 1
        if (x > rightLimit) break
      }
      continue
    }
    let edge = leftLimit - width / 2
    let placed = 0
    while (placed < 100_000) {
      serial += 1
      const probe = edge + (placed === 0 ? 0 : POSTER_GAP) + width / 2
      const ratio = densityRatioAt(input, wallDensity, edgeDensity, probe, y, span)
      const gap = placed === 0 ? 0 : randomSideGap(width, ratio, serial)
      const x = edge + gap + width / 2
      if (x > rightLimit) break
      if (x >= leftLimit - 1e-6 && visit(x, y)) return
      edge = x + width / 2
      placed += 1
    }
  }
}

/**
 * Places generated flight starts outside the initial wall, inside one circle.
 *
 * @param input Count, centre, wall box, and density controls
 */
export const placeFlightField = (input: FlightFieldInput): FlightField => {
  if (input.count <= 0) return { points: [], radius: 0, span: 0 }
  const wallDensity = wallDensityOf(input.meanWidth, input.rowHeight)
  const edgeDensity = wallDensity * Math.min(1, Math.max(0.0001, input.edgeDensity))
  const margin = Math.hypot(input.meanWidth, input.rowHeight) / 2
  const inner = patchRadiusOf(input.openingPatch, input.centre) + margin
  const extents = extentsOf(input.openingCells)
  const fitted = fitFieldRows(input, wallDensity, edgeDensity, extents, false, inner, margin)
  const points = fitted.points
    .sort((left, right) => (
      distanceToPatch(left.x, left.y, input.openingPatch)
      - distanceToPatch(right.x, right.y, input.openingPatch)
    ))
    .slice(0, input.count)
  let radius = inner
  for (const point of points) {
    radius = Math.max(radius, Math.hypot(point.x - input.centre.x, point.y - input.centre.y))
  }
  return { points, radius, span: fitted.span }
}

/**
 * Places generated flight starts for the 3940 debug lab in one outward pass.
 *
 * @param input Count, centre, wall box, and density controls
 */
export const placeLabFlightField = (input: FlightFieldInput): FlightField => {
  if (input.count <= 0) return { points: [], radius: 0, span: 0 }
  const wallDensity = wallDensityOf(input.meanWidth, input.rowHeight)
  const edgeDensity = wallDensity * Math.min(1, Math.max(0.0001, input.edgeDensity))
  const margin = Math.hypot(input.meanWidth, input.rowHeight) / 2
  const inner = patchRadiusOf(input.openingPatch, input.centre) + margin
  const extents = extentsOf(input.openingCells)
  const fitted = fitFieldRows(input, wallDensity, edgeDensity, extents, true, inner, margin)
  const points = fitted.points
    .sort((left, right) => (
      distanceToPatch(left.x, left.y, input.openingPatch)
      - distanceToPatch(right.x, right.y, input.openingPatch)
    ))
    .slice(0, input.count)
  let radius = inner
  for (const point of points) {
    radius = Math.max(radius, Math.hypot(point.x - input.centre.x, point.y - input.centre.y))
  }
  return { points, radius, span: fitted.span }
}

/**
 * Repacks assigned generated posters on their rows with each poster's own width.
 *
 * Neighbours keep the wall gap, scaled by the local density, so the packed row
 * stays flush with the initial wall and posters do not overlap.
 *
 * @param flights Assigned generated flights
 * @param input Field inputs used for the original placement
 * @param span Density scale used when the starts were placed
 */
export const packGeneratedOnRows = (
  flights: SlotFlightAssign[],
  input: FlightFieldInput,
  span: number,
): void => {
  if (flights.length === 0) return
  const wallDensity = wallDensityOf(input.meanWidth, input.rowHeight)
  const edgeDensity = wallDensity * Math.min(1, Math.max(0.0001, input.edgeDensity))
  const extents = extentsOf(input.openingCells)
  const densitySpan = Math.max(1, span)
  const byRow = new Map<number, SlotFlightAssign[]>()
  for (const flight of flights) {
    const key = rowKeyOf(flight.cell.y)
    const group = byRow.get(key)
    if (group === undefined) byRow.set(key, [flight])
    else group.push(flight)
  }
  const patch = input.openingPatch
  for (const group of byRow.values()) {
    const y = group[0]!.cell.y
    const extent = extents.get(rowKeyOf(y))
    const wallRow = extent !== undefined
      || (y + input.rowHeight / 2 > patch.top && y - input.rowHeight / 2 < patch.bottom)
    if (wallRow) {
      const leftEdge = extent?.left ?? patch.left
      const rightEdge = extent?.right ?? patch.right
      const middle = (leftEdge + rightEdge) / 2
      const left = group.filter((flight) => flight.cell.x < middle).sort((a, b) => b.cell.x - a.cell.x)
      const right = group.filter((flight) => flight.cell.x >= middle).sort((a, b) => a.cell.x - b.cell.x)
      const artwork = input.artwork
      if (artwork) {
        separateArtwork(left, f => artwork[f.cell.poster]!, artwork[extent?.first ?? -1])
        separateArtwork(right, f => artwork[f.cell.poster]!, artwork[extent?.last ?? -1])
      }
      let edge = leftEdge
      for (const flight of left) {
        const gap = flight === left[0] ? POSTER_GAP : gapForWidth(
          flight.cell.width,
          densityRatioAt(input, wallDensity, edgeDensity, flight.cell.x, flight.cell.y, densitySpan),
        )
        flight.cell.x = edge - gap - flight.cell.width / 2
        edge = flight.cell.x - flight.cell.width / 2
      }
      edge = rightEdge
      for (const flight of right) {
        const gap = flight === right[0] ? POSTER_GAP : gapForWidth(
          flight.cell.width,
          densityRatioAt(input, wallDensity, edgeDensity, flight.cell.x, flight.cell.y, densitySpan),
        )
        flight.cell.x = edge + gap + flight.cell.width / 2
        edge = flight.cell.x + flight.cell.width / 2
      }
      continue
    }
    group.sort((left, right) => left.cell.x - right.cell.x)
    const beforeMid = (group[0]!.cell.x + group[group.length - 1]!.cell.x) / 2
    let edge = group[0]!.cell.x - group[0]!.cell.width / 2
    if (input.artwork) separateArtwork(group, f => input.artwork![f.cell.poster]!)
    for (let index = 0; index < group.length; index += 1) {
      const flight = group[index]!
      if (index === 0) {
        flight.cell.x = edge + flight.cell.width / 2
      } else {
        const gap = gapForWidth(
          flight.cell.width,
          densityRatioAt(input, wallDensity, edgeDensity, flight.cell.x, flight.cell.y, densitySpan),
        )
        flight.cell.x = edge + gap + flight.cell.width / 2
      }
      edge = flight.cell.x + flight.cell.width / 2
    }
    const afterMid = (group[0]!.cell.x + group[group.length - 1]!.cell.x) / 2
    const shift = beforeMid - afterMid
    for (const flight of group) flight.cell.x += shift
  }
}

/**
 * Repacks lab generated posters with each poster's own width and random side gaps.
 *
 * @param flights Assigned generated flights
 * @param input Field inputs used for the original placement
 * @param span Density scale used when the starts were placed
 */
export const packLabGeneratedOnRows = (
  flights: SlotFlightAssign[],
  input: FlightFieldInput,
  span: number,
): void => {
  if (flights.length === 0) return
  const wallDensity = wallDensityOf(input.meanWidth, input.rowHeight)
  const edgeDensity = wallDensity * Math.min(1, Math.max(0.0001, input.edgeDensity))
  const extents = extentsOf(input.openingCells)
  const densitySpan = Math.max(1, span)
  const byRow = new Map<number, SlotFlightAssign[]>()
  for (const flight of flights) {
    const key = rowKeyOf(flight.cell.y)
    const group = byRow.get(key)
    if (group === undefined) byRow.set(key, [flight])
    else group.push(flight)
  }
  const patch = input.openingPatch
  for (const group of byRow.values()) {
    const y = group[0]!.cell.y
    const extent = extents.get(rowKeyOf(y))
    const wallRow = extent !== undefined
      || (y + input.rowHeight / 2 > patch.top && y - input.rowHeight / 2 < patch.bottom)
    if (wallRow) {
      const leftEdge = extent?.left ?? patch.left
      const rightEdge = extent?.right ?? patch.right
      const middle = (leftEdge + rightEdge) / 2
      const left = group.filter((flight) => flight.cell.x < middle).sort((a, b) => b.cell.x - a.cell.x)
      const right = group.filter((flight) => flight.cell.x >= middle).sort((a, b) => a.cell.x - b.cell.x)
      let edge = leftEdge
      let serial = 0
      for (const flight of left) {
        serial += 1
        const ratio = densityRatioAt(input, wallDensity, edgeDensity, flight.cell.x, flight.cell.y, densitySpan)
        const gap = serial === 1
          ? POSTER_GAP
          : randomSideGap(flight.cell.width, ratio, serial + rowKeyOf(y))
        flight.cell.x = edge - gap - flight.cell.width / 2
        edge = flight.cell.x - flight.cell.width / 2
      }
      edge = rightEdge
      serial = 0
      for (const flight of right) {
        serial += 1
        const ratio = densityRatioAt(input, wallDensity, edgeDensity, flight.cell.x, flight.cell.y, densitySpan)
        const gap = serial === 1
          ? POSTER_GAP
          : randomSideGap(flight.cell.width, ratio, serial + rowKeyOf(y) + 17)
        flight.cell.x = edge + gap + flight.cell.width / 2
        edge = flight.cell.x + flight.cell.width / 2
      }
      continue
    }
    group.sort((left, right) => left.cell.x - right.cell.x)
    const beforeMid = (group[0]!.cell.x + group[group.length - 1]!.cell.x) / 2
    let edge = group[0]!.cell.x - group[0]!.cell.width / 2
    for (let index = 0; index < group.length; index += 1) {
      const flight = group[index]!
      if (index === 0) {
        flight.cell.x = edge + flight.cell.width / 2
      } else {
        const ratio = densityRatioAt(input, wallDensity, edgeDensity, flight.cell.x, flight.cell.y, densitySpan)
        const gap = randomSideGap(flight.cell.width, ratio, index + rowKeyOf(y))
        flight.cell.x = edge + gap + flight.cell.width / 2
      }
      edge = flight.cell.x + flight.cell.width / 2
    }
    const afterMid = (group[0]!.cell.x + group[group.length - 1]!.cell.x) / 2
    const shift = beforeMid - afterMid
    for (const flight of group) flight.cell.x += shift
  }
}

/** Placement request sent from the 3940 lab page to the debug server. */
export type LabFlightBuild = {
  field: FlightFieldInput
  slots: { poster: number; x: number; y: number }[]
  fillOrder: number[]
  occupiedSlots: number[]
  progressOfRank: number[]
  matchRadius: number
  nearMatch?: NearMatchRule
  aspects: number[]
  meanAspect: number
  rowHeight: number
}

/**
 * Builds generated lab flights: place, reserve, assign, then pack.
 *
 * @param input Placement request from the lab page
 */
export const buildLabGeneratedFlights = (input: LabFlightBuild): SlotFlightAssign[] => {
  const field = placeLabFlightField(input.field)
  const centre = input.field.centre
  const insideCount = field.points.filter((point) => (
    Math.hypot(point.x - centre.x, point.y - centre.y) <= input.matchRadius
  )).length
  const needByType = new Map<number, number>()
  for (const point of field.points) {
    if (Math.hypot(point.x - centre.x, point.y - centre.y) > input.matchRadius) continue
    needByType.set(0, (needByType.get(0) ?? 0) + 1)
  }
  const slots = input.slots as SlotRecord[]
  /** Landing progress of one fill rank, as sent by the lab page. */
  const arriveOfRank = (rank: number): number => input.progressOfRank[rank] ?? 0
  const reserved = reserveLateSlots(
    slots,
    input.fillOrder,
    arriveOfRank,
    needByType,
    insideCount,
  )
  const occupied = new Set(input.occupiedSlots)
  for (const slotIndex of [...reserved]) {
    if (occupied.has(slotIndex)) reserved.delete(slotIndex)
  }
  /** Aspect of a slot poster, used to size its generated flyer. */
  const aspectOf = (poster: number): number => input.aspects[poster] ?? input.meanAspect
  const flights = assignGeneratedFlights(
    field.points,
    slots,
    input.fillOrder,
    occupied,
    reserved,
    centre,
    input.matchRadius,
    input.nearMatch,
    aspectOf,
    input.rowHeight,
  )
  packLabGeneratedOnRows(flights, input.field, field.span)
  return flights
}

/**
 * Pairs generated starts with slots that the initial wall did not already fill.
 *
 * Reserved late slots take the starts nearest the assembly centre. Early ranks
 * prefer a start inside the near-match radius. Every paired start stays in the
 * generated circle, and its artwork is the slot's own poster.
 *
 * @param points Generated starts
 * @param slots Slot table
 * @param fillOrder Fill rank to slot index
 * @param occupiedSlots Slots already filled by the initial wall
 * @param reserved Reserved late slots
 * @param centre Assembly start
 * @param matchRadius Radius of the retained-match circle
 * @param nearMatch Near-match rule for the earliest ranks
 * @param aspectOf Poster aspect by slot poster index
 * @param rowHeight Wall row height
 */
export const assignGeneratedFlights = (
  points: readonly FlightPoint[],
  slots: readonly SlotRecord[],
  fillOrder: readonly number[],
  occupiedSlots: ReadonlySet<number>,
  reserved: ReadonlySet<number>,
  centre: { x: number; y: number },
  matchRadius: number,
  nearMatch: NearMatchRule | undefined,
  aspectOf: (poster: number) => number,
  rowHeight: number,
): SlotFlightAssign[] => {
  const used = new Set<number>()
  const flights: SlotFlightAssign[] = []
  const rankOf = new Map<number, number>()
  fillOrder.forEach((slotIndex, rank) => {
    rankOf.set(slotIndex, rank)
  })

  /** Records one generated flight onto `slotIndex`. */
  const place = (pointIndex: number, slotIndex: number): void => {
    const point = points[pointIndex]
    const slot = slots[slotIndex]
    if (point === undefined || slot === undefined) return
    used.add(pointIndex)
    const aspect = aspectOf(slot.poster)
    const cell: WallLatticeCell = {
      poster: slot.poster,
      x: point.x,
      y: point.y,
      width: rowHeight * aspect,
      height: rowHeight,
      key: `flight:${pointIndex}`,
    }
    flights.push({ kind: 'slot-flight', cell, slot: slotIndex, rank: rankOf.get(slotIndex) ?? 0 })
  }

  /** Nearest unused start to a point, optionally limited by distance. */
  const takeNearest = (x: number, y: number, maxDistance?: number): number => {
    let best = -1
    let bestDistance = Number.POSITIVE_INFINITY
    const limit = maxDistance === undefined ? Number.POSITIVE_INFINITY : maxDistance
    for (let index = 0; index < points.length; index += 1) {
      if (used.has(index)) continue
      const point = points[index]!
      const distance = Math.hypot(point.x - x, point.y - y)
      if (distance > limit || distance >= bestDistance) continue
      bestDistance = distance
      best = index
    }
    return best
  }

  const inside = points
    .map((point, index) => ({ index, distance: Math.hypot(point.x - centre.x, point.y - centre.y) }))
    .filter((item) => item.distance <= matchRadius)
    .sort((left, right) => left.distance - right.distance)

  const reservedSlots = [...reserved].filter((slotIndex) => !occupiedSlots.has(slotIndex))
  let insideAt = 0
  for (const slotIndex of reservedSlots) {
    let chosen = -1
    while (insideAt < inside.length && used.has(inside[insideAt]!.index)) insideAt += 1
    if (insideAt < inside.length) {
      chosen = inside[insideAt]!.index
      insideAt += 1
    } else {
      chosen = takeNearest(centre.x, centre.y)
    }
    if (chosen < 0) break
    place(chosen, slotIndex)
  }

  const takenSlots = new Set(flights.map((flight) => flight.slot))
  const nearCount = nearMatch === undefined ? 0 : Math.max(0, Math.floor(nearMatch.count))
  const nearRadius = nearMatch === undefined ? 0 : Math.max(0, nearMatch.radius)
  const leftovers: number[] = []
  for (let index = 0; index < points.length; index += 1) {
    if (!used.has(index)) leftovers.push(index)
  }
  for (let index = leftovers.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(hash(index * 40503 + 17) * (index + 1))
    const current = leftovers[index]!
    leftovers[index] = leftovers[swap]!
    leftovers[swap] = current
  }
  let leftoverAt = 0

  /** Next unused start from the shuffled remainder. */
  const takeAny = (): number => {
    while (leftoverAt < leftovers.length && used.has(leftovers[leftoverAt]!)) leftoverAt += 1
    if (leftoverAt >= leftovers.length) return takeNearest(centre.x, centre.y)
    const chosen = leftovers[leftoverAt]!
    leftoverAt += 1
    return chosen
  }

  for (let rank = 0; rank < fillOrder.length; rank += 1) {
    const slotIndex = fillOrder[rank]!
    if (occupiedSlots.has(slotIndex) || takenSlots.has(slotIndex)) continue
    const slot = slots[slotIndex]
    if (slot === undefined) continue
    let chosen = -1
    if (rank < nearCount && nearRadius > 0) {
      chosen = takeNearest(slot.x, slot.y, nearRadius)
    }
    if (chosen < 0) chosen = takeAny()
    if (chosen < 0) break
    place(chosen, slotIndex)
    takenSlots.add(slotIndex)
  }
  return flights
}
