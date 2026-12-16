/**
 * The entrance motion plan: the wall's posters assemble the portrait by filling slots.
 *
 * ### The three fixed things
 * 1. **The wall.** The showcase's own four-row wall (alternating families, the same gaps), tiled to
 *    cover the furthest framing. Every moving poster comes from it.
 * 2. **The pattern.** The portrait plan (`scripts/mosaic.ts`) is already decided. Its blocks are
 *    grouped into **slots**, and the picture is only ever built by filling slots.
 * 3. **The playback.** The frames are baked into `portrait-intro.webp`; there is no render budget.
 *
 * ### One poster, one size
 * A slot is exactly one wall cell: the wall's row height, and the width that the poster filling it
 * has on the wall. So a poster never scales — not by a pixel, at any moment. `drawFlight` crops the
 * artwork to the slot instead of resizing it, and every landing rectangle is the wall cell's own
 * size. The picture is therefore an accumulation of wall posters, not a picture with posters pasted
 * on top of it.
 *
 * ### The slot frontier
 * Slots are discovered outward from a seed at the figure's chest (a fifth of the way down, centred).
 * Its neighbours are level 1, their neighbours level 2, and so on. A slot is **locked** the moment a
 * poster is assigned to it, even before that poster arrives. Posters may only target slots, so the
 * picture grows as one continuous frontier.
 *
 * ### Which poster goes where
 * Posters are ranked by colour. A poster whose type the picture needs more of (b1) prefers a slot of
 * its own type, then falls back to a colour-neighbour search. A poster whose type is over-supplied
 * (b2) only takes its own slot with probability `P1` — high while the camera is close, falling to 1
 * at the furthest framing — and otherwise takes the nearest slot matching its colour neighbourhood,
 * possibly displacing a worse lander. Anything with no slot leaves the frame.
 *
 * ### Which posters start when
 * One poster starts per fixed interval: the poster at the centre of the opening view first, then
 * every poster that view contains, then the field expands outward from the posters already moving,
 * and from the moment the pre-emptied slots would be on screen, the expansion also grows from the
 * holes they left.
 *
 * Everything is seeded from `settings.seed`, so a rebuild is identical.
 */

import { createCanvas, loadImage, type Image } from '@napi-rs/canvas'
import Color from 'colorjs.io'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { OUTPUT_DIR, wallFile } from './posters.ts'
import type { MosaicSource } from '../src/wall/types'

/**
 * Every knob of the animation.
 *
 * The preview server exposes each one. Comments say what moving a value does, not just what it is.
 */
export type FlightSettings = {
  /** Width of one output frame. */
  frameWidth: number
  /** Share of the final frame the pattern occupies, on each axis. Small means more wall around it. */
  margin: number
  /** Frames in the animation. */
  frames: number
  /** Milliseconds each frame is shown. */
  frameDelayMs: number
  /** WebP quality of the encoded animation. */
  quality: number
  /** Seed for every random choice, so a rebuild is identical. */
  seed: number

  /** The dolly that reveals the wall. */
  camera: {
    /** How many times closer the opening frame is than the furthest one. */
    reach: number
    /** Where in the animation the camera reaches its furthest point and stops. */
    settle: number
    /**
     * Where the camera looks at the start, as a share of the figure's half-height. Positive is
     * below the figure's centre, negative above it.
     *
     * It has to open on the chest. The slot frontier starts there, so the first posters to leave
     * are the ones with slots to land in; if the opening view were elsewhere, those posters would
     * find no nearby slot, leave the frame, and the camera would be looking at a hole.
     * The chest is a fifth of the way down the figure, which is 0.6 half-heights above its centre.
     */
    startOffsetY: number
  }

  /** The wall the posters come from. */
  wall: {
    /** Rows, exactly as the showcase is asked to generate them. */
    rowCount: number
    /** Extra space around the final frame, so the wall still fills it after a pan. */
    pad: number
    /**
     * Gaps between cells, as a share of the row height.
     *
     * The live wall's gaps are world units against a row height of ~150 of them, so 8 % and 9 %.
     * Here they have to be a share: a wall cell in the pattern is only ~18 plan pixels tall, and
     * the world-unit constants would leave a lattice with more gap than poster.
     */
    rowGap: number
    posterGap: number
  }

  /** The slots the pattern is divided into. */
  slots: {
    /**
     * Poster rows over the pattern's height.
     *
     * This is the single most important number: the wall's row height *is* the pattern's row
     * height, so a poster keeps its size on the way in. More rows means a finer picture and
     * smaller posters on screen.
     */
    rows: number
    /** Narrowest slot, as a share of its height; keeps a sliver from becoming a slot. */
    minAspect: number
    /**
     * Slots filled on frame zero, as levels from the chest.
     *
     * The brief's shortcut exists for work the viewer cannot watch. Unbounded, it pre-fills most of
     * the picture and the assembly becomes a cut, so it is capped at the chest anchor.
     */
    preFillLevels: number
  }

  /** When and how fast posters move. */
  motion: {
    /** The first poster waits this long before leaving. */
    startDelay: number
    /** How much of the timeline is spent starting posters. */
    spread: number
    /** World units per unit of progress; `null` derives it from `flightFrames`. */
    speed: number | null
    /**
     * Frames a typical landing takes.
     *
     * This is the pacing knob that matters: the picture has to fill almost as fast as the wall
     * clears under it, or the camera looks at a hole where a poster has left and its pixels have
     * not arrived. Longer flights read as more graceful but open that hole wider.
     */
    flightFrames: number
    /** How much faster a poster may fly than the base speed, and therefore land early. */
    jitter: number
    /** Rise before the inward turn, as a share of the poster's height. */
    lift: number
    /** Tangential bulge of the arc, as a share of the travel distance. */
    swirl: number
    /** Overshoot of the landing settle, as a share of the slot. */
    overshoot: number
  }

  /** How a poster picks a slot. */
  assignment: {
    /** `P1`'s weight while the camera is still close. Falls to 1 at the furthest framing. */
    p1Weight: number
    /** How many slot levels past the frontier are considered candidates. */
    searchLevels: number
    /** How many locked slots a path may cross and still be considered clear. */
    maxLockedOnPath: number
    /** How many colour neighbours to scan in each direction before giving up. */
    colourSpan: number
    /**
     * How far a poster may travel to reach a slot, in wall rows.
     *
     * A poster far from the frontier that takes one of its slots is a long crossing that finishes
     * the picture in the wrong place at the wrong time. The constraint keeps the frontier's slots
     * for the posters standing over them, which is also what keeps the journeys short.
     */
    maxDistance: number
  }

  /** What a poster with no slot does. */
  exit: {
    /** Pause at the staging point before fading, as a share of the animation. */
    hold: number
    /** Length of that fade. */
    fade: number
    /** How far beyond the frame edge the staging point sits. */
    distance: number
  }
}

/** Defaults. */
export const FLIGHT_OPTIONS: FlightSettings = {
  frameWidth: 1200,
  /** The pattern fills most of the frame; the space above and below is its own silhouette. */
  margin: 0.82,
  frames: 30,
  frameDelayMs: 105,
  quality: 34,
  seed: 11,

  camera: {
    /**
     * Twenty-four times closer: the opening frame is a few posters tall, so the pull-back is the
     * dominant motion of the first half and the final framing is far wider than one row height.
     */
    reach: 14,
    settle: 0.45,
    startOffsetY: -0.6,
  },

  wall: {
    rowCount: 4,
    pad: 1.05,
    rowGap: 0.08,
    posterGap: 0.09,
  },

  slots: {
    /** Fifty-six poster rows over the figure: fine enough to read, coarse enough to be posters. */
    rows: 56,
    minAspect: 0.42,
    preFillLevels: 1,
  },

  motion: {
    startDelay: 0.04,
    spread: 0.7,
    speed: null,
    flightFrames: 2.5,
    jitter: 0.25,
    lift: 0.5,
    swirl: 0.12,
    overshoot: 0.02,
  },

  assignment: {
    p1Weight: 6,
    searchLevels: 2,
    maxLockedOnPath: 2,
    colourSpan: 10,
    maxDistance: 6,
  },

  exit: {
    hold: 0.03,
    fade: 0.04,
    distance: 1.15,
  },
}

