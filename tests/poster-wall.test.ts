import { Camera } from '../packages/poster-wall/src/wall/camera.ts'
import { describe, expect, it } from 'vitest'
import {
  advancePosterWallOffset,
  clampPosterWallZoom,
  layoutPosterWall,
  posterWallBubble,
  posterWallCopyOffset,
  posterWallKindOf,
  posterWallPinchZoom,
  posterWallRowCopies,
  posterWallRowCount,
  posterWallRowHeight,
  posterWallRowKinds,
  posterWallTileCount,
  posterWallTileOffset,
  posterWallWrap,
  POSTER_WALL_CONFIG,
  POSTER_WALL_DEFAULT_ASPECT,
} from '../shared/poster-wall.ts'

/** Portrait art for every fourth poster, landscape art for the rest. */
const mixedAspects = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => (index % 4 === 0 ? 1.4 : 0.72))

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 827, height: 893 },
  { width: 1220, height: 900 },
  { width: 1600, height: 1000 },
]

describe('poster wall marquee', () => {
  it('alternates vertical and horizontal rows and fills the viewport', () => {
    for (const viewport of VIEWPORTS) {
      const aspects = mixedAspects(89)
      const layout = layoutPosterWall(aspects, viewport)
      expect(layout.rows.length).toBeGreaterThan(1)

      // Every poster is laid out exactly once.
      const placed = layout.rows.flatMap((row) => row.cells.map((cell) => cell.index))
      expect(placed).toHaveLength(89)
      expect(new Set(placed).size).toBe(89)

      // Rows alternate family, and each row only holds posters of its family.
      layout.rows.forEach((row, index) => {
        if (index > 0) expect(row.kind).not.toBe(layout.rows[index - 1]?.kind)
        for (const cell of row.cells) {
          expect(posterWallKindOf(aspects[cell.index])).toBe(row.kind)
        }
      })

      // Rows cover the viewport height, and adjacent rows drift opposite ways.
      expect(layout.height).toBeGreaterThanOrEqual(viewport.height - 1)
      layout.rows.forEach((row, index) => {
        expect(row.direction).toBe(index % 2 === 0 ? -1 : 1)
        expect(row.speed).toBeGreaterThan(0)
        expect((row.copies - 2) * row.period).toBeGreaterThanOrEqual(viewport.width)
      })

      // The stack wraps vertically, so the last row also borders the first:
      // they must drift opposite ways too, or the seam reads as one wide row.
      if (layout.rows.length > 1) {
        expect(layout.rows.length % 2).toBe(0)
        expect(layout.rows[layout.rows.length - 1]?.direction).not.toBe(
          layout.rows[0]?.direction,
        )
      }
    }
  })

  it('keeps posters that share one image in different rows', () => {
    // Nine poster files, each used by two tours: every pair must split rows.
    const count = 18
    const aspects = Array.from({ length: count }, () => 0.72)
    const keys = Array.from({ length: count }, (_, index) => `poster-${Math.floor(index / 2)}`)
    const layout = layoutPosterWall(aspects, { width: 1220, height: 900 }, { keys })
    expect(layout.rows.length).toBeGreaterThan(3)

    // No row repeats a poster image.
    for (const row of layout.rows) {
      const rowKeys = row.cells.map((cell) => keys[cell.index] ?? '')
      expect(new Set(rowKeys).size).toBe(rowKeys.length)
    }

    // Every pair is present and split across two different rows.
    for (const key of new Set(keys)) {
      const rowsWithKey = layout.rows.filter((row) =>
        row.cells.some((cell) => keys[cell.index] === key),
      )
      expect(rowsWithKey.length).toBe(2)
    }

    // Infeasible case (more copies than rows of that family): spread as far as
    // the row count allows, never worse.
    const many = Array.from({ length: 40 }, () => 0.72)
    const manyKeys = many.map((_, index) => `shared-${index % 5}`)
    const dense = layoutPosterWall(many, { width: 1220, height: 900 }, { keys: manyKeys })
    const rowsCount = dense.rows.length
    for (const key of new Set(manyKeys)) {
      const rowsWithKey = dense.rows.filter((row) =>
        row.cells.some((cell) => manyKeys[cell.index] === key),
      )
      expect(rowsWithKey.length).toBe(Math.min(8, rowsCount))
    }
  })

  it('keeps every row filled with several posters, never one repeated', () => {
    for (const viewport of VIEWPORTS) {
      const aspects = mixedAspects(89)
      const keys = aspects.map((_, index) => `poster-${index % 7}`)
      const layout = layoutPosterWall(aspects, viewport, { keys })

      // A row of one poster would tile the same image across the whole screen.
      for (const row of layout.rows) {
        expect(row.cells.length).toBeGreaterThanOrEqual(POSTER_WALL_CONFIG.minCellsPerRow)
      }

      // Row sizes stay balanced within a family, so a trailing poster never
      // becomes a row of its own.
      for (const kind of ['portrait', 'landscape'] as const) {
        const sizes = layout.rows.filter((row) => row.kind === kind).map((row) => row.cells.length)
        if (sizes.length < 2) continue
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
      }

      // Every poster is still laid out exactly once.
      expect(layout.rows.flatMap((row) => row.cells)).toHaveLength(89)
    }
  })

  it('makes every row at least one viewport wide, so no screen repeats a period', () => {
    for (const viewport of VIEWPORTS) {
      const aspects = mixedAspects(89)
      const layout = layoutPosterWall(aspects, viewport, {
        overscanRows: POSTER_WALL_CONFIG.dragOverscanRows,
      })
      for (const row of layout.rows) {
        // A narrower period wraps inside the viewport and shows the same
        // artwork twice side by side; the row plan spends more cells instead.
        expect(row.period).toBeGreaterThanOrEqual(
          viewport.width * POSTER_WALL_CONFIG.minPeriodViewports - 1,
        )
      }
      // The stack still covers the viewport, so the fix never trades vertical
      // repetition for horizontal repetition.
      expect(layout.rows.length).toBeGreaterThanOrEqual(
        posterWallRowCount(89, viewport),
      )
    }
  })

  it('drifts landscape rows a little faster than portrait rows', () => {
    const layout = layoutPosterWall(mixedAspects(89), { width: 1220, height: 900 })
    const speeds = (kind: 'portrait' | 'landscape'): number[] =>
      layout.rows.filter((row) => row.kind === kind).map((row) => row.speed)
    const portrait = speeds('portrait')
    const landscape = speeds('landscape')
    expect(portrait.length).toBeGreaterThan(0)
    expect(landscape.length).toBeGreaterThan(0)

    // The families average different paces: landscape rows are slightly faster.
    // Per-row jitter still varies each row, so individual rows may interleave.
    const average = (values: number[]): number =>
      values.reduce((sum, value) => sum + value, 0) / values.length
    expect(average(landscape)).toBeGreaterThan(average(portrait))
    // …but only slightly: the same base speed, scaled by the configured factor.
    const factor = POSTER_WALL_CONFIG.landscapeSpeedFactor
    expect(factor).toBeGreaterThan(1)
    expect(factor).toBeLessThan(1.5)
  })

  it('keeps gaps and sizes constant while rows drift', () => {    const layout = layoutPosterWall(mixedAspects(89), { width: 1220, height: 900 })
    for (const row of layout.rows) {
      // Constant poster height per row, and constant gaps between neighbours.
      expect(new Set(row.cells.map((cell) => cell.height))).toEqual(new Set([row.height]))
      for (let step = 0; step <= 8; step += 1) {
        const offset = (row.period * step) / 8
        const boxes = row.cells
          .map((cell) => ({
            x: posterWallWrap(cell.x + offset, row.period),
            half: cell.width / 2,
          }))
          .sort((left, right) => left.x - right.x)
        for (let index = 1; index < boxes.length; index += 1) {
          const previous = boxes[index - 1]
          const current = boxes[index]
          if (previous === undefined || current === undefined) continue
          const gap = current.x - current.half - (previous.x + previous.half)
          // The wrap seam equals the in-row gap, so the spacing never changes.
          expect(Math.abs(gap - POSTER_WALL_CONFIG.gapX)).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('scrolls endlessly: a row repeats exactly after one period', () => {
    const layout = layoutPosterWall(mixedAspects(89), { width: 1220, height: 900 })
    const row = layout.rows[0]
    expect(row).toBeDefined()
    if (row === undefined) return

    const periodMs = (row.period / row.speed) * 1000
    expect(advancePosterWallOffset(0, row, periodMs)).toBeCloseTo(0, 4)
    expect(advancePosterWallOffset(0, row, periodMs / 2)).toBeCloseTo(row.period / 2, 3)
    expect(posterWallWrap(-5, row.period)).toBeCloseTo(row.period - 5, 5)
    const wrapped = advancePosterWallOffset(row.period - 1, row, 1000)
    expect(wrapped).toBeGreaterThanOrEqual(0)
    expect(wrapped).toBeLessThan(row.period)

    // A rightward row (odd index) moves the other way.
    const reverse = layout.rows[1]
    expect(reverse).toBeDefined()
    if (reverse === undefined) return
    expect(advancePosterWallOffset(reverse.period - 1, reverse, 200)).toBeLessThan(reverse.period - 1)
  })

  it('keeps rows still when the zoomed-out plane asks for one more copy', () => {
    // A half-period anchor re-centres the row whenever the copy count changes,
    // which slid every poster half a poster sideways mid-zoom and made the
    // artwork under the pointer look swapped.
    for (const period of [420, 700, 1196]) {
      for (const width of [390, 879, 1220, 2400]) {
        const copies = posterWallRowCopies(period, width)
        const offsets = Array.from({ length: copies }, (_, copy) =>
          posterWallCopyOffset(copies, copy),
        )
        // Whole periods only: a copy never sits off the grid.
        for (const offset of offsets) expect(Number.isInteger(offset)).toBe(true)

        // Adding copies extends the ends instead of shifting the row: every
        // offset already rendered keeps its value (an earlier copy slides by
        // whole periods at most, which is invisible on a periodic row).
        const wider = Array.from({ length: copies + 1 }, (_, copy) =>
          posterWallCopyOffset(copies + 1, copy),
        )
        for (let copy = 0; copy < copies; copy += 1) {
          const moved = (wider[copy] ?? 0) - (offsets[copy] ?? 0)
          expect(Number.isInteger(moved)).toBe(true)
          // Same screen position: the shifted copy shows identical artwork.
          expect(posterWallWrap((offsets[copy] ?? 0) * period, period)).toBeCloseTo(0, 6)
        }

        // Both edges stay covered at every drift offset.
        const low = Math.min(...offsets)
        const high = Math.max(...offsets)
        expect(low * period - period / 2).toBeLessThanOrEqual(-width / 2)
        expect((high + 1) * period - period / 2).toBeGreaterThanOrEqual(width / 2)
      }
    }
  })

  it('tiles the row stack symmetrically so zooming out never slides the rows', () => {
    for (const periodY of [600, 1088, 1800]) {
      for (const needed of [400, 893, 1400, 2400]) {
        const tiles = posterWallTileCount(needed, periodY)
        // An even stack cannot be centred on a whole period.
        expect(tiles % 2).toBe(1)

        const middle = (tiles - 1) / 2
        const offsets = Array.from({ length: tiles }, (_, tile) =>
          posterWallTileOffset(tiles, tile),
        )
        for (const offset of offsets) expect(Number.isInteger(offset)).toBe(true)
        // Symmetric about the wall center, so extra tiles appear above *and*
        // below rather than moving the existing ones.
        expect(offsets[0]).toBeCloseTo(-middle, 6)
        expect(offsets[offsets.length - 1]).toBeCloseTo(middle, 6)

        // The stack still covers the whole plane height.
        expect(-periodY / 2 - middle * periodY).toBeLessThanOrEqual(-needed / 2)
        expect(periodY / 2 + middle * periodY).toBeGreaterThanOrEqual(needed / 2)
      }
    }
    // A plane shorter than one period needs a single tile, as before.
    expect(posterWallTileCount(900, 1800)).toBe(1)
  })

  it('adds overscan rows and reports the vertical wrap period', () => {
    const viewport = { width: 1220, height: 900 }
    const aspects = mixedAspects(89)
    const base = layoutPosterWall(aspects, viewport)
    const panned = layoutPosterWall(aspects, viewport, {
      overscanRows: POSTER_WALL_CONFIG.dragOverscanRows,
    })

    // More rows than the viewport needs, at the same size, so vertical panning
    // reveals extra rows without resizing any poster.
    expect(panned.rows.length).toBeGreaterThan(base.rows.length)
    expect(panned.rowHeight).toBe(base.rowHeight)
    expect(panned.height).toBeGreaterThan(viewport.height)
    expect(panned.rows.flatMap((row) => row.cells)).toHaveLength(89)

    // The wrap period leaves exactly the usual row gap at the seam.
    const pitch = panned.rowHeight + POSTER_WALL_CONFIG.gapY
    expect(panned.periodY).toBe(panned.rows.length * pitch)
    expect(panned.periodY - (panned.height + POSTER_WALL_CONFIG.gapY)).toBeCloseTo(0, 5)

    // Overscan never invents rows beyond the posters that exist.
    const tiny = layoutPosterWall([0.72, 0.72], viewport, { overscanRows: 5 })
    expect(tiny.rows.length).toBeLessThanOrEqual(2)
    expect(tiny.periodY).toBe(tiny.rows.length * (tiny.rowHeight + POSTER_WALL_CONFIG.gapY))
  })

  it('keeps every row wide enough for the zoomed-out plane', () => {
    const viewport = { width: 1220, height: 900 }
    const normal = layoutPosterWall(mixedAspects(89), viewport)
    const zoomedOut = layoutPosterWall(mixedAspects(89), viewport, {
      copyWidth: viewport.width / POSTER_WALL_CONFIG.zoomMin,
    })

    // A scaled plane shows more width, so each row needs more tiling copies.
    for (const row of zoomedOut.rows) {
      expect((row.copies - 2) * row.period).toBeGreaterThanOrEqual(
        viewport.width / POSTER_WALL_CONFIG.zoomMin,
      )
    }
    const copies = (layout: typeof normal): number =>
      layout.rows.reduce((sum, row) => sum + row.copies, 0)
    expect(copies(zoomedOut)).toBeGreaterThanOrEqual(copies(normal))

    // Zoom is a transform, so the clamp still holds the configured limits.
    expect(clampPosterWallZoom(99)).toBe(POSTER_WALL_CONFIG.zoomMax)
    expect(clampPosterWallZoom(0)).toBe(POSTER_WALL_CONFIG.zoomMin)
    expect(clampPosterWallZoom(Number.NaN)).toBe(1)
  })

  it('stops wall controls and camera gestures at 60% while allowing a smaller portrait fit', () => {
    const camera = new Camera()
    camera.zoomTo(0.1)
    expect(camera.targetZoom).toBe(0.6)
    expect(clampPosterWallZoom(0.1)).toBe(camera.targetZoom)
    camera.minZoom = 0.08
    camera.zoomTo(0.01)
    expect(camera.targetZoom).toBe(0.08)
  })

  it('zooms a two-finger pinch by how far the fingers spread', () => {
    // Spreading the fingers doubles the zoom; bringing them together halves it.
    expect(posterWallPinchZoom(1, 200, 400)).toBeCloseTo(2, 6)
    expect(posterWallPinchZoom(1.2, 300, 150)).toBeCloseTo(0.6, 6)
    // An unchanged spread leaves the zoom alone.
    expect(posterWallPinchZoom(0.8, 250, 250)).toBeCloseTo(0.8, 6)
    // A pinch can never pass the same bounds as the buttons and the wheel.
    expect(posterWallPinchZoom(1, 200, 4000)).toBe(POSTER_WALL_CONFIG.zoomMax)
    expect(posterWallPinchZoom(1, 200, 1)).toBe(POSTER_WALL_CONFIG.zoomMin)
    // A degenerate start (no spread measured yet) is a no-op, not a jump.
    expect(posterWallPinchZoom(1.1, 0, 400)).toBeCloseTo(1.1, 6)
    expect(posterWallPinchZoom(1.1, 200, 0)).toBeCloseTo(1.1, 6)
  })

  it('sizes posters from their aspect and keeps a single-family wall filled', () => {
    const rowHeight = posterWallRowHeight({ width: 1220, height: 900 })
    expect(posterWallBubble(1.4, rowHeight).width).toBeGreaterThan(
      posterWallBubble(0.7, rowHeight).width,
    )
    expect(posterWallBubble(0.1, rowHeight).width).toBe(
      Math.round(POSTER_WALL_CONFIG.minWidthRatio * rowHeight),
    )
    expect(posterWallBubble(9, rowHeight).width).toBe(
      Math.round(POSTER_WALL_CONFIG.maxWidthRatio * rowHeight),
    )
    expect(posterWallBubble(null, rowHeight).width).toBe(
      posterWallBubble(POSTER_WALL_DEFAULT_ASPECT, rowHeight).width,
    )

    // All-portrait wall: every row is a portrait row (no empty landscape rows).
    const portraitOnly = layoutPosterWall(
      Array.from({ length: 40 }, () => 0.7),
      { width: 1220, height: 900 },
    )
    expect(portraitOnly.rows.every((row) => row.kind === 'portrait')).toBe(true)
    expect(portraitOnly.rows.every((row) => row.cells.length > 0)).toBe(true)

    // Row families alternate from the configured start when both exist.
    const kinds = posterWallRowKinds(5, 10, 10)
    expect(kinds[0]).toBe(POSTER_WALL_CONFIG.portraitFirst ? 'portrait' : 'landscape')
    for (let index = 1; index < kinds.length; index += 1) {
      expect(kinds[index]).not.toBe(kinds[index - 1])
    }

    // Row count never exceeds the number of posters available.
    expect(posterWallRowCount(3, { width: 1220, height: 900 })).toBeLessThanOrEqual(3)
  })
})
