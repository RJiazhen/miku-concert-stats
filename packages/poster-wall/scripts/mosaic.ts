/**
 * Build-time mosaic: turns the target portrait plus the posters' own pixels into the block plan
 * the wall flies into.
 *
 * Why the analysis is done here instead of in the browser: deciding, for every block, which poster
 * best matches the target colour is a candidate search per block. That is fine once at build time
 * and far too slow to repeat on every page load. The app receives only the result — a poster index,
 * a destination rectangle and a silhouette alpha — so the shipped mosaic is exactly the plan this
 * file measured.
 *
 * ### One arrangement: whole posters
 * Every block is a complete artwork at its natural aspect, packed into horizontal bands that abut
 * with no gaps and no overlaps. A visitor sees the posters themselves, not windows cut out of them,
 * which is the whole point of a poster mosaic.
 *
 * The consequence is measured and accepted: a whole poster offers one colour per block, so the
 * portrait cannot match the target as closely as a cropped tiling would. Numbers are mean OKLab
 * distance against the target, lightness weighted (1.0 is black against white):
 * - whole posters with a 30 % colour overlay: 0.043 — rejected, it repainted the artwork;
 * - whole posters, no overlay: **0.065**;
 * - for reference, a tiling of square windows with no overlay: 0.013. It is 5× closer but every
 *   block is a fragment, so it was removed.
 *
 * Other measured decisions:
 * - a same-poster penalty inside a band: removes adjacent duplicates for ~0.0002 of error;
 * - a soft quota rather than a fairness term: an even spread triples the error, while a small
 *   bonus that only breaks ties puts the whole catalogue in the picture;
 * - leaving an unfilled sliver at the end of a run (2–3 % of the area) beats spreading the run's
 *   gutters, 0.060 vs 0.073;
 * - more bands do not improve the match (160 → 0.064, 320 → 0.066 for four times the blocks).
 *
 * Colour maths comes from `colorjs.io` (sRGB → OKLab) rather than hand-rolled matrices, so the
 * numbers match what any other colour tool would say about the same pixels.
 */

import Color from 'colorjs.io'
import path from 'node:path'
import sharp from 'sharp'
import type { MosaicBand, MosaicSource } from '../src/wall/types'
import { OUTPUT_DIR, generateMosaicPosters, wallFile } from './posters.ts'
import { listWallPosterKinds } from './wall-poster-kinds.ts'

/**
 * The portrait the mosaic has to read as.
 *
 * Committed under `mosaic-source/` because it is an input to the build, not artwork the app
 * serves: the browser never downloads it, it only receives the plan derived from it.
 */
export const MOSAIC_TARGET = 'mosaic-source/hatsune-miku.png'
/**
 * Bands of the portrait: complete artworks, natural aspect, no gaps between them.
 *
 * Density trades "each poster is large" for "the figure's shape is faithful", and the second is what
 * a viewer reads as likeness. Measured against the target at the size it appears on screen, rising
 * from 200 to 600 bands takes luminance correlation from 0.92 to 0.98 and edge correlation from
 * 0.39 to 0.83, while the per-block colour error stays flat (0.065 → 0.068) — a whole poster only
 * ever offers one colour, so density cannot help there.
 *
 * 400 is the chosen point: most of the structural gain (0.964 / 0.70), ~44 000 blocks, and bands
 * that are still ~16 world units tall, so a poster stays legible at maximum zoom. Past ~1000 bands
 * the band height falls under a pixel of the source portrait and the packing starts losing rows
 * (measured: quality drops at 1200).
 */
export const WHOLE_BANDS = 400
/**
 * Blocks every poster is guaranteed, regardless of how well it matches.
 *
 * A pure nearest-colour plan uses 24 of the 34 posters: the portrait is teal/black/white and a few
 * artworks do not match it. Spreading the artwork evenly triples the error, but a small bonus for
 * posters below their share only breaks ties, so the whole catalogue appears at no measurable cost.
 */