/** What the planner needs. */
export type FlightInput = {
  /** Poster ids, in plan order. */
  posters: readonly string[]
  /** The fixed portrait plan. Read only. */
  source: MosaicSource
}

/** A rectangle in plan pixels, centred on the picture's centre. */
type Rect = { x: number; y: number; width: number; height: number }

/** A point in plan pixels, centred on the picture's centre. */
type Point = { x: number; y: number }

/** One block of the portrait, revealed with its slot. */
export type Block = Rect & {
  poster: number
  /** Progress at which it appears. */
  reveal: number
}

/** One slot: exactly one wall cell, filled by one poster. */
export type Slot = {
  rect: Rect
  /** Distance from the seed: 0 at the chest, then outward. */
  level: number
  /** Blocks inside it. */
  blocks: number[]
  /** The artwork covering most of it, used as the "matching" type. */
  type: number
  /** Whether a poster is assigned to it. */
  locked: boolean
  /** Index into `sources` of the assigned poster, or -1. */
  lander: number
  /** Whether it was filled on frame zero rather than by a flight. */
  preFilled: boolean
  /** Progress at which the camera first shows it. */
  firstVisible: number
}

/** One poster on the wall. */
export type Source = {
  poster: number
  rect: Rect
  /** Distance of the centre from the origin. */
  radius: number
}

/** One poster's movement. */
export type Flight = {
  source: number
  /** The slot it fills, or -1 when it leaves the frame. */
  slot: number
  launch: number
  span: number
  arrive: number
  c1: Point
  c2: Point
  /** Where it ends: the slot rectangle, or the off-screen staging rectangle. */
  to: Rect
  fadeStart: number
  fadeEnd: number
  /** Whether it was swapped into the picture by falling into a slot of another artwork. */
  replaced: boolean
}

/** The plan, resolved once and reused for every frame. */
export type FlightScene = {
  posters: { image: Image; aspect: number }[]
  blocks: Block[]
  slots: Slot[]
  sources: Source[]
  flights: Flight[]
  /** Flights by source index, or -1. */
  flightOfSource: number[]
  /** Wall posters removed on frame zero because they stood under the chest anchor. */
  preEmptied: Set<number>
  width: number
  height: number
  /** Plan-pixel size of the pattern. */
  portrait: { width: number; height: number }
  /** Frame pixels per plan pixel at the furthest framing. */
  settledScale: number
  /** The wall's row height in plan pixels, which is also every slot's height. */
  cellHeight: number
  /** Progress at which level 1 first appears. */
  gate: number
}

/* -------------------------------------------------------------------------------------------- */
/* Deterministic helpers                                                                         */
/* -------------------------------------------------------------------------------------------- */

/** xorshift32, so a plan is reproducible from `settings.seed`. */
const makeRandom = (seed: number): (() => number) => {
  let state = (seed >>> 0) || 0x9e3779b9
  return () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state / 0x1_0000_0000
  }
}

/** Cubic ease in and out, for the flights. */
const easeInOut = (value: number): number =>
  value < 0.5 ? 4 * value * value * value : 1 - (-2 * value + 2) ** 3 / 2

/** Linear interpolation. */
const mix = (from: number, to: number, t: number): number => from + (to - from) * t

/** Clamps into 0–1. */
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))

/** Centre of a rectangle. */
const centreOf = (rect: Rect): Point => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })

/** Whether a point lies inside a rectangle. */
const contains = (rect: Rect, point: Point): boolean =>
  point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height

/** Cubic Bezier point. */
const bezier = (p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point => {
  const inverse = 1 - t
  const a = inverse * inverse * inverse
  const b = 3 * inverse * inverse * t
  const c = 3 * inverse * t * t
  const d = t * t * t
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  }
}

/**
 * Camera zoom for one frame, in frame pixels per plan pixel.
 *
 * The dolly is exponential rather than linear in zoom: that is the uniform *perceived* speed, and it
 * is what makes a constant pull-back read as constant. It stops dead at `settle`.
 */
export const cameraScaleAt = (
  scene: Pick<FlightScene, 'settledScale'>,
  settings: FlightSettings,
  progress: number,
): number => {
  const start = scene.settledScale * settings.camera.reach
  const t = clamp01(progress / Math.max(1e-6, settings.camera.settle))
  if (t >= 1) return scene.settledScale
  return start * (scene.settledScale / start) ** t
}

/** Centre the camera looks at, in plan pixels. Pans from the opening offset to the figure's centre. */
export const cameraPanAt = (
  scene: Pick<FlightScene, 'portrait'>,
  settings: FlightSettings,
  progress: number,
): Point => {
  const t = clamp01(progress / Math.max(1e-6, settings.camera.settle))
  // A share of the figure's half-height, so the opening view sits below the figure and the picture
  // rises into frame rather than being emptied under the camera.
  return { x: 0, y: settings.camera.startOffsetY * (scene.portrait.height / 2) * (1 - t) }
}

/** Progress at which the camera first shows a rectangle, found by sampling then bisecting. */
const firstVisibleOf = (
  scene: Pick<FlightScene, 'width' | 'height' | 'settledScale' | 'portrait'>,
  settings: FlightSettings,
  rect: Rect,
): number => {
  const visibleAt = (progress: number): boolean => {
    const scale = cameraScaleAt(scene, settings, progress)
    const pan = cameraPanAt(scene, settings, progress)
    const halfWidth = scene.width / (2 * scale)
    const halfHeight = scene.height / (2 * scale)
    return rect.x + rect.width >= pan.x - halfWidth
      && rect.x <= pan.x + halfWidth
      && rect.y + rect.height >= pan.y - halfHeight
      && rect.y <= pan.y + halfHeight
  }
  if (visibleAt(0)) return 0
  const steps = 200
  for (let step = 1; step <= steps; step += 1) {
    if (!visibleAt(step / steps)) continue
    let low = (step - 1) / steps
    let high = step / steps
    for (let pass = 0; pass < 12; pass += 1) {
      const middle = (low + high) / 2
      if (visibleAt(middle)) high = middle
      else low = middle
    }
    return high
  }
  return 1
}

/* -------------------------------------------------------------------------------------------- */
/* The wall                                                                                      */
/* -------------------------------------------------------------------------------------------- */

/**
 * The wall the entrance opens on.
 *
 * This mirrors `src/wall/layout.ts`: rows alternating the portrait and landscape families, each row
 * owning its own run of the aspect-sorted family, cells butted with the live wall's gaps. It is
 * re-implemented here because this is a Node build script and that module is browser code. The four
 * rows are then tiled to cover the furthest frame, which is what the live wall does as it wraps.
 *
 * @param posters Decoded artwork, indexed like a source's `poster`.
 * @param cellHeight Wall row height, in plan pixels. This is also every slot's height.
 * @param view Half-size of the furthest frame, in plan pixels.
 * @param settings The knobs in use.
 */
