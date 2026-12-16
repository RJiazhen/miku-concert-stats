/**
 * Poster wall marquee layout for `/series/wall`.
 *
 * The wall is a stack of horizontal rows that drift slowly sideways and never
 * end, with adjacent rows moving in opposite directions. **Vertical and
 * horizontal posters alternate row by row**, every row is filled with posters of
 * a similar aspect ratio, and two tours that share one poster image are kept in
 * different rows so the same artwork never sits side by side.
 *
 * Posters keep a constant size inside a row and the gaps are constant — there is
 * no lens and no hover zoom. Rows wrap horizontally by their own period and the
 * row stack wraps vertically by `periodY`, so dragging or wheel-scrolling looks
 * endless in both directions. Zoom is a transform on the whole wall plane between
 * `zoomMin` and `zoomMax`, so it never changes the layout or the poster sizes in
 * wall space.
 *
 * ## Tuning
 *
 * Everything adjustable lives in `POSTER_WALL_CONFIG` below: the gaps, the drift
 * speed, the row size, the zoom limits, and the control-bar idle timeout. Wall
 * copy lives in `i18n/modules/series.ts`.
 */

import { DEFAULT_WALL_ROWS, MIN_ZOOM, WALL_DRIFT } from '../packages/poster-wall/src/wall/config.ts'

/** User-tunable wall configuration. Change these to retune the wall. */
export const POSTER_WALL_CONFIG = {
  rowCount: DEFAULT_WALL_ROWS,
  /** Horizontal gap between two posters in a row, in pixels. */
  gapX: 14,
  /** Vertical gap between two rows, in pixels. */
  gapY: 18,
  /** Drift speed of a row, in pixels per second, at normal zoom. */
  speed: WALL_DRIFT,
  /** Per-row speed variation as a share of `speed`, so rows do not lockstep. */
  speedJitter: 0.2,
  /**
   * Extra speed for landscape rows, as a multiplier on `speed` (portrait rows
   * keep `speed` unchanged). A wide poster sweeps a long row period, so it needs
   * a little more pace to read as the same motion.
   */
  landscapeSpeedFactor: 1.12,
  /** Row height as a share of the viewport width. */
  rowHeightWidthRatio: 0.15,
  /** Row height as a share of the viewport height, so tall screens fill too. */
  rowHeightHeightRatio: 0.14,
  /** Bounds for the row height, in pixels. */
  minRowHeight: 104,
  maxRowHeight: 236,
  /** Narrowest / widest poster box, as a multiple of the row height. */
  minWidthRatio: 0.5,
  maxWidthRatio: 2.1,
  /** Whether row 0 shows vertical posters (`true`) or horizontal ones. */
  portraitFirst: true,
  /**
   * Fewest posters a row may hold. A family never takes more rows than it can
   * fill this way, so a row is never one poster repeated across the screen.
   */
  minCellsPerRow: 2,
  /**
   * Shortest row period, as a multiple of the viewport width. A row repeats its
   * posters every `period` pixels, so a period narrower than the viewport shows
   * the same artwork twice on one screen. The layout gives a family fewer rows
   * whenever it needs wider rows to reach this.
   */
  minPeriodViewports: 1,
  /** Pause a row while the pointer is over one of its posters. */
  hoverPausesRow: true,
  /** Page zoom limits and the step used by the − / + buttons. */
  zoomMin: MIN_ZOOM,
  zoomMax: 2.2,
  zoomStep: 0.15,
  /** Time constant (ms) for the zoom glide after a button / key / pinch step. */
  zoomSmoothingMs: 100,
  /** Idle time (ms) before the top-left control bar hides itself. */
  barIdleMs: 4000,
  /**
   * Idle time (ms) before the expanded control bar folds back to its hamburger.
   * Shorter than `barIdleMs`, so an idle visitor sees the menu close before the
   * whole bar disappears.
   */
  barCollapseMs: 2500,
  /** Extra rows kept outside the viewport so zooming out and panning never show a seam. */
  dragOverscanRows: 2,
  /**
   * Extra margin (px) around the viewport that still counts as "on screen" when
   * picking which posters download first.
   */
  loadMarginPx: 120,
  /**
   * How long (ms) the viewport-only load window lasts. Posters on screen start
   * downloading immediately; everything else waits this long, so the visible
   * wall fills in before the rest competes for bandwidth.
   */
  viewportLoadDelayMs: 900,
  /** Pointer travel (px) before a press becomes a drag instead of a click. */
  dragThreshold: 6,
  /** Time constant (ms) for the momentum that follows a drag release. */
  dragMomentumMs: 320,
} as const