export const POSTER_QUOTA = 2
/** Weight of lightness in the match. Lower puts more weight on hue/chroma. */
const LIGHTNESS_WEIGHT = 0.7
/** Bands whose average coverage is below this are left empty (the transparent parts). */
const ALPHA_FLOOR = 0.5
/** Analysis width for a poster: enough to average it, small enough to be fast. */
const ANALYSIS_WIDTH = 640
/**
 * Penalty for putting the same poster twice in a row inside one band.
 *
 * In squared-distance units, so `0.01` is far above any real colour difference: it only yields when
 * nothing else is close. Adjacent duplicates are what make a mosaic look like a handful of tiles.
 */
const SAME_POSTER_PENALTY = 0.01
/**
 * Discount that makes a poster below its quota win near-ties.
 *
 * The arrangement cannot be repaired afterwards: swapping a block for a narrower poster would
 * leave a gap. So the quota is applied while packing, as a preference rather than a post-pass.
 */
const QUOTA_BONUS = 0.004

/** Colour as premultiplied 0–1 components, with its own coverage. */
type Sample = { r: number; g: number; b: number; alpha: number }

/**
 * Summed-area table of premultiplied colour plus coverage.
 *
 * Every band average is then four array reads instead of a nested loop, which is what makes the
 * packing cheap. Premultiplying by alpha stops the fully transparent black around the portrait
 * from darkening the blocks that straddle its edge.
 */
type Table = {
  r: Float64Array
  g: Float64Array
  b: Float64Array
  a: Float64Array
  stride: number
  width: number
  height: number
}

/** One poster's analysis. */
export type PosterAnalysis = {
  id: string
  /** Width ÷ height of the served wall encode: the packing uses this. */
  aspect: number
  table: Table
  /** Average colour of the entire artwork. */
  average: [number, number, number]
  averageLab: [number, number, number]
}

/** How well the arrangement matches the target; what the unit test asserts on. */
export type MosaicQuality = {
  /** Blocks in the arrangement. */
  blocks: number
  /** Mean weighted OKLab distance between each block's artwork and the target under it. */
  meanDeltaE: number
  /** 95th percentile of the same distance, so a few bad blocks cannot hide behind the mean. */
  p95DeltaE: number
  /** Distinct posters used. */
  posters: number
  /** How often the most-used poster appears. */
  mostlyUsed: number
  /** How often the least-used poster appears. */
  leastUsed: number
  /** Posters that never appear; the soft quota aims for zero. */
  missing: number
}

/**
 * One block placed in the target image, in target pixels.
 *
 * This is the intermediate form the asset renderer needs; `encodePlan` turns it into the compact
 * band-major form the browser receives.
 */
export type PlacedBlock = {
  poster: number
  left: number
  top: number
  width: number
  height: number
  /** Colour the block is expected to read as, used for the quality report. */
  color: [number, number, number]
  /** Target colour under the block, used to score the choice (never painted). */
  target: [number, number, number]
}

/** The plan plus what it was judged on, and the placed blocks the renderer consumes. */
export type MosaicPlan = {
  data: MosaicSource
  quality: MosaicQuality
  /** Placed blocks in target pixels, for the portrait renderer. */
  blocks: PlacedBlock[]
  /** Pixel size of the analysed target. */
  size: { width: number; height: number }
}

/** OKLab coordinates of a 0–1 sRGB triple, as the plain numbers the matcher scans. */
const labOf = (color: [number, number, number]): [number, number, number] => {
  const coords = new Color('srgb', color).to('oklab').coords
  return [coords[0]!, coords[1]!, coords[2]!]
}

/** Squared perceptual distance; lightness is weighted so hue and chroma lead the match. */
const distanceSquared = (left: readonly number[], right: readonly number[]): number => {
  const dl = left[0]! - right[0]!
  const da = left[1]! - right[1]!
  const db = left[2]! - right[2]!
  return LIGHTNESS_WEIGHT * dl * dl + da * da + db * db
}

/** Builds the summed-area table for one decoded RGBA buffer. */
const tableOf = (data: Buffer | Uint8Array, width: number, height: number): Table => {
  const stride = width + 1
  const size = stride * (height + 1)
  const table: Table = {
    r: new Float64Array(size),
    g: new Float64Array(size),
    b: new Float64Array(size),
    a: new Float64Array(size),
    stride,
    width,
    height,
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      const coverage = data[index + 3]! / 255
      const at = (y + 1) * stride + (x + 1)
      table.r[at] = data[index]! / 255 * coverage + table.r[at - 1] + table.r[at - stride] - table.r[at - stride - 1]
      table.g[at] = data[index + 1]! / 255 * coverage + table.g[at - 1] + table.g[at - stride] - table.g[at - stride - 1]
      table.b[at] = data[index + 2]! / 255 * coverage + table.b[at - 1] + table.b[at - stride] - table.b[at - stride - 1]
      table.a[at] = coverage + table.a[at - 1] + table.a[at - stride] - table.a[at - stride - 1]
    }
  }
  return table
}