const buildWall = (
  posters: readonly { image: Image; aspect: number }[],
  cellHeight: number,
  view: { halfWidth: number; halfHeight: number },
  settings: FlightSettings,
): Source[] => {
  if (posters.length === 0) return []
  const rows = Math.max(2, Math.round(settings.wall.rowCount))

  const portraitArt = posters
    .map((poster, index) => ({ poster, index }))
    .filter((entry) => entry.poster.aspect < 1)
    .sort((a, b) => a.poster.aspect - b.poster.aspect)
  const landscapeArt = posters
    .map((poster, index) => ({ poster, index }))
    .filter((entry) => entry.poster.aspect >= 1)
    .sort((a, b) => a.poster.aspect - b.poster.aspect)
  const everything = posters.map((poster, index) => ({ poster, index }))

  /** One row's own run of its family, mirroring `familyRows`. */
  const familyRows = (source: readonly { poster: { aspect: number }; index: number }[], total: number) => {
    const runs: { poster: { aspect: number }; index: number }[][] = []
    if (source.length === 0) {
      for (let index = 0; index < total; index += 1) runs.push([])
      return runs
    }
    const slots = Math.min(source.length, Math.ceil(source.length / total))
    const owned = new Set<number>()
    for (let rowIndex = 0; rowIndex < total; rowIndex += 1) {
      let start = (rowIndex * slots) % source.length
      while (owned.has(start) && owned.size < source.length) start = (start + 1) % source.length
      owned.add(start)
      const run: { poster: { aspect: number }; index: number }[] = []
      for (let offset = 0; offset < slots; offset += 1) run.push(source[(start + offset) % source.length]!)
      runs.push(run)
    }
    return runs
  }

  const halfRows = rows / 2
  const portraitRuns = familyRows(portraitArt, halfRows)
  const landscapeRuns = familyRows(landscapeArt, halfRows)
  const used = { portrait: 0, landscape: 0 }

  /** One row's cells in row-local x, plus the period the row repeats with. */
  const rowLayouts: { period: number; cells: { poster: number; x: number; width: number }[] }[] = []
  for (let row = 0; row < rows; row += 1) {
    const kind = row % 2 === 0 ? 'portrait' : 'landscape'
    const run = kind === 'portrait' ? portraitRuns[used.portrait++] : landscapeRuns[used.landscape++]
    const pool = run !== undefined && run.length > 0 ? run : everything
    const gap = cellHeight * settings.wall.posterGap
    let x = 0
    const cells: { poster: number; x: number; width: number }[] = []
    for (const entry of pool) {
      const width = cellHeight * entry.poster.aspect
      cells.push({ poster: entry.index, x, width })
      x += width + gap
    }
    rowLayouts.push({ period: Math.max(1, x), cells })
  }

  const rowStep = cellHeight * (1 + settings.wall.rowGap)
  const stackPeriod = rows * rowStep
  const sources: Source[] = []
  // Enough tiers to cover the frame from -halfHeight to +halfHeight, plus one to be safe.
  const tiers = Math.ceil((view.halfHeight * 2) / stackPeriod) + 1
  for (let row = 0; row < rows; row += 1) {
    const layout = rowLayouts[row]!
    const repeats = Math.ceil((view.halfWidth * 2) / layout.period) + 2
    for (let tier = -1; tier <= tiers; tier += 1) {
      const y = -view.halfHeight + tier * stackPeriod + row * rowStep
      if (y + cellHeight < -view.halfHeight || y > view.halfHeight) continue
      for (let repeat = -repeats; repeat <= repeats; repeat += 1) {
        for (const cell of layout.cells) {
          const x = cell.x + repeat * layout.period
          if (x + cell.width < -view.halfWidth || x > view.halfWidth) continue
          sources.push({
            poster: cell.poster,
            rect: { x, y, width: cell.width, height: cellHeight },
            radius: Math.hypot(x + cell.width / 2, y + cellHeight / 2),
          })
        }
      }
    }
  }
  return sources
}

/* -------------------------------------------------------------------------------------------- */
/* The slots                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/**
 * Cuts the pattern into poster-shaped slots and numbers them by distance from the chest.
 *
 * Each slot is one wall cell: a row high, and as wide as the poster that fills it is on the wall.
 * That is what makes a landing a pure translation — no scale, and no crop for a poster of the slot's
 * own artwork. Slots abut inside each opaque run, so the picture has no seams; the run's trailing
 * sliver is left empty exactly as the portrait plan leaves it.
 *
 * The slot's *type* is read straight from the fixed plan, so this changes how the picture is cut into
 * pieces, never which poster the picture is made of.
 */
const buildSlots = (
  blocks: readonly Block[],
  aspects: readonly number[],
  portrait: { width: number; height: number },
  settings: FlightSettings,
): { slots: Slot[]; height: number } => {
  const rows = Math.max(4, Math.round(settings.slots.rows))
  const height = portrait.height / rows
  const narrowest = Math.max(height * settings.slots.minAspect, 1)

  // Blocks bucketed by the slot row their centre falls in, sorted along x.
  const bucketOfRow = new Map<number, number[]>()
  for (let index = 0; index < blocks.length; index += 1) {
    const centre = centreOf(blocks[index]!)
    const row = Math.min(rows - 1, Math.max(0, Math.floor((centre.y + portrait.height / 2) / height)))
    const list = bucketOfRow.get(row)
    if (list === undefined) bucketOfRow.set(row, [index])
    else list.push(index)
  }
  for (const list of bucketOfRow.values()) {
    list.sort((a, b) => centreOf(blocks[a]!).x - centreOf(blocks[b]!).x || a - b)
  }

  const slots: Slot[] = []
  const covered = new Uint8Array(blocks.length)
  for (let row = 0; row < rows; row += 1) {
    const list = bucketOfRow.get(row)
    if (list === undefined || list.length === 0) continue
    const y = -portrait.height / 2 + row * height
    let cursor = 0
    let x = centreOf(blocks[list[0]!]!).x - height / 2
    while (cursor < list.length) {
      const first = blocks[list[cursor]!]!
      // The run's opaque start: skip the transparent margin by jumping to the first unused block.
      if (x < centreOf(first).x - height / 2) x = centreOf(first).x - height / 2
      // The slot's poster is the plan's own choice at its centre, so a wide slot does not jump to a
      // different artwork halfway through.
      let type = first.poster
      let width = Math.max(narrowest, height * aspects[type]!)
      const probe = x + width / 2
      let bestWidth = -1
      for (let scan = cursor; scan < list.length; scan += 1) {
        const block = blocks[list[scan]!]!
        const centre = centreOf(block)
        if (centre.x > probe + width / 2) break
        if (Math.abs(centre.x - probe) <= width / 2 && block.width > bestWidth) {
          bestWidth = block.width
          type = block.poster
        }
      }
      width = Math.max(narrowest, height * aspects[type]!)

      const members: number[] = []
      while (cursor < list.length) {
        const block = blocks[list[cursor]!]!
        if (centreOf(block).x >= x + width) break
        members.push(list[cursor]!)
        cursor += 1
      }
      // A slot that would swallow nothing is a gap in the picture, not a slot.
      if (members.length === 0) {
        x += width
        continue
      }
      for (const member of members) covered[member] = 1
      slots.push({
        rect: { x, y, width, height },
        level: 0,
        blocks: members,
        type,
        locked: false,
        lander: -1,
        preFilled: false,
        firstVisible: 1,
      })
      x += width
    }
  }

  // A block the row walk missed (a stubborn sliver) joins the nearest slot, so the picture is never
  // left with a hole because of how it was cut rather than because of the motion.
  for (let index = 0; index < covered.length; index += 1) {
    if (covered[index] !== 0) continue
    const centre = centreOf(blocks[index]!)
    let best = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
      const slotCentre = centreOf(slots[slotIndex]!.rect)
      const distance = Math.hypot(slotCentre.x - centre.x, slotCentre.y - centre.y)
      if (distance < bestDistance) {
        bestDistance = distance
        best = slotIndex
      }
    }
    slots[best]!.blocks.push(index)
  }

  // ---- levels: a breadth-first walk over the slot grid from the chest ----
  const seedPoint = { x: 0, y: -portrait.height / 2 + portrait.height * 0.2 }
  let seed = 0
  let seedDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < slots.length; index += 1) {
    const centre = centreOf(slots[index]!.rect)
    const distance = Math.hypot(centre.x - seedPoint.x, centre.y - seedPoint.y)
    if (distance < seedDistance) {
      seedDistance = distance
      seed = index
    }
  }

  /** Slot indices by row, so adjacency is found by looking at three rows rather than every slot. */
  const rowSlots = new Map<number, number[]>()
  for (let index = 0; index < slots.length; index += 1) {
    const row = Math.round((centreOf(slots[index]!.rect).y + portrait.height / 2 - height / 2) / height)
    const list = rowSlots.get(row)
    if (list === undefined) rowSlots.set(row, [index])
    else list.push(index)
  }

  /** Whether two slots touch: the same or the next row, and no gap between them along x. */
  const adjacent = (a: number, b: number): boolean => {
    const left = slots[a]!.rect
    const right = slots[b]!.rect
    const dy = Math.abs(centreOf(left).y - centreOf(right).y)
    if (dy > height * 1.01) return false
    const dx = Math.abs(centreOf(left).x - centreOf(right).x)
    return dx <= (left.width + right.width) / 2 + 1e-6
  }

  const levels = new Array<number>(slots.length).fill(-1)
  levels[seed] = 0
  let frontier = [seed]
  let level = 0
  while (frontier.length > 0) {
    const next: number[] = []
    const seen = new Set<number>()
    for (const index of frontier) {
      const row = Math.round((centreOf(slots[index]!.rect).y + portrait.height / 2 - height / 2) / height)
      for (const probeRow of [row - 1, row, row + 1]) {
        for (const other of rowSlots.get(probeRow) ?? []) {
          if (levels[other]! >= 0 || seen.has(other)) continue
          if (!adjacent(index, other)) continue
          seen.add(other)
          levels[other] = level + 1
          next.push(other)
        }
      }
    }
    frontier = next
    level += 1
  }
  for (let index = 0; index < slots.length; index += 1) {
    slots[index]!.level = levels[index]! < 0 ? level : levels[index]!
  }

  return { slots, height }
}

