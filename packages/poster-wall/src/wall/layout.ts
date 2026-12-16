/**
 * Row construction: how a flat list of posters becomes the rows that scroll past.
 *
 * Two things make the wall look intentional rather than random:
 * 1. posters are split into a portrait family and a landscape family, sorted by aspect, and
 *    the rows alternate between them, so neighbours never repeat one shape;
 * 2. each row gets its *own* run of its family, so raising the row count never paints the
 *    same sequence twice on screen.
 */

import { MAX_ROWS, MIN_ROWS, POSTER_GAP, ROW_GAP } from './config'
import type { Poster, Row, RowPoster } from './types'

/**
 * Splits one family into the sequences its rows repeat horizontally.
 *
 * Rows advance by `slots` and wrap at the family end, walking past a start another row
 * already owns. Contiguous slices are kept whenever they fit, so modest row counts give every
 * row a distinct run of aspect-sorted posters; only the wrapped tail rows shift. Repeating the
 * first sequence instead (the old behaviour) painted the same row several times on one screen.
 */
export const familyRows = <T>(source: readonly T[], rowTotal: number): T[][] => {
  const rows: T[][] = []
  if (source.length === 0) {
    for (let index = 0; index < rowTotal; index += 1) rows.push([])
    return rows
  }
  const slots = Math.min(source.length, Math.ceil(source.length / rowTotal))
  const ownedStarts = new Set<number>()
  for (let rowIndex = 0; rowIndex < rowTotal; rowIndex += 1) {
    let start = (rowIndex * slots) % source.length
    // A family shorter than the row count cannot give every row a fresh start; those rows
    // then reuse a sequence instead of leaving a gap in the wall.
    while (ownedStarts.has(start) && ownedStarts.size < source.length) start = (start + 1) % source.length
    ownedStarts.add(start)
    const row: T[] = []
    for (let offset = 0; offset < slots; offset += 1) row.push(source[(start + offset) % source.length]!)
    rows.push(row)
  }
  return rows
}

/**
 * Keep the original slices for unique artwork. For shared artwork, deal each group
 * across consecutive rows so even non-adjacent tours with the same image separate.
 * A continuous cursor balances the rows and only reuses a row after a full cycle.
 */
const posterRows = (source: readonly Poster[], rowTotal: number): Poster[][] => {
  if (source.length <= rowTotal) return familyRows(source, rowTotal)
  const groups = new Map<string, Poster[]>()
  for (const poster of source) {
    const key = poster.posterKey ?? poster.id
    const group = groups.get(key)
    if (group) group.push(poster)
    else groups.set(key, [poster])
  }
  if (groups.size === source.length) return familyRows(source, rowTotal)

  const rows: Poster[][] = Array.from({ length: rowTotal }, () => [])
  let cursor = 0
  for (const group of groups.values()) {
    for (const poster of group) {
      rows[cursor]!.push(poster)
      cursor = (cursor + 1) % rowTotal
    }
  }
  return rows
}

/** Families sorted by aspect, so a row grows from narrow to wide portraits. */
export const splitFamilies = (posters: readonly Poster[]): { portrait: Poster[]; landscape: Poster[] } => ({
  portrait: posters.filter((poster) => poster.aspect < 1).sort((a, b) => a.aspect - b.aspect),
  landscape: posters.filter((poster) => poster.aspect >= 1).sort((a, b) => a.aspect - b.aspect),
})

/** Rounds a requested row count to the even value the alternating layout can use. */
export const clampRowCount = (value: number): number =>
  Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.round(value / 2) * 2))

export const rowDirection = (index: number) => index % 2 === 0 ? -1 : 1

/** Absolute drift speed for the alternating wall bands. */
export const rowSpeed = (speed: number, index: number) =>
  speed * (index % 2 ? 1.08 : 1) * (index % 4 === 0 ? 1.12 : 1)

/**
 * Builds every row: assigns each one a family run, then lays the cells out left to right and
 * measures the period. `speed` is scaled per row so the wall does not read as one rigid block:
 * landscape rows run slightly faster, and every fourth row faster still, while alternate rows
 * travel in opposite directions (applied by the animation loop).
 */
export const buildRows = (
  posters: readonly Poster[],
  options: { rowCount: number; speed: number; rowHeight: number },
): Row[] => {
  const count = clampRowCount(options.rowCount)
  const family = splitFamilies(posters)
  const rowTotal = count / 2
  const batches = {
    portrait: posterRows(family.portrait, rowTotal),
    landscape: posterRows(family.landscape, rowTotal),
  }
  const used = { portrait: 0, landscape: 0 }
  return Array.from({ length: count }, (_, index) => {
    const kind = index % 2 === 0 ? 'portrait' : 'landscape'
    const selected = batches[kind][used[kind]++] ?? []
    let x = 0
    const cells: RowPoster[] = selected.map((poster) => {
      const width = options.rowHeight * poster.aspect
      const cell = { ...poster, x, width }
      x += width + POSTER_GAP
      return cell
    })
    const first = cells[0]
    const last = cells[cells.length - 1]
    return {
      index,
      kind,
      posters: cells,
      // A one-poster row still needs a non-zero period or the painter would divide by zero.
      period: Math.max(1, x),
      speed: rowSpeed(options.speed, index),
      maxPosterWidth: cells.reduce((max, poster) => Math.max(max, poster.width), 0),
      minCellCenter: first ? first.x + first.width / 2 : 0,
      maxCellCenter: last ? last.x + last.width / 2 : 0,
    }
  })
}

/** World-space height of the whole row stack, which the wall repeats vertically. */
export const stackPeriodOf = (rows: readonly Row[], rowHeight: number): number =>
  rows.length * (rowHeight + ROW_GAP)