/**
 * Average colour of a rectangle, alpha weighted.
 *
 * @returns The unpremultiplied colour, or null when the rectangle is effectively empty.
 */
const averageOf = (table: Table, x0: number, y0: number, x1: number, y1: number): Sample | null => {
  const { stride } = table
  const xa = Math.max(0, Math.round(x0))
  const xb = Math.min(table.width, Math.round(x1))
  const ya = Math.max(0, Math.round(y0))
  const yb = Math.min(table.height, Math.round(y1))
  if (xb <= xa || yb <= ya) return null
  const at = yb * stride + xb
  const above = ya * stride + xb
  const left = yb * stride + xa
  const corner = ya * stride + xa
  const coverage = table.a[at]! - table.a[above]! - table.a[left]! + table.a[corner]!
  if (coverage < 0.5) return null
  const area = (xb - xa) * (yb - ya)
  return {
    r: (table.r[at]! - table.r[above]! - table.r[left]! + table.r[corner]!) / coverage,
    g: (table.g[at]! - table.g[above]! - table.g[left]! + table.g[corner]!) / coverage,
    b: (table.b[at]! - table.b[above]! - table.b[left]! + table.b[corner]!) / coverage,
    alpha: coverage / area,
  }
}

/** Decodes one image into an analysis-sized summed-area table, applying EXIF orientation. */
const analyse = async (file: string, width: number | null): Promise<Table> => {
  let pipeline = sharp(file, { failOn: 'none' }).rotate().ensureAlpha()
  if (width !== null) pipeline = pipeline.resize({ width, fit: 'inside' })
  const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true })
  return tableOf(data, info.width, info.height)
}

/** Trims float noise so the generated module stays small and stable across runs. */
const round = (value: number, digits: number): number => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** Reads one poster into the analysis the packing uses. */
const analysePoster = async (root: string, id: string, file: string): Promise<PosterAnalysis> => {
  const table = await analyse(file, ANALYSIS_WIDTH)
  // The served encode's ratio is what the wall draws at, so packing by it keeps a whole poster
  // undistorted; the raw source can differ by the rounding of the encode's own height.
  const meta = await sharp(path.join(root, OUTPUT_DIR, wallFile(id)), { failOn: 'none' }).metadata()
  const aspect = (meta.width ?? 1) / Math.max(1, meta.height ?? 1)
  const average = averageOf(table, 0, 0, table.width, table.height)
  const color: [number, number, number] = average === null ? [0, 0, 0] : [average.r, average.g, average.b]
  return { id, aspect, table, average: color, averageLab: labOf(color) }
}

/** Weighted distance between what a block will draw and the target colour under it. */
const drawnDistance = (color: readonly number[], targetColor: readonly number[]): number =>
  distanceSquared(labOf([color[0]!, color[1]!, color[2]!]), labOf([targetColor[0]!, targetColor[1]!, targetColor[2]!]))

/**
 * Packs the portrait: one band per row, complete artworks at their natural aspect.
 *
 * Each opaque run is packed left to right; when the remainder is narrower than the narrowest
 * poster it is left empty rather than spread into gutters, which measured better (0.060 vs 0.073)
 * and keeps every block a real, uncropped artwork. Everything abuts: no gaps, no overlaps.
 */