/* -------------------------------------------------------------------------------------------- */
/* Colour order                                                                                  */
/* -------------------------------------------------------------------------------------------- */

/**
 * Ranks the poster types by colour.
 *
 * The colour-gradient search walks outward from a poster's own colour, so the types need a
 * one-dimensional order that means something. OKLab, sorted by lightness then hue, is a usable
 * approximation of "nearby colour" that needs no per-pair table.
 */
const colourOrder = (source: MosaicSource): { order: number[]; position: number[] } => {
  const lab = source.posters.map((poster) => {
    const coords = new Color('srgb', [poster.fill[0] / 255, poster.fill[1] / 255, poster.fill[2] / 255])
      .to('oklab').coords
    return coords
  })
  const order = source.posters
    .map((_, index) => index)
    .sort((a, b) => {
      const left = lab[a]!
      const right = lab[b]!
      return left[0]! - right[0]! || Math.atan2(left[2]!, left[1]!) - Math.atan2(right[2]!, right[1]!)
    })
  const position = new Array<number>(source.posters.length).fill(0)
  for (let index = 0; index < order.length; index += 1) position[order[index]!] = index
  return { order, position }
}

/* -------------------------------------------------------------------------------------------- */
/* The plan                                                                                      */
/* -------------------------------------------------------------------------------------------- */

/**
 * Resolves the wall, the slots, every flight and every reveal.
 *
 * Order of work: geometry first (wall, slots, visibility), then the start order (geometry only),
 * then the assignment (which needs the order to know how much timeline is left), then the durations
 * (which need the assignment's distances).
 */