/** Aspect (width ÷ height) assumed until a poster’s natural size is known. */
export const POSTER_WALL_DEFAULT_ASPECT = 0.72

/** Aspect at or above which a poster counts as horizontal (landscape). */
export const POSTER_WALL_LANDSCAPE_ASPECT = 1

/** Viewport the layout is computed for. */
export type PosterWallViewport = {
  width: number
  height: number
}

/** Row family, which decides the alternation pattern. */
export type PosterWallKind = 'portrait' | 'landscape'

/** One poster inside a row; `x` is its center inside one row period. */
export type PosterWallCell = {
  /** Tour index this poster belongs to. */
  index: number
  /** Center X in the row period. */
  x: number
  /** Packed box width. */
  width: number
  /** Packed box height (the row height). */
  height: number
}

/** One drifting row of posters. */
export type PosterWallRow = {
  /** Stable row number (0 at the top). */
  index: number
  /** Whether this row holds vertical or horizontal posters. */
  kind: PosterWallKind
  /** Row height in pixels. */
  height: number
  /** Width of one copy of the row; the row repeats every `period`. */
  period: number
  /** Drift direction: `-1` leftwards, `1` rightwards (alternating rows). */
  direction: 1 | -1
  /** Drift speed in pixels per second (always positive). */
  speed: number
  /** Row center Y measured from the top of the wall. */
  y: number
  /** How many copies of the row to render so it always spans the viewport. */
  copies: number
  cells: PosterWallCell[]
}

/** Whole wall: drifting rows plus the box they occupy. */
export type PosterWallLayout = {
  rows: PosterWallRow[]
  /** Height of the stacked rows, from the top of the first to the bottom of the last. */
  height: number
  /** Height of a single row. */
  rowHeight: number
  /**
   * Vertical distance after which the row stack repeats. Panning wraps by this
   * period, which is what makes the wall endless vertically as well.
   */
  periodY: number
}

/** Inputs the layout needs besides the aspects. */
export type PosterWallOptions = {
  /** Poster identity per tour (poster file), used to keep duplicates apart. */
  keys?: readonly string[]
  /**
   * Extra rows kept outside the visible viewport, so zooming out and panning
   * vertically never reveals a seam. Poster size is unaffected.
   */
  overscanRows?: number
  /**
   * Width one row has to cover. Normally the viewport width; pass a wider value
   * when the wall can be zoomed out (a scaled plane shows more of it).
   */
  copyWidth?: number
}

/** Screen-space box of one poster (viewport coordinates, not wall space). */
export type PosterWallRect = {
  left: number
  top: number
  width: number
  height: number
}

/**
 * One poster picked on the wall. The page turns it into the tour dialog and
 * morphs the poster from `rect` into the dialog (and back on close).
 */
export type PosterWallPick = {
  /** Tour whose details open. */
  tourId: string
  /** Rendered copy that was clicked, so only that copy is lifted. */
  key: string
  /** Row to freeze while the dialog is open, keeping the slot still. */
  rowIndex: number
  /** Poster box at click time, used for the open/close flight. */
  rect: PosterWallRect
  /**
   * Corner radius (px) the wall paints on that poster. The dialog divides it by
   * the flight's starting scale, so the corners keep their on-screen size at the
   * start of the flight instead of snapping to the dialog's larger radius.
   */
  radius: number
}

/** Safe aspect: finite and positive, otherwise the default poster aspect. */
const aspectOf = (aspect: number | null | undefined): number => {
  if (aspect == null || !Number.isFinite(aspect) || aspect <= 0) return POSTER_WALL_DEFAULT_ASPECT
  return aspect
}