export const packBands = (target: Table, posters: readonly PosterAnalysis[], bands: number): PlacedBlock[] => {
  const bandHeight = target.height / bands
  const narrowest = Math.min(...posters.map((poster) => bandHeight * poster.aspect))
  const blocks: PlacedBlock[] = []
  const usage = new Map<number, number>()

  for (let band = 0; band < bands; band += 1) {
    const top = band * bandHeight
    let x = 0
    while (x < target.width - 0.5) {
      const probe = averageOf(target, x, top, x + 1, top + bandHeight)
      if (probe === null || probe.alpha < ALPHA_FLOOR) {
        x += 1
        continue
      }
      // Extent of this opaque run.
      let end = x
      while (end < target.width) {
        const sample = averageOf(target, end, top, end + 1, top + bandHeight)
        if (sample === null || sample.alpha < ALPHA_FLOOR) break
        end += 1
      }

      const run: { poster: number; width: number; sample: Sample }[] = []
      let cursor = x
      let guard = 0
      while (end - cursor > narrowest * 0.98 && guard < 4096) {
        guard += 1
        let best = -1
        let bestWidth = 0
        let bestScore = Number.POSITIVE_INFINITY
        const missing = posters.some((_, index) => (usage.get(index) ?? 0) === 0)
        for (let index = 0; index < posters.length; index += 1) {
          const width = bandHeight * posters[index]!.aspect
          if (width > end - cursor) continue
          const rest = end - cursor - width
          // A remainder narrower than the narrowest poster cannot be filled; skip that choice.
          if (rest > 0.01 && rest < narrowest) continue
          const sample = averageOf(target, cursor, top, cursor + width, top + bandHeight)
          if (sample === null || sample.alpha < ALPHA_FLOOR) continue
          let score = distanceSquared(labOf([sample.r, sample.g, sample.b]), posters[index]!.averageLab)
          const previous = run[run.length - 1]
          if (previous !== undefined && previous.poster === index) score += SAME_POSTER_PENALTY
          // Soft quota: a poster short of its share wins near-ties, so the whole catalogue appears
          // without ever forcing a bad fit (and without moving a block, which would leave a gap).
          if ((usage.get(index) ?? 0) < POSTER_QUOTA) score -= QUOTA_BONUS
          // Until every poster has appeared, an unused poster that fits wins over a used one.
          if (missing && (usage.get(index) ?? 0) === 0) score -= 1
          if (score < bestScore) {
            bestScore = score
            best = index
            bestWidth = width
          }
        }
        if (best < 0) break
        const sample = averageOf(target, cursor, top, cursor + bestWidth, top + bandHeight)!
        run.push({ poster: best, width: bestWidth, sample })
        usage.set(best, (usage.get(best) ?? 0) + 1)
        cursor += bestWidth
      }

      let pen = x
      for (const item of run) {
        blocks.push({
          poster: item.poster,
          left: pen,
          top,
          width: item.width,
          height: bandHeight,
          color: posters[item.poster]!.average,
          target: [item.sample.r, item.sample.g, item.sample.b],
        })
        pen += item.width
      }
      x = end + 1
    }
  }

  return blocks
}

/** Rounds to two decimals: plan coordinates are target pixels, and 0.01 px is far below a pixel. */
const round2 = (value: number): number => Math.round(value * 100) / 100

/**
 * Packs the placed blocks into the module's band-major form.
 *
 * A band stores its own top and height, and each block only its poster index and left edge: the
 * width follows from the poster's aspect, which removes two numbers per block. At 400 bands that is
 * the difference between a ~3.5 MB plan and a ~0.5 MB one.
 */