export const buildFlightScene = async (
  root: string,
  input: FlightInput,
  settings: FlightSettings = FLIGHT_OPTIONS,
  preloaded?: { image: Image; aspect: number }[],
): Promise<FlightScene> => {
  const random = makeRandom(settings.seed)
  const width = settings.frameWidth
  const portrait = { width: input.source.size[0], height: input.source.size[1] }
  const offsetX = portrait.width / 2
  const offsetY = portrait.height / 2
  const aspects = input.source.posters.map((poster) => poster.aspect)

  const posters: { image: Image; aspect: number }[] = preloaded ?? []
  if (posters.length === 0) {
    for (const poster of input.source.posters) {
      posters.push({ image: await loadImage(path.join(root, OUTPUT_DIR, wallFile(poster.id))), aspect: poster.aspect })
    }
  }

  // ---- the picture, as blocks centred on the origin ----
  const blocks: Block[] = []
  for (const band of input.source.bands) {
    for (const [index, left] of band.blocks) {
      blocks.push({
        poster: index,
        x: left - offsetX,
        y: band.top - offsetY,
        width: band.height * aspects[index]!,
        height: band.height,
        reveal: Number.POSITIVE_INFINITY,
      })
    }
  }

  // ---- the furthest framing, and the wall that fills it ----
  const view = {
    width: portrait.width / settings.margin,
    height: portrait.height / settings.margin,
  }
  const settledScale = width / view.width
  const height = Math.round(view.height * settledScale)
  const { slots, height: cellHeight } = buildSlots(blocks, aspects, portrait, settings)

  // The wall is built at the *slot* height, which is what makes a landing a pure translation.
  const wallView = {
    halfWidth: (view.width / 2) * settings.wall.pad,
    halfHeight: (view.height / 2) * settings.wall.pad,
  }
  const sources = buildWall(posters, cellHeight, wallView, settings)

  // ---- when each slot first appears ----
  const geometry = { width, height, settledScale, portrait }
  for (const slot of slots) slot.firstVisible = firstVisibleOf(geometry, settings, slot.rect)

  let gate = 1
  for (const slot of slots) if (slot.level === 1) gate = Math.min(gate, slot.firstVisible)

  // ---- where the wall posters sit relative to the slots ----
  const cellKey = (column: number, row: number): number => row * 100_000 + column
  const slotGrid = new Map<number, number>()
  for (let index = 0; index < slots.length; index += 1) {
    const centre = centreOf(slots[index]!.rect)
    slotGrid.set(cellKey(Math.floor((centre.x + offsetX) / cellHeight), Math.floor((centre.y + offsetY) / cellHeight)), index)
  }

  /** The slot a point is in, or -1. */
  const slotAt = (point: Point): number => {
    const column = Math.floor((point.x + offsetX) / cellHeight)
    const row = Math.floor((point.y + offsetY) / cellHeight)
    const hit = slotGrid.get(cellKey(column, row))
    if (hit !== undefined && contains(slots[hit]!.rect, point)) return hit
    return -1
  }

  const preEmptied = new Set<number>()

  // ---- the start order ----
  const pan0 = cameraPanAt(geometry, settings, 0)
  const scale0 = cameraScaleAt(geometry, settings, 0)
  const openingView: Rect = {
    x: pan0.x - width / (2 * scale0),
    y: pan0.y - height / (2 * scale0),
    width: width / scale0,
    height: height / scale0,
  }

  // A grid of the wall posters, so "the poster next to this one" is a lookup rather than a scan.
  const gridCell = Math.max(4, cellHeight)
  const wallGrid = new Map<number, number[]>()
  for (let index = 0; index < sources.length; index += 1) {
    const centre = centreOf(sources[index]!.rect)
    const key = cellKey(Math.floor(centre.x / gridCell), Math.floor(centre.y / gridCell))
    const list = wallGrid.get(key)
    if (list === undefined) wallGrid.set(key, [index])
    else list.push(index)
  }

  /** Neighbours of one wall poster, nearest first. */
  const neighboursOf = (index: number): number[] => {
    const centre = centreOf(sources[index]!.rect)
    const column = Math.floor(centre.x / gridCell)
    const row = Math.floor(centre.y / gridCell)
    const found: { index: number; distance: number }[] = []
    for (let dc = -1; dc <= 1; dc += 1) {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (const other of wallGrid.get(cellKey(column + dc, row + dr)) ?? []) {
          if (other === index) continue
          const otherCentre = centreOf(sources[other]!.rect)
          found.push({ index: other, distance: Math.hypot(otherCentre.x - centre.x, otherCentre.y - centre.y) })
        }
      }
    }
    found.sort((a, b) => a.distance - b.distance || a.index - b.index)
    return found.map((entry) => entry.index)
  }

  const seeded = [...sources.keys()]
    .filter((index) => contains(openingView, centreOf(sources[index]!.rect)))
    .sort((a, b) => {
      const left = centreOf(sources[a]!.rect)
      const right = centreOf(sources[b]!.rect)
      return Math.hypot(left.x - pan0.x, left.y - pan0.y) - Math.hypot(right.x - pan0.x, right.y - pan0.y) || a - b
    })

  const order: number[] = []
  const visited = new Set<number>()
  const queue: number[] = []
  for (const index of seeded) {
    if (visited.has(index)) continue
    visited.add(index)
    queue.push(index)
  }
  while (queue.length > 0) {
    const index = queue.shift()!
    order.push(index)
    for (const neighbour of neighboursOf(index)) {
      if (visited.has(neighbour)) continue
      visited.add(neighbour)
      queue.push(neighbour)
    }
  }
  for (const index of [...sources.keys()].sort((a, b) => sources[a]!.radius - sources[b]!.radius)) {
    if (!visited.has(index)) order.push(index)
  }

  // ---- interleave the two kinds of poster ----
  //
  // Only the posters standing over the figure can land; the rest are surplus and leave. Because the
  // expansion is spatial, all the landers sit at the front of the order, so the picture would be
  // finished in the first quarter of the animation and the rest would be a queue of exits. Merging
  // the two streams in proportion spreads the picture's growth across the whole timeline, and each
  // stream keeps its own order (the wall still thins from the chest outward).
  const landersInOrder: number[] = []
  const surplusInOrder: number[] = []
  for (const index of order) {
    const centre = centreOf(sources[index]!.rect)
    ;(slotAt(centre) >= 0 ? landersInOrder : surplusInOrder).push(index)
  }
  const total = landersInOrder.length + surplusInOrder.length
  const landerShare = total === 0 ? 0 : landersInOrder.length / total
  const interleaved: number[] = []
  let landerCursor = 0
  let surplusCursor = 0
  for (let step = 0; step < total; step += 1) {
    // Take from the landers whenever their share of what is left says so, which keeps them evenly
    // spaced whatever the ratio turns out to be.
    const needLander = landerCursor < landersInOrder.length
      && (surplusCursor >= surplusInOrder.length
        || landerCursor / Math.max(1, landersInOrder.length) <= step * landerShare / Math.max(1e-9, landersInOrder.length))
    if (needLander) interleaved.push(landersInOrder[landerCursor++]!)
    else if (surplusCursor < surplusInOrder.length) interleaved.push(surplusInOrder[surplusCursor++]!)
  }
  order.length = 0
  order.push(...interleaved)

  const startTime = (rank: number): number =>
    settings.motion.startDelay + (settings.motion.spread * rank) / Math.max(1, order.length - 1)

  // ---- filling the chest anchor on frame zero ----
  const colour = colourOrder(input.source)
  const typeCount = new Map<number, number>()
  for (const slot of slots) typeCount.set(slot.type, (typeCount.get(slot.type) ?? 0) + 1)
  const wallTypeCount = new Map<number, number>()
  for (const index of order) {
    const type = sources[index]!.poster
    wallTypeCount.set(type, (wallTypeCount.get(type) ?? 0) + 1)
  }

  const flights: Flight[] = []
  const flightOfSource: number[] = new Array(sources.length).fill(-1)

  const preseeded = new Set<number>()
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index]!
    if (slot.level > settings.slots.preFillLevels) continue
    const slotCentre = centreOf(slot.rect)
    // The nearest poster of the slot's own artwork, or failing that simply the nearest. The wall's
    // cells and the slots are cut on different grids, so a cell rarely lands exactly inside a slot;
    // the shortcut is about not animating work the viewer cannot see, not about exact coincidence.
    let standing = -1
    let standingScore = Number.POSITIVE_INFINITY
    for (const sourceIndex of order) {
      if (preseeded.has(sourceIndex)) continue
      const centre = centreOf(sources[sourceIndex]!.rect)
      const distance = Math.hypot(centre.x - slotCentre.x, centre.y - slotCentre.y)
      const score = sources[sourceIndex]!.poster === slot.type ? distance : distance + 1e6
      if (score < standingScore) {
        standingScore = score
        standing = sourceIndex
      }
    }
    if (standing < 0) continue
    preseeded.add(standing)
    slot.locked = true
    slot.lander = standing
    slot.preFilled = true
    for (const block of slot.blocks) blocks[block]!.reveal = 0
    preEmptied.add(standing)
  }

  // ---- the assignment, in start order ----
  //
  // Candidates are only ever slots near the frontier, which keeps the scan small: a frontier level
  // holds about one row's worth of slots, not the whole picture.
  const levelMembers: number[][] = []
  for (let index = 0; index < slots.length; index += 1) {
    const level = slots[index]!.level
    ;(levelMembers[level] ??= []).push(index)
  }
  // Counted after the pre-fill: a level whose slots are all locked on frame zero must not hold the
  // frontier, or every later poster would find an empty candidate window and leave the frame.
  const levelOpen = new Map<number, number>()
  let openSlots = 0
  for (let level = 0; level < levelMembers.length; level += 1) {
    let open = 0
    for (const index of levelMembers[level] ?? []) if (!slots[index]!.locked) open += 1
    levelOpen.set(level, open)
    openSlots += open
  }
  let frontierLevel = 0

  /** How many locked slots a straight line from `from` to `to` passes through. */
  const lockedOnPath = (from: Point, to: Point, skip: number): number => {
    const found = new Set<number>()
    for (let step = 1; step < 12; step += 1) {
      const t = step / 12
      const hit = slotAt({ x: mix(from.x, to.x, t), y: mix(from.y, to.y, t) })
      if (hit < 0 || hit === skip || !slots[hit]!.locked) continue
      found.add(hit)
    }
    return found.size
  }

  /**
   * The spec's colour-gradient search, traded against distance.
   *
   * Walking the colour order outward and taking the first hit sends a poster to whatever slot of a
   * similar colour exists, which can be on the far side of the frontier ring — a long flight that
   * leaves a hole where the poster stood. The score therefore multiplies the journey by a penalty
   * that grows with colour distance, so a nearby near-match beats a distant exact match.
   */
  const colourGradient = (candidates: readonly number[], type: number, from: Point): number => {
    const start = colour.position[type] ?? 0
    let best = -1
    let bestScore = Number.POSITIVE_INFINITY
    for (const index of candidates) {
      const step = Math.abs((colour.position[slots[index]!.type] ?? 0) - start)
      if (step > settings.assignment.colourSpan) continue
      const centre = centreOf(slots[index]!.rect)
      const score = Math.hypot(centre.x - from.x, centre.y - from.y) * (1 + 0.35 * step)
      if (score < bestScore) {
        bestScore = score
        best = index
      }
    }
    return best
  }

  for (let rank = 0; rank < order.length; rank += 1) {
    const sourceIndex = order[rank]!
    // A poster standing on the chest anchor was cleared on frame zero; it has no journey at all.
    if (preEmptied.has(sourceIndex)) continue
    const source = sources[sourceIndex]!
    const from = centreOf(source.rect)
    const launch = startTime(rank)

    // The frontier only advances: it is the innermost level that still has an open slot.
    while (frontierLevel < levelMembers.length && (levelOpen.get(frontierLevel) ?? 0) <= 0) frontierLevel += 1
    const maxLevel = frontierLevel + settings.assignment.searchLevels - 1

    const window: number[] = []
    for (let level = frontierLevel; level <= maxLevel; level += 1) {
      for (const index of levelMembers[level] ?? []) {
        if (slots[index]!.locked) continue
        window.push(index)
      }
    }
    const reach = cellHeight * settings.assignment.maxDistance
    const inReach = window.filter((index) => {
      const centre = centreOf(slots[index]!.rect)
      return Math.hypot(centre.x - from.x, centre.y - from.y) <= reach
    })
    window.length = 0
    window.push(...inReach)
    window.sort((a, b) => {
      const left = centreOf(slots[a]!.rect)
      const right = centreOf(slots[b]!.rect)
      return Math.hypot(left.x - from.x, left.y - from.y) - Math.hypot(right.x - from.x, right.y - from.y) || a - b
    })

    if (window.length === 0) {
      // The level window can empty while slots remain (a level that all locked at once, or a level
      // whose slots the wall cannot reach). Widening to every open slot keeps the picture complete.
      for (let level = 0; level < levelMembers.length; level += 1) {
        for (const index of levelMembers[level] ?? []) {
          if (slots[index]!.locked) continue
          const centre = centreOf(slots[index]!.rect)
          if (Math.hypot(centre.x - from.x, centre.y - from.y) > cellHeight * settings.assignment.maxDistance) continue
          window.push(index)
        }
      }
      window.sort((a, b) => {
        const left = centreOf(slots[a]!.rect)
        const right = centreOf(slots[b]!.rect)
        return Math.hypot(left.x - from.x, left.y - from.y) - Math.hypot(right.x - from.x, right.y - from.y) || a - b
      })
      frontierLevel = 0
      for (let level = 0; level < levelMembers.length; level += 1) {
        if ((levelOpen.get(level) ?? 0) > 0) {
          frontierLevel = level
          break
        }
      }
    }
    const clear = window.filter((index) => lockedOnPath(from, centreOf(slots[index]!.rect), index) <= settings.assignment.maxLockedOnPath)
    // The clearance rule is a preference, not a gate: with the frontier ringed by locked slots every
    // line would be blocked, and refusing them all would leave the picture with holes.
    const openCandidates = clear.length > 0 ? clear : window
    const matching = openCandidates.filter((index) => slots[index]!.type === source.poster)

    const type = source.poster
    const scarce = (wallTypeCount.get(type) ?? 0) <= (typeCount.get(type) ?? 0)
    // `P1` falls to 1 as the camera settles, so a poster only insists on its own artwork while the
    // camera is close enough for the difference to be visible.
    const pull = clamp01((launch - settings.motion.startDelay) / Math.max(1e-6, settings.camera.settle))
    const openRank = order.length - rank
    const p1 = clamp01((openSlots / Math.max(1, openRank)) * mix(settings.assignment.p1Weight, 1, pull))
    const p2 = clamp01(openSlots / Math.max(1, openRank))

    let chosen = -1
    if (openCandidates.length > 0) {
      if (scarce && matching.length > 0) {
        chosen = matching[0]!
      } else if (!scarce && matching.length > 0 && random() < p1) {
        chosen = matching[0]!
      } else if (!scarce && random() < p2) {
        // Take a slot that already has a lander only when the colour is closer to this poster; the
        // displaced poster then leaves instead of landing twice.
        const lockedNear = window.filter((index) => slots[index]!.locked && !slots[index]!.preFilled)
        const better = colourGradient(lockedNear, type, from)
        chosen = better >= 0 ? better : colourGradient(openCandidates, type, from)
      } else {
        chosen = colourGradient(openCandidates, type, from)
      }
      // The spec's fallback: with nothing of a nearby colour available, take the nearest candidate.
      if (chosen < 0) chosen = openCandidates[0]!
    }

    if (chosen >= 0) {
      const slot = slots[chosen]!
      if (slot.locked) {
        const displaced = slot.lander
        if (displaced >= 0 && flightOfSource[displaced]! >= 0) {
          const previous = flights[flightOfSource[displaced]!]!
          previous.slot = -1
          previous.to = stagingRect(centreOf(sources[displaced]!.rect), sources[displaced]!.rect, geometry, settings)
        }
      } else {
        openSlots -= 1
        levelOpen.set(slot.level, (levelOpen.get(slot.level) ?? 1) - 1)
      }
      slot.locked = true
      slot.lander = sourceIndex

      const to = centreOf(slot.rect)
      const direction = { x: to.x - from.x, y: to.y - from.y }
      const distance = Math.max(1e-6, Math.hypot(direction.x, direction.y))
      const normal = { x: -direction.y / distance, y: direction.x / distance }
      const swirl = settings.motion.swirl * (0.6 + random() * 0.8)
      const lift = source.rect.height * settings.motion.lift
      flightOfSource[sourceIndex] = flights.length
      flights.push({
        source: sourceIndex,
        slot: chosen,
        launch: Math.max(0, launch),
        span: 0.2,
        arrive: 1,
        c1: {
          x: from.x + direction.x * 0.25 + normal.x * swirl * distance,
          y: from.y + direction.y * 0.25 + normal.y * swirl * distance - lift,
        },
        c2: {
          x: to.x - direction.x * 0.3 + normal.x * swirl * distance * 0.6,
          y: to.y - direction.y * 0.3 + normal.y * swirl * distance * 0.6,
        },
        to: slot.rect,
        fadeStart: Number.POSITIVE_INFINITY,
        fadeEnd: Number.POSITIVE_INFINITY,
        replaced: slot.type !== type,
      })
    } else {
      const staging = stagingRect(from, source.rect, geometry, settings)
      const stagingCentre = centreOf(staging)
      flightOfSource[sourceIndex] = flights.length
      flights.push({
        source: sourceIndex,
        slot: -1,
        launch: Math.max(0, launch),
        span: 0.2,
        arrive: 1,
        c1: { x: from.x + (stagingCentre.x - from.x) * 0.35, y: from.y + (stagingCentre.y - from.y) * 0.35 },
        c2: { x: from.x + (stagingCentre.x - from.x) * 0.75, y: from.y + (stagingCentre.y - from.y) * 0.75 },
        to: staging,
        fadeStart: Number.POSITIVE_INFINITY,
        fadeEnd: Number.POSITIVE_INFINITY,
        replaced: false,
      })
    }
  }

  // ---- constant speed, so every flight lasts as long as its distance ----
  //
  // `speed: null` derives the value that lands the longest flight on the last frame. Switching to a
  // constant duration instead is a one-line change here.
  const distances = flights.map((flight) => {
    const from = centreOf(sources[flight.source]!.rect)
    const to = centreOf(flight.to)
    return Math.hypot(to.x - from.x, to.y - from.y)
  })
  let speed = settings.motion.speed ?? 0
  if (settings.motion.speed === null) {
    // A typical landing takes `flightFrames`; a long exit is not allowed to run past its window.
    const sorted = [...distances].sort((a, b) => a - b)
    const typical = sorted[Math.floor(sorted.length * 0.75)] ?? sorted[sorted.length - 1] ?? 1
    const perFrame = 1 / Math.max(2, settings.frames)
    speed = typical / Math.max(1e-6, perFrame * settings.motion.flightFrames)
  }
  speed = Math.max(1e-6, speed)

  const floor = 1 / Math.max(2, settings.frames)
  /** One poster's flight length at the base speed, floored so it is never sub-frame. */
  const spanOf = (index: number): number => {
    const flight = flights[index]!
    const from = centreOf(sources[flight.source]!.rect)
    const to = centreOf(flight.to)
    const distance = Math.hypot(to.x - from.x, to.y - from.y)
    // Only ever faster, so a flight always fits its window.
    const variation = flight.slot >= 0 ? 1 + settings.motion.jitter * randomAt(index) : 1
    return Math.max(floor, distance / (speed * Math.max(0.2, variation)))
  }
  // One generator per flight index, so the spans do not depend on how many times they are evaluated.
  const randomAt = (index: number): number => makeRandom(settings.seed + index * 2654435761)()
  const spans = flights.map((_, index) => spanOf(index))

  // ---- the launch schedule is fitted to the flights, not the flights to the schedule ----
  //
  // A fixed spread would either finish early (leaving identical frames at the end, which WebP
  // merges) or overrun. The last poster to start should land on the final frame; every earlier
  // start then falls out of the same cadence, and the wall keeps draining right up to the end.
  const rankOfSource = new Map<number, number>()
  for (let rank = 0; rank < order.length; rank += 1) rankOfSource.set(order[rank]!, rank)
  let lastRank = 0
  let lastSpan = 0
  for (let index = 0; index < flights.length; index += 1) {
    const rank = rankOfSource.get(flights[index]!.source) ?? 0
    if (rank >= lastRank) {
      lastRank = rank
      lastSpan = spans[index]!
    }
  }
  void lastSpan
  // Launches run the whole timeline; the pin below puts the final landing on the last frame.
  const spread = Math.max(0.01, Math.min(0.98, 1 - settings.motion.startDelay))
  const launchOfRank = (rank: number): number =>
    settings.motion.startDelay + (spread * rank) / Math.max(1, order.length - 1)

  for (let index = 0; index < flights.length; index += 1) {
    const flight = flights[index]!
    const launch = launchOfRank(rankOfSource.get(flight.source) ?? 0)
    const window = Math.max(floor, 1 - Math.min(0.98, launch))
    // A flight that would still run past the end is compressed into the time it has left; only the
    // handful of very long journeys are affected, and they are the ones leaving the frame.
    flight.launch = launch
    flight.span = Math.min(window, spans[index]!)
    flight.arrive = Math.min(1, launch + flight.span)
    if (flight.slot < 0) {
      flight.fadeStart = Math.min(1, flight.arrive + settings.exit.hold)
      flight.fadeEnd = Math.min(1, flight.fadeStart + settings.exit.fade)
    }
  }

  // ---- every block appears with the slot that covers it ----
  for (const flight of flights) {
    if (flight.slot < 0) continue
    const reveal = Math.min(1, flight.arrive)
    for (const block of slots[flight.slot]!.blocks) blocks[block]!.reveal = reveal
  }

  // ---- the last frame has to differ from the one before it ----
  //
  // WebP merges identical consecutive frames, which would shorten the file. The schedule above ends
  // the last flight on the final frame, so this only has to guarantee that a flight really is still
  // running there.
  const landings = flights.filter((flight) => flight.slot >= 0)
  if (landings.length > 0) {
    let latest = landings[0]!
    for (const flight of landings) if (flight.arrive > latest.arrive) latest = flight
    if (latest.arrive < 1) {
      latest.arrive = 1
      latest.span = Math.max(latest.span, 1 - latest.launch)
      for (const block of slots[latest.slot]!.blocks) blocks[block]!.reveal = 1
    }
  }

  return {
    posters,
    blocks,
    slots,
    sources,
    flights,
    flightOfSource,
    preEmptied,
    width,
    height,
    portrait,
    settledScale,
    cellHeight,
    gate,
  }
}