/** Stable pseudo-random value in `[0, 1)` for a row index. */
const hashUnit = (index: number): number => {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Clamps a zoom level into the configured bounds. */
export const clampPosterWallZoom = (zoom: number): number => {
  if (!Number.isFinite(zoom)) return 1
  return Math.min(POSTER_WALL_CONFIG.zoomMax, Math.max(POSTER_WALL_CONFIG.zoomMin, zoom))
}

/**
 * Zoom for a two-finger pinch: the zoom the gesture started from, scaled by how
 * far the fingers spread since then. Spreading from 200 px to 400 px doubles the
 * zoom, and the result stays inside the same bounds as every other zoom input.
 */
export const posterWallPinchZoom = (
  startZoom: number,
  startDistance: number,
  distance: number,
): number => {
  if (!(startDistance > 0) || !Number.isFinite(distance) || distance <= 0) {
    return clampPosterWallZoom(startZoom)
  }
  return clampPosterWallZoom(startZoom * (distance / startDistance))
}

/** Wraps `x` into `[0, period)`. */
export const posterWallWrap = (x: number, period: number): number => {
  if (!Number.isFinite(period) || period <= 0) return 0
  const wrapped = x % period
  return wrapped < 0 ? wrapped + period : wrapped
}

/** Row height at normal zoom for a viewport. */
export const posterWallRowHeight = (viewport: PosterWallViewport): number => {
  const byWidth = viewport.width * POSTER_WALL_CONFIG.rowHeightWidthRatio
  const byHeight = viewport.height * POSTER_WALL_CONFIG.rowHeightHeightRatio
  return Math.round(
    Math.min(
      POSTER_WALL_CONFIG.maxRowHeight,
      Math.max(POSTER_WALL_CONFIG.minRowHeight, byWidth, byHeight),
    ),
  )
}

/** Poster box inside a row: width from the artwork’s aspect, height = the row. */
export const posterWallBubble = (
  aspect: number | null | undefined,
  rowHeight: number,
): { width: number; height: number } => {
  const width = rowHeight * aspectOf(aspect)
  return {
    width: Math.round(
      Math.min(
        POSTER_WALL_CONFIG.maxWidthRatio * rowHeight,
        Math.max(POSTER_WALL_CONFIG.minWidthRatio * rowHeight, width),
      ),
    ),
    height: rowHeight,
  }
}

/** Copies needed so a row spans the given width at every drift offset. */
export const posterWallRowCopies = (period: number, width: number): number => {
  if (period <= 0) return 1
  return Math.max(2, Math.ceil(width / period) + 2)
}

/**
 * Horizontal offset of one rendered copy, in row periods, relative to the
 * wrapped base.
 *
 * The anchor is a **whole** period, never a half one: when the zoomed-out plane
 * needs one more copy of a row, the extra copy extends the end instead of
 * re-centring the row, so every poster stays exactly where it was. A half-period
 * anchor slid the whole row by half a poster whenever the count changed, which
 * made the artwork under the pointer look like it swapped mid-zoom.
 */
export const posterWallCopyOffset = (copies: number, copy: number): number =>
  copy - Math.floor(Math.max(1, copies) / 2)

/**
 * Row-stack tiles needed to cover `needed` px of plane height, for a stack that
 * repeats every `periodY`.
 *
 * Always **odd** and symmetric about the wall center (`-J … J`), so covering a
 * taller zoomed-out plane adds a tile above *and* below without moving the ones
 * already there. An even count cannot be centred on a whole period, and shifting
 * by half a period would swap the rows under the viewport.
 */
export const posterWallTileCount = (needed: number, periodY: number): number => {
  if (!(periodY > 0) || !(needed > periodY)) return 1
  return 2 * Math.ceil((needed - periodY) / (2 * periodY)) + 1
}

/**
 * Vertical offset of one tile, in `periodY`s, relative to the stack center.
 * `tiles` comes from `posterWallTileCount`, so this is always a whole number.
 */
export const posterWallTileOffset = (tiles: number, tile: number): number =>
  tile - (Math.max(1, tiles) - 1) / 2

/** Row family of one poster: horizontal art is landscape, everything else portrait. */
export const posterWallKindOf = (aspect: number | null | undefined): PosterWallKind =>
  aspectOf(aspect) >= POSTER_WALL_LANDSCAPE_ASPECT ? 'landscape' : 'portrait'

/**
 * Row count that fills the viewport, while leaving every row at least one
 * poster. The row height is fixed, so this is the number of rows a visitor sees
 * at 100%.
 */
export const posterWallRowCount = (
  count: number,
  viewport: PosterWallViewport,
): number => {
  if (count === 0) return 0
  const rowHeight = posterWallRowHeight(viewport)
  const wanted = Math.ceil(
    (viewport.height + POSTER_WALL_CONFIG.gapY) / (rowHeight + POSTER_WALL_CONFIG.gapY),
  )
  return Math.max(1, Math.min(count, Math.max(1, wanted)))
}

/** Per-family minimum cells a row needs, so its period covers enough width. */
export type PosterWallRowCells = {
  /** Cells a portrait row needs before its period reaches the target width. */
  portrait?: number
  /** Cells a landscape row needs before its period reaches the target width. */
  landscape?: number
}

/**
 * Row families from top to bottom.
 *
 * Both families alternate from the configured start, but a family never takes
 * more rows than it can fill with the cells its rows need: leftover rows go to
 * the other family. A family’s cell requirement (`cells`) is the count its rows
 * need for a period at least one viewport wide — with too many rows a family’s
 * period shrinks below the screen and the same artwork shows up twice side by
 * side. Without that input, `minCellsPerRow` is used.
 */
export const posterWallRowKinds = (
  rowCount: number,
  portraitCount: number,
  landscapeCount: number,
  cells: PosterWallRowCells = {},
): PosterWallKind[] => {
  if (rowCount <= 0) return []
  if (portraitCount === 0 && landscapeCount === 0) return []

  const needed = (value: number | undefined): number =>
    Math.max(POSTER_WALL_CONFIG.minCellsPerRow, Math.round(value ?? POSTER_WALL_CONFIG.minCellsPerRow))
  /** Rows a family can fill at its required density (0 when it has no posters). */
  const budget = (count: number, minimum: number | undefined): number =>
    count === 0 ? 0 : Math.max(1, Math.floor(count / needed(minimum)))
  /** Rows a family can still split into, keeping `minCellsPerRow` posters each. */
  const maxRows = (count: number): number =>
    count === 0 ? 0 : Math.max(1, Math.floor(count / POSTER_WALL_CONFIG.minCellsPerRow))

  const portraitDensity = needed(cells.portrait)
  const landscapeDensity = needed(cells.landscape)
  let portraitRows: number = Math.min(budget(portraitCount, cells.portrait), rowCount)
  let landscapeRows: number = Math.min(budget(landscapeCount, cells.landscape), rowCount)

  // A wide enough period is the goal, but a stack shorter than the viewport
  // repeats vertically and reads worse. Grow rows until the stack fills the
  // viewport, as long as every row keeps at least `minCellsPerRow` posters.
  while (portraitRows + landscapeRows < rowCount) {
    const roomPortrait = maxRows(portraitCount) - portraitRows
    const roomLandscape = maxRows(landscapeCount) - landscapeRows
    if (roomPortrait <= 0 && roomLandscape <= 0) break
    // Prefer the family furthest below its ideal density.
    const portraitGap = portraitRows / portraitDensity
    const landscapeGap = landscapeRows / landscapeDensity
    if (roomPortrait > 0 && (roomLandscape <= 0 || portraitGap <= landscapeGap)) portraitRows += 1
    else landscapeRows += 1
  }

  const kinds: PosterWallKind[] = []
  let wantPortrait: boolean = POSTER_WALL_CONFIG.portraitFirst
  while (kinds.length < rowCount && (portraitRows > 0 || landscapeRows > 0)) {
    const preferred: PosterWallKind = wantPortrait ? 'portrait' : 'landscape'
    const available: number = preferred === 'portrait' ? portraitRows : landscapeRows
    const pick: PosterWallKind =
      available > 0 ? preferred : preferred === 'portrait' ? 'landscape' : 'portrait'
    const remaining: number = pick === 'portrait' ? portraitRows : landscapeRows
    if (remaining <= 0) break
    kinds.push(pick)
    if (pick === 'portrait') portraitRows -= 1
    else landscapeRows -= 1
    // Flip only when the other family can still take a row.
    const other: number = pick === 'portrait' ? landscapeRows : portraitRows
    if (other > 0) wantPortrait = pick !== 'portrait'
  }
  return kinds
}

/**
 * Distributes one family’s posters into its rows, keeping the rows balanced.
 *
 * Every poster goes to the emptiest row that does not already hold its artwork
 * id, so:
 * 1. **Posters sharing one image land on different rows** — the row that holds
 *    the image is skipped for its duplicates.
 * 2. **Row sizes differ by at most one**, which is what stops a lone trailing
 *    poster from becoming a row of sixteen copies of itself.
 *
 * Posters are offered in aspect order, so each row still receives a narrow band
 * of shapes.
 */
const distributeIntoRows = (
  indices: readonly number[],
  keysOf: (index: number) => string,
  rowCount: number,
): number[][] => {
  const rows: number[][] = Array.from({ length: rowCount }, () => [])
  if (rowCount <= 0 || indices.length === 0) return rows

  const holdsKey = (row: readonly number[], key: string): boolean =>
    row.some((index) => keysOf(index) === key)

  /** Emptiest row that does not already hold `key`; the emptiest row otherwise. */
  const targetRowFor = (key: string): number => {
    let free = -1
    let fallback = 0
    for (let row = 0; row < rowCount; row += 1) {
      const size = rows[row]?.length ?? 0
      if (size < (rows[fallback]?.length ?? 0)) fallback = row
      if (holdsKey(rows[row] ?? [], key)) continue
      if (free < 0 || size < (rows[free]?.length ?? 0)) free = row
    }
    return free >= 0 ? free : fallback
  }

  for (const index of indices) {
    rows[targetRowFor(keysOf(index))]?.push(index)
  }

  return rows
}

/**
 * Lays the posters out as drifting rows.
 *
 * 1. split posters by family (vertical / horizontal art);
 * 2. pick a row count that fills the viewport, plus optional overscan rows
 *    outside it (so zooming out and vertical panning show no seam);
 * 3. sort each family by aspect ratio and chunk it into its rows, so a row keeps
 *    one rhythm;
 * 4. swap copies that share a poster image into different rows;
 * 5. alternate the drift direction per row — over an even row count, so the
 *    vertical wrap seam also alternates — and add tiling copies.
 *
 * Zoom is not part of the layout: the rendered wall is scaled as one plane, so
 * posters keep the size, spacing, and rows computed here.
 */
export const layoutPosterWall = (
  aspects: readonly (number | null | undefined)[],
  viewport: PosterWallViewport,
  options: PosterWallOptions = {},
): PosterWallLayout => {
  const count = aspects.length
  if (count === 0) return { rows: [], height: 0, rowHeight: 0, periodY: 0 }
  const keysOf = (index: number): string => options.keys?.[index] ?? `tour-${index}`

  const portraits: number[] = []
  const landscapes: number[] = []
  aspects.forEach((aspect, index) => {
    if (posterWallKindOf(aspect) === 'landscape') landscapes.push(index)
    else portraits.push(index)
  })
  const sorted = (indices: readonly number[]): number[] =>
    [...indices].sort(
      (left, right) => aspectOf(aspects[left]) - aspectOf(aspects[right]) || left - right,
    )

  const rowCount = posterWallRowCount(count, viewport)
  if (rowCount === 0) return { rows: [], height: 0, rowHeight: 0, periodY: 0 }
  const overscanRows = Math.max(0, Math.round(options.overscanRows ?? 0))

  const rowHeight = posterWallRowHeight(viewport)
  const copyWidth = Math.max(viewport.width, options.copyWidth ?? viewport.width)

  /**
   * Cells a row of this family needs for a period at least
   * `minPeriodViewports` viewport widths wide. A narrower period would wrap
   * inside one screen and show the same artwork twice.
   */
  const cellsForPeriod = (indices: readonly number[]): number => {
    if (indices.length === 0) return POSTER_WALL_CONFIG.minCellsPerRow
    const target = viewport.width * POSTER_WALL_CONFIG.minPeriodViewports
    const averageAspect =
      indices.reduce((sum, index) => sum + aspectOf(aspects[index]), 0) / indices.length
    const cellWidth = rowHeight * averageAspect + POSTER_WALL_CONFIG.gapX
    return Math.max(POSTER_WALL_CONFIG.minCellsPerRow, Math.ceil(target / Math.max(1, cellWidth)))
  }
  const portraitCells = cellsForPeriod(portraits)
  const landscapeCells = cellsForPeriod(landscapes)
  const portraitOrder = sorted(portraits)
  const landscapeOrder = sorted(landscapes)

  /**
   * Builds up to `target` rows: picks the row families, splits each family
   * across its rows, and packs every row into cells. A family that runs out of
   * posters early yields fewer rows, which the caller accounts for.
   */
  const buildRows = (target: number): { rows: PosterWallRow[]; height: number } => {
    const kinds = posterWallRowKinds(target, portraits.length, landscapes.length, {
      portrait: portraitCells,
      landscape: landscapeCells,
    })

    const rowsOfKind = (kind: PosterWallKind): number =>
      kinds.filter((rowKind) => rowKind === kind).length
    const portraitRows = rowsOfKind('portrait')
    const landscapeRows = rowsOfKind('landscape')
    const portraitChunks =
      portraitRows > 0 ? distributeIntoRows(portraitOrder, keysOf, portraitRows) : []
    const landscapeChunks =
      landscapeRows > 0 ? distributeIntoRows(landscapeOrder, keysOf, landscapeRows) : []

    const cursors: Record<PosterWallKind, number> = { portrait: 0, landscape: 0 }
    const built: PosterWallRow[] = []
    let y = 0
    for (const kind of kinds) {
      const pool = kind === 'portrait' ? portraitChunks : landscapeChunks
      const indices = pool[cursors[kind]] ?? []
      cursors[kind] += 1
      if (indices.length === 0) continue

      const cells: PosterWallCell[] = []
      let x = 0
      for (const index of indices) {
        const bubble = posterWallBubble(aspects[index], rowHeight)
        cells.push({ index, x: x + bubble.width / 2, width: bubble.width, height: bubble.height })
        x += bubble.width + POSTER_WALL_CONFIG.gapX
      }
      const period = Math.max(1, x)
      const jitter = hashUnit(built.length + 7)
      built.push({
        index: built.length,
        kind,
        height: rowHeight,
        period,
        // Adjacent rows drift opposite ways (and the count stays even, so the
        // vertical wrap seam alternates too).
        direction: built.length % 2 === 0 ? -1 : 1,
        speed:
          Math.round(
            POSTER_WALL_CONFIG.speed *
              (kind === 'landscape' ? POSTER_WALL_CONFIG.landscapeSpeedFactor : 1) *
              (1 + (jitter - 0.5) * 2 * POSTER_WALL_CONFIG.speedJitter) *
              10,
          ) / 10,
        y: y + rowHeight / 2,
        copies: posterWallRowCopies(period, copyWidth),
        cells,
      })
      y += rowHeight + POSTER_WALL_CONFIG.gapY
    }
    return { rows: built, height: Math.max(0, y - POSTER_WALL_CONFIG.gapY) }
  }

  // Directions alternate row by row and the row stack wraps vertically, so the
  // last row also borders the first one. That is only possible with an even row
  // count: an odd stack leaves two same-direction rows at the seam, and they
  // read as one wide row drifting left. Aim for an even count (add a row when
  // there are posters for it, otherwise drop one), then step down again if a
  // family ran out of posters before reaching the target.
  const wanted = Math.min(count, rowCount + overscanRows * 2)
  let target = wanted
  if (target % 2 === 1) {
    target = target + 1 <= count ? target + 1 : target - 1 >= 1 ? target - 1 : target
  }
  let built = buildRows(target)
  while (built.rows.length > 2 && built.rows.length % 2 === 1) {
    target -= 1
    built = buildRows(target)
  }
  const { rows } = built

  // The seam gap equals the in-row gap, so wrapping by this period keeps the
  // spacing uniform at the wrap point.
  const periodY = rows.length * (rowHeight + POSTER_WALL_CONFIG.gapY)
  return {
    rows,
    height: built.height,
    rowHeight,
    periodY,
  }
}

/**
 * Advances one row by `deltaMs` at its own speed and direction, keeping the
 * offset inside one period. Extracted so the wrap behaviour is testable.
 */
export const advancePosterWallOffset = (
  offset: number,
  row: Pick<PosterWallRow, 'speed' | 'direction' | 'period'>,
  deltaMs: number,
): number => posterWallWrap(offset + ((row.speed * deltaMs) / 1000) * row.direction, row.period)