const encodePlan = (
  blocks: readonly PlacedBlock[],
  target: Table,
  posters: readonly PosterAnalysis[],
): MosaicSource => {
  // Group by band, preserving packing order so the renderer draws the same arrangement.
  const byBand = new Map<string, PlacedBlock[]>()
  for (const block of blocks) {
    const key = `${block.top}`
    const list = byBand.get(key)
    if (list === undefined) byBand.set(key, [block])
    else list.push(block)
  }

  const bands: MosaicBand[] = []
  for (const [, band] of [...byBand.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const first = band[0]!
    bands.push({
      top: round2(first.top),
      height: round2(first.height),
      blocks: band.map((block) => [block.poster, round2(block.left)] as [number, number]),
    })
  }

  return {
    size: [target.width, target.height],
    posters: posters.map((poster) => ({
      id: poster.id,
      aspect: round(poster.aspect, 4),
      fill: [Math.round(poster.average[0] * 255), Math.round(poster.average[1] * 255), Math.round(poster.average[2] * 255)],
    })),
    bands,
  }
}

/** One block of the finished picture, as a slot the assembly can fill. */
export type SlotBlock = {
  /** Band it belongs to. */
  band: number
  /** Poster index into `MosaicSource.posters`. */
  poster: number
  left: number
  top: number
  width: number
  height: number
  /** Steps from the chest; filled in by `planSlots`. */
  level: number
}

/** The picture divided into slots, with the levels the assembly fills it in. */
export type SlotPlan = {
  size: [width: number, height: number]
  /** Height of one band, i.e. of one slot, in plan pixels. */
  bandHeight: number
  /** How many levels the walk produced. */
  levels: number
  posters: { id: string; aspect: number; fill: [number, number, number] }[]
  /** Blocks band by band: `[poster, left, level]`. */
  bands: { top: number; height: number; blocks: [number, number, number][] }[]
  /** Poster indices ordered by colour, for the gradient search. */
  colourOrder: number[]
  /** How many slots each poster type owns. */
  counts: number[]
  /**
   * Poster queue traits analysed at build time, keyed by poster id.
   *
   * Includes the current portrait's source posters and the wall queue, so matching
   * can compare aspect and colour without a hardcoded poster list.
   */
  queue?: Record<string, { aspect: number; fill: [number, number, number] }>
}

/**
 * The picture as **slots**: one per plan block, numbered by distance from the chest.
 *
 * A slot is exactly one plan block — one poster of the finished picture — so the picture is only ever
 * built by filling slots, and a poster that lands on one is the same size it had on the wall.
 *
 * `level` is a breadth-first walk outward from the block nearest the chest (a fifth of the way down,
 * centred): level 0 is the seed, level 1 its neighbours, level 2 theirs. That numbering is what makes
 * the frontier of the assembly grow as one connected region instead of appearing in scattered places.
 *
 * @param plan A generated plan.
 * @param bandsPerStep Bands a step may cross and still count as adjacent. One means "touching".
 */
export const planSlots = (plan: MosaicPlan, bandsPerStep?: number): SlotPlan => {
  const geometry = planGeometry(plan)
  const blocks: SlotBlock[] = []
  for (let band = 0; band < plan.data.bands.length; band += 1) {
    const row = plan.data.bands[band]!
    for (const [poster, left] of row.blocks) {
      blocks.push({
        band,
        poster,
        left,
        top: row.top,
        width: row.height * plan.data.posters[poster]!.aspect,
        height: row.height,
        level: 0,
      })
    }
  }

  // ---- levels: a breadth-first walk over the block grid from the chest ----
  //
  // The walk has to be isotropic, or the level sets come out as flat horizontal bands rather than
  // rings: a slot is one band tall (2.56 px here) but several times that wide, so stepping one band
  // vertically covers only a fraction of the distance of stepping one slot horizontally. The number
  // of bands per step is therefore derived from the geometry, which makes one step mean roughly the
  // same distance on both axes.
  const meanWidth = blocks.reduce((sum, block) => sum + block.width, 0) / Math.max(1, blocks.length)
  const bandsPerStepResolved = bandsPerStep ?? Math.max(1, Math.round(meanWidth / Math.max(1e-6, geometry.bandHeight)))
  const byBand: number[][] = plan.data.bands.map(() => [])
  for (let index = 0; index < blocks.length; index += 1) byBand[blocks[index]!.band]!.push(index)
  // Blocks inside a band are already in left-to-right order, which the neighbour search relies on.

  const seedPoint = { x: plan.size.width / 2, y: plan.size.height * 0.2 }
  let seed = 0
  let seedDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]!
    const distance = Math.hypot(block.left + block.width / 2 - seedPoint.x, block.top + block.height / 2 - seedPoint.y)
    if (distance < seedDistance) {
      seedDistance = distance
      seed = index
    }
  }

  /** The blocks in one band whose span overlaps `[left, right)`. */
  const overlapping = (band: number, left: number, right: number): number[] => {
    const list = byBand[band]
    if (list === undefined) return []
    let low = 0
    let high = list.length - 1
    // First block whose right edge passes `left`.
    while (low < high) {
      const middle = (low + high) >> 1
      const block = blocks[list[middle]!]!
      if (block.left + block.width <= left) low = middle + 1
      else high = middle
    }
    const found: number[] = []
    for (let cursor = low; cursor < list.length; cursor += 1) {
      const block = blocks[list[cursor]!]!
      if (block.left >= right) break
      found.push(list[cursor]!)
    }
    return found
  }

  const visited = new Uint8Array(blocks.length)
  blocks[seed]!.level = 0
  visited[seed] = 1
  let frontier = [seed]
  let level = 0
  while (frontier.length > 0) {
    const next: number[] = []
    for (const index of frontier) {
      const block = blocks[index]!
      // The band's own neighbours along the run.
      for (const other of overlapping(block.band, block.left - block.height, block.left + block.width + block.height)) {
        if (visited[other] === 1) continue
        visited[other] = 1
        blocks[other]!.level = level + 1
        next.push(other)
      }
      // And the bands that touch this one, which is where the picture grows vertically.
      for (let step = 1; step <= bandsPerStepResolved; step += 1) {
        for (const band of [block.band - step, block.band + step]) {
          for (const other of overlapping(band, block.left, block.left + block.width)) {
            if (visited[other] === 1) continue
            visited[other] = 1
            blocks[other]!.level = level + 1
            next.push(other)
          }
        }
      }
    }
    frontier = next
    level += 1
  }
  // A block the walk never reached (a detached sliver) joins the outermost level, so it is still
  // filled — just last.
  for (let index = 0; index < blocks.length; index += 1) if (visited[index] === 0) blocks[index]!.level = level

  // ---- colour order, and how many slots each artwork owns ----
  const lab = plan.data.posters.map((poster) => {
    const coords = new Color('srgb', [poster.fill[0] / 255, poster.fill[1] / 255, poster.fill[2] / 255])
      .to('oklab').coords
    return coords
  })
  const colourOrder = plan.data.posters
    .map((_, index) => index)
    .sort((a, b) => {
      const left = lab[a]!
      const right = lab[b]!
      return left[0]! - right[0]! || Math.atan2(left[2]!, left[1]!) - Math.atan2(right[2]!, right[1]!)
    })
  const counts = plan.data.posters.map(() => 0)
  for (const block of blocks) counts[block.poster] = (counts[block.poster] ?? 0) + 1

  return {
    size: [plan.size.width, plan.size.height],
    bandHeight: geometry.bandHeight,
    levels: level + 1,
    posters: plan.data.posters.map((poster) => ({ id: poster.id, aspect: poster.aspect, fill: poster.fill })),
    bands: plan.data.bands.map((band, index) => ({
      top: band.top,
      height: band.height,
      blocks: byBand[index]!.map((blockIndex) => {
        const block = blocks[blockIndex]!
        return [block.poster, block.left, block.level] as [number, number, number]
      }),
    })),
    colourOrder,
    counts,
  }
}