/**
 * Off-screen staging rectangle for one poster.
 *
 * Outward along the direction the poster already sits in, past the frame edge and past wherever the
 * poster already is: a poster that is leaving is never sent back across the picture.
 */
const stagingRect = (
  origin: Point,
  size: { width: number; height: number },
  geometry: { width: number; height: number; settledScale: number },
  settings: FlightSettings,
): Rect => {
  const halfWidth = geometry.width / (2 * geometry.settledScale)
  const halfHeight = geometry.height / (2 * geometry.settledScale)
  const angle = Math.abs(origin.x) < 1e-6 && Math.abs(origin.y) < 1e-6 ? -Math.PI / 2 : Math.atan2(origin.y, origin.x)
  const direction = { x: Math.cos(angle), y: Math.sin(angle) }
  const horizontal = Math.abs(direction.x) > 1e-6 ? (halfWidth * settings.exit.distance) / Math.abs(direction.x) : Number.POSITIVE_INFINITY
  const vertical = Math.abs(direction.y) > 1e-6 ? (halfHeight * settings.exit.distance) / Math.abs(direction.y) : Number.POSITIVE_INFINITY
  const edge = Math.min(Number.isFinite(horizontal) ? horizontal : 0, Number.isFinite(vertical) ? vertical : 0)
  const reach = Math.max(edge, Math.hypot(origin.x, origin.y) * 1.08)
  return {
    x: direction.x * reach - size.width / 2,
    y: direction.y * reach - size.height / 2,
    width: size.width,
    height: size.height,
  }
}

/* -------------------------------------------------------------------------------------------- */
/* Rendering                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** Eased travel with a small damped settle at the end, so an arrival reads as landing. */
const travelEase = (local: number, overshoot: number): number => {
  const base = easeInOut(local)
  if (local <= 0.88 || overshoot <= 0) return base
  const tension = (local - 0.88) / 0.12
  return base + overshoot * Math.sin(tension * Math.PI) * (1 - tension) ** 2
}

/**
 * Draws one poster on its arc.
 *
 * The drawn rectangle is always exactly the poster's own wall size: a poster never scales, at any
 * moment. When the slot it is heading for is narrower or wider than the artwork, the artwork is
 * **cropped**, never stretched, so its size on screen is constant from the wall all the way into the
 * picture.
 */
const drawFlight = (
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  scene: FlightScene,
  flight: Flight,
  progress: number,
  settings: FlightSettings,
): void => {
  const source = scene.sources[flight.source]!
  const poster = scene.posters[source.poster]!
  const local = clamp01((progress - flight.launch) / Math.max(0.001, flight.span))
  const point = bezier(centreOf(source.rect), flight.c1, flight.c2, centreOf(flight.to), travelEase(local, settings.motion.overshoot))

  const width = source.rect.width
  const height = source.rect.height

  let alpha = 1
  if (flight.slot < 0) {
    if (progress >= flight.fadeEnd) alpha = 0
    else if (progress > flight.fadeStart) alpha = 1 - (progress - flight.fadeStart) / Math.max(0.001, flight.fadeEnd - flight.fadeStart)
  }
  if (alpha <= 0.004) return

  const image = poster.image
  const destinationAspect = flight.to.width / Math.max(1e-6, flight.to.height)
  const imageAspect = image.width / Math.max(1, image.height)
  let sourceWidth = image.width
  let sourceHeight = image.height
  if (imageAspect > destinationAspect) sourceWidth = image.height * destinationAspect
  else sourceHeight = image.width / destinationAspect

  context.save()
  context.globalAlpha = alpha
  context.translate(point.x, point.y)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    Math.max(0, (image.width - sourceWidth) / 2), Math.max(0, (image.height - sourceHeight) / 2),
    sourceWidth, sourceHeight,
    -width / 2, -height / 2, width, height,
  )
  context.restore()
}