/**
 * Geometry of the finished picture, as the browser needs it.
 *
 * One place computes it, so `virtual:portrait-meta`, `virtual:portrait-slots` and anything that
 * reasons about the picture cannot disagree.
 *
 * @param plan A generated plan.
 */
export const planGeometry = (plan: MosaicPlan): {
  width: number
  height: number
  bandHeight: number
  rows: number
  aspect: number
  bands: number
} => {
  const bandHeight = plan.data.bands[0]?.height ?? plan.size.height
  return {
    width: plan.size.width,
    height: plan.size.height,
    bandHeight,
    rows: Math.max(1, Math.round(plan.size.height / bandHeight)),
    aspect: plan.size.width / plan.size.height,
    bands: plan.data.bands.length,
  }
}

/** Summarises the arrangement for the quality report and the unit test. */
const summarise = (blocks: readonly PlacedBlock[], posterTotal: number): MosaicQuality => {
  const errors = blocks.map((block) => Math.sqrt(drawnDistance(block.color, block.target))).sort((a, b) => a - b)
  const usage = new Map<number, number>()
  for (const block of blocks) usage.set(block.poster, (usage.get(block.poster) ?? 0) + 1)
  const counts = [...usage.values()]
  return {
    blocks: blocks.length,
    meanDeltaE: errors.reduce((sum, value) => sum + value, 0) / Math.max(1, errors.length),
    p95DeltaE: errors[Math.min(errors.length - 1, Math.floor(errors.length * 0.95))] ?? 0,
    posters: usage.size,
    mostlyUsed: counts.length === 0 ? 0 : Math.max(...counts),
    leastUsed: counts.length === 0 ? 0 : Math.min(...counts),
    missing: posterTotal - usage.size,
  }
}