/**
 * Renders one frame: the wall, the picture as far as it is assembled, then the posters in the air.
 *
 * The picture is only ever the blocks of slots that have been filled, so there is no finished image
 * underneath at any moment: on frame zero the frame is wall and nothing else.
 */
export const renderFlightFrame = (
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  scene: FlightScene,
  settings: FlightSettings,
  progress: number,
): void => {
  const scale = cameraScaleAt(scene, settings, progress)
  const pan = cameraPanAt(scene, settings, progress)
  context.setTransform(scale, 0, 0, scale, scene.width / 2 - pan.x * scale, scene.height / 2 - pan.y * scale)

  const halfWidth = scene.width / (2 * scale)
  const halfHeight = scene.height / (2 * scale)
  const margin = scene.portrait.width / 8
  const left = pan.x - halfWidth - margin
  const right = pan.x + halfWidth + margin
  const top = pan.y - halfHeight - margin
  const bottom = pan.y + halfHeight + margin
  const visible = (x: number, y: number, width: number, height: number): boolean =>
    x + width > left && x < right && y + height > top && y < bottom

  // ---- the wall ----
  for (let index = 0; index < scene.sources.length; index += 1) {
    if (scene.preEmptied.has(index)) continue
    const flightIndex = scene.flightOfSource[index]!
    if (flightIndex >= 0 && progress >= scene.flights[flightIndex]!.launch) continue
    const source = scene.sources[index]!
    if (!visible(source.rect.x, source.rect.y, source.rect.width, source.rect.height)) continue
    context.drawImage(
      scene.posters[source.poster]!.image,
      source.rect.x, source.rect.y, source.rect.width, source.rect.height,
    )
  }

  // ---- the picture so far ----
  for (const block of scene.blocks) {
    if (block.reveal > progress) continue
    if (!visible(block.x, block.y, block.width, block.height)) continue
    context.drawImage(scene.posters[block.poster]!.image, block.x, block.y, block.width, block.height)
  }

  // ---- posters in the air ----
  for (const flight of scene.flights) {
    if (progress < flight.launch) continue
    if (flight.slot >= 0 ? progress >= flight.arrive : progress >= flight.fadeEnd) continue
    const source = scene.sources[flight.source]!
    const from = centreOf(source.rect)
    const to = centreOf(flight.to)
    const boundLeft = Math.min(from.x, flight.c1.x, flight.c2.x, to.x) - source.rect.width
    const boundTop = Math.min(from.y, flight.c1.y, flight.c2.y, to.y) - source.rect.height
    const boundRight = Math.max(from.x, flight.c1.x, flight.c2.x, to.x) + source.rect.width
    const boundBottom = Math.max(from.y, flight.c1.y, flight.c2.y, to.y) + source.rect.height
    if (!visible(boundLeft, boundTop, boundRight - boundLeft, boundBottom - boundTop)) continue
    drawFlight(context, scene, flight, progress, settings)
  }
}

/** Renders every frame. */
export const renderFlightFrames = (
  scene: FlightScene,
  settings: FlightSettings = FLIGHT_OPTIONS,
): { frames: Buffer[]; width: number; height: number } => {
  const canvas = createCanvas(scene.width, scene.height)
  const context = canvas.getContext('2d')
  const frames: Buffer[] = []
  for (let index = 0; index < settings.frames; index += 1) {
    const progress = index / Math.max(1, settings.frames - 1)
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, scene.width, scene.height)
    renderFlightFrame(context, scene, settings, progress)
    const pixels = context.getImageData(0, 0, scene.width, scene.height).data
    frames.push(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength))
  }
  return { frames, width: scene.width, height: scene.height }
}

/** Encodes frames as an animated WebP that plays exactly once. */
export const encodeFlight = async (
  frames: { frames: Buffer[]; width: number; height: number },
  file: string,
  settings: FlightSettings = FLIGHT_OPTIONS,
): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true })
  const delays = Array.from({ length: frames.frames.length }, () => settings.frameDelayMs)
  await sharp(Buffer.concat(frames.frames), {
    raw: {
      width: frames.width,
      height: frames.height * frames.frames.length,
      channels: 4,
      pageHeight: frames.height,
    },
  })
    .webp({ delay: delays, loop: 1, quality: settings.quality, effort: 2 })
    .toFile(file)
}

/** Encodes one frame as a PNG, for the preview server. */
export const frameToPng = async (
  frame: Buffer,
  size: { width: number; height: number },
): Promise<Buffer> => sharp(frame, { raw: { width: size.width, height: size.height, channels: 4 } })
  .png()
  .toBuffer()

/* -------------------------------------------------------------------------------------------- */
/* Reporting                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** What the plan decided, for the preview page, the tests and the build log. */
export type MotionReport = {
  wallPosters: number
  slots: number
  preEmptied: number
  preFilled: number
  /** Landings on a slot of the same artwork. */
  matched: number
  /** Landings that replace another artwork. */
  replaced: number
  /** Posters with no slot, leaving the frame. */
  exits: number
  /** Progress of the first and last landing. */
  arrivals: { first: number; last: number }
  /** Progress at which level 1 first appears. */
  gate: number
  /** Slot counts, innermost level first. */
  levels: number[]
  /** Whether every slot ended up filled. */
  filled: boolean
  /** Wall row height in plan pixels; every poster and every slot shares it. */
  cellHeight: number
  /** Whether every landing keeps the poster's own size. */
  uniformSize: boolean
}

/** Summarises what the plan decided. */
export const summariseMotion = (scene: FlightScene): MotionReport => {
  const landings = scene.flights.filter((flight) => flight.slot >= 0)
  const levels = new Map<number, number>()
  for (const slot of scene.slots) levels.set(slot.level, (levels.get(slot.level) ?? 0) + 1)
  const arrivals = landings.map((flight) => flight.arrive).sort((a, b) => a - b)
  const uniformSize = landings.every((flight) => {
    const source = scene.sources[flight.source]!.rect
    return Math.abs(flight.to.height - source.height) < 1e-6
  })
  return {
    wallPosters: scene.sources.length,
    slots: scene.slots.length,
    preEmptied: scene.preEmptied.size,
    preFilled: scene.slots.filter((slot) => slot.preFilled).length,
    matched: landings.filter((flight) => !flight.replaced).length,
    replaced: landings.filter((flight) => flight.replaced).length,
    exits: scene.flights.filter((flight) => flight.slot < 0).length,
    arrivals: { first: arrivals[0] ?? 1, last: arrivals[arrivals.length - 1] ?? 1 },
    gate: scene.gate,
    levels: [...levels.entries()].sort((a, b) => a[0] - b[0]).map(([, count]) => count),
    filled: scene.slots.every((slot) => slot.lander >= 0),
    cellHeight: scene.cellHeight,
    uniformSize,
  }
}