/**
 * Plans the portrait from one read of the target and the artwork.
 *
 * @param target The portrait, analysed at full resolution.
 * @param posters Poster analyses, in the order the module publishes them.
 * @param bands How many bands to pack; defaults to `WHOLE_BANDS`.
 */
export const planMosaic = (
  target: Table,
  posters: readonly PosterAnalysis[],
  bands = WHOLE_BANDS,
): MosaicPlan => {
  const blocks = packBands(target, posters, bands)
  return {
    data: encodePlan(blocks, target, posters),
    quality: summarise(blocks, posters.length),
    blocks,
    size: { width: target.width, height: target.height },
  }
}

/** Analysis-sized pixels of one image, as a summed-area table. */
export type MosaicTable = Table

/** Everything the packing needs: the portrait plus one analysis per poster. */
export type MosaicInputs = {
  target: Table
  posters: PosterAnalysis[]
}

/**
 * Reads the portrait and every poster into analysis tables.
 *
 * Exported so the test can plan twice from one read (determinism) and re-derive what a block will
 * look like, instead of paying for a second full decode.
 *
 * @param root Repository root; defaults to the process working directory.
 */
export const readMosaicInputs = async (root = process.cwd()): Promise<MosaicInputs> => {
  await generateMosaicPosters(root)
  const kinds = listWallPosterKinds(path.resolve(root, '../..'))
  const target = await analyse(path.join(root, MOSAIC_TARGET), null)
  const posters: PosterAnalysis[] = []
  // One poster at a time: the table is tens of megabytes, and only its analysis is kept.
  for (const kind of kinds) posters.push(await analysePoster(root, kind.id, kind.file))
  return { target, posters }
}

/**
 * Reads the portrait and every poster, then plans the portrait.
 *
 * @param root Repository root; defaults to the process working directory.
 */
export const generateMosaic = async (root = process.cwd()): Promise<MosaicPlan> => {
  const inputs = await readMosaicInputs(root)
  const plan = planMosaic(inputs.target, inputs.posters)
  const used = new Set<number>()
  for (const band of plan.data.bands) {
    for (const [poster] of band.blocks) used.add(poster)
  }
  if (used.size !== plan.data.posters.length) {
    const missing = plan.data.posters.filter((_, index) => !used.has(index)).map((poster) => poster.id)
    throw new Error(`mosaic: finished picture omitted posters: ${missing.join(', ')}`)
  }
  return plan
}

/**
 * Builds the source text of the `virtual:mosaic` module.
 *
 * One `JSON.stringify` call keeps the literal valid by construction; the shape is documented in
 * `src/wall/types.ts` and the module contract in `src/mosaic.d.ts`.
 *
 * @param data The plan the browser consumes.
 * @param assets Import statements plus the expressions naming the resolved URLs. The tile list is
 *   data, so it is serialised here rather than in the plan: it describes files, not blocks.
 */
export const mosaicModuleSource = (
  data: MosaicSource,
  assets: {
    imports: string
    solid: string
    image: string
    intro: string
    tiles: { url: string; x: number; y: number; width: number; height: number }[]
    /** Total length of the recorded entrance, in milliseconds, as the animation was encoded. */
    introMs: number
    /** How much wider the animation's frame is than the portrait. */
    margin: number
  },
): string => [
  '// Generated by scripts/mosaic.ts from mosaic-source/ and posters-source/ — do not edit.',
  assets.imports,
  `export const portraitSolid = ${assets.solid}`,
  `export const portraitImage = ${assets.image}`,
  `export const portraitIntro = ${assets.intro}`,
  // URLs are imported bindings. Only the numeric rectangles are JSON literals.
  `export const portraitTiles = [${assets.tiles.map(({ url, ...rect }) =>
    `{url:${url}, ...${JSON.stringify(rect)}}`).join(',')}]`,
  `export const portraitIntroMs = ${assets.introMs}`,
  `export const portraitMargin = ${assets.margin}`,
  `export const mosaic = ${JSON.stringify(data)}`,
  '',
].join('\n')
