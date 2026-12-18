/**
 * Build-time portrait assets: the finished image and its two entrance animations.
 *
 * The portrait is ~11 000 blocks. Painting them on every frame of the entrance and again for every
 * still frame is the expensive part of the feature, and a raw `drawImage` is a cache hit. So the
 * build renders the same plan three times:
 *
 * - **`portrait-solid.webp`** — the same slots painted with the flight materials’ average colors.
 * - **`portrait-image.webp`** — the finished portrait at full width, transparent where the target
 *   is transparent. The runtime blits it, so a settled frame costs one `drawImage`.
 * - **`portrait-intro.webp`** — the entrance as an animated WebP: a few dozen posters fly in from
 *   outside the frame, shrinking into the cells they belong to, while the portrait sharpens behind
 *   them. There is deliberately no reverse animation: a second file would cost another 3 MB for an
 *   exit that only needs to fade out, so the way back simply fades.
 *
 * Rendering happens on `@napi-rs/canvas` in Node (measured: 12 frames of 11 000 draws take ~140 ms),
 * and the frames are encoded by `sharp` from a vertical strip of raw frames — no system binaries.
 *
 * The wave is deliberately coarse: at animation size a block is a couple of pixels, so a per-block
 * schedule would be invisible. Blocks are grouped into rings by their distance from the portrait's
 * centre of mass, and a ring's opacity/scale is what moves.
 */

import { createCanvas, loadImage, type Image } from '@napi-rs/canvas'
import { mkdir, stat } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import {
  PORTRAIT_IMAGE_WIDTH,
  PORTRAIT_TILE_GRID,
  PORTRAIT_TILE_LEVEL_WIDTH,
} from '../src/wall/config.ts'
import { OUTPUT_DIR, wallFile } from './posters.ts'
import {
  FLIGHT_OPTIONS,
  buildFlightScene,
  encodeFlight,
  renderFlightFrames,
  type FlightSettings,
} from './portrait-flight.ts'
import { MOSAIC_TARGET, type PlacedBlock } from './mosaic.ts'
import type { MosaicSource } from '../src/wall/types.ts'

/** One high-resolution tile: where it belongs in the full-resolution portrait. */
export type PortraitTile = {
  /** File name, relative to `src/generated/`. */
  file: string
  /** Rectangle in the high-resolution portrait's own pixels. */
  x: number
  y: number
  width: number
  height: number
}

/** The low-resolution portrait, its two animations, and the detail tiles. */
export type PortraitAssets = {
  solid: string
  image: string
  intro: string
  tiles: PortraitTile[]
}

/** What the renderer needs. */
export type PortraitRenderInput = {
  /** Poster ids, in the order `PlacedBlock.poster` indexes into. */
  posters: readonly string[]
  /** Blocks in target pixels. */
  blocks: readonly PlacedBlock[]
  /** Pixel size of the analysed target; the plan's geometry is relative to it. */
  size: { width: number; height: number }
  /** The plan as the browser receives it; the animation is built from its bands. */
  source: MosaicSource
}

/** File names written into `src/generated/`. */
export const PORTRAIT_FILES = {
  solid: 'portrait-solid.webp',
  image: 'portrait-image.webp',
  intro: 'portrait-intro.webp',
} as const

/** File name of one detail tile. */
export const portraitTileFile = (column: number, row: number): string =>
  `portrait-tile-${column}-${row}.webp`

/**
 * Decodes every poster once at the size a portrait block needs.
 *
 * Every band has the same height, so a poster's blocks all share one pixel size; the wall encode
 * is decoded once and drawn into that size by the canvas.
 */
const decodePosters = async (
  root: string,
  posters: readonly string[],
  bandHeight: number,
): Promise<{ image: Image; width: number; height: number }[]> => {
  const decoded: { image: Image; width: number; height: number }[] = []
  for (const id of posters) {
    const file = path.join(root, OUTPUT_DIR, wallFile(id))
    const meta = await sharp(file).metadata()
    const aspect = (meta.width ?? 1) / Math.max(1, meta.height ?? 1)
    decoded.push({ image: await loadImage(file), width: bandHeight * aspect, height: bandHeight })
  }
  return decoded
}

/**
 * Draws a rectangle of the portrait into a context whose origin is that rectangle's top-left.
 *
 * This is what makes both the tiles and the animation possible: a tile is one region of the
 * full-resolution portrait, and a frame is the region scaled down. Blocks outside the region are
 * skipped, so drawing a tile costs only the blocks it contains.
 *
 * @param context Destination context, already translated so (0, 0) is `region`'s top-left.
 * @param posters Decoded artwork, indexed like `block.poster`.
 * @param blocks Blocks in target pixels.
 * @param region Rectangle of the target to draw, in target pixels.
 * @param scale Canvas pixels per target pixel.
 */
const drawRegion = (
  context: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  posters: readonly { image: Image; width: number; height: number }[],
  blocks: readonly PlacedBlock[],
  region: { left: number; top: number; width: number; height: number },
  scale: number,
): void => {
  const right = region.left + region.width
  const bottom = region.top + region.height
  for (const block of blocks) {
    // Cheap rectangle rejection: most blocks are outside any given tile.
    if (block.left + block.width < region.left || block.left > right) continue
    if (block.top + block.height < region.top || block.top > bottom) continue
    const poster = posters[block.poster]!
    context.drawImage(
      poster.image,
      (block.left - region.left) * scale,
      (block.top - region.top) * scale,
      block.width * scale,
      block.height * scale,
    )
  }
}

/**
 * Encodes a strip of raw frames as an animated WebP that plays exactly once.
 *
 * @param strip Raw frames stacked vertically.
 * @param frames How many frames are in the strip.
 * @param file Destination path.
 */
export const generatePortraitAssets = async (
  root: string,
  input: PortraitRenderInput,
  options: {
    outputDir?: string
    parts?: readonly ('image' | 'tiles' | 'animations')[]
    /** Animation knobs; defaults to `FLIGHT_OPTIONS`. */
    flight?: FlightSettings
  } = {},
): Promise<PortraitAssets> => {
  // The experiment harness renders the same blocks at several densities into `temp/`, which is why
  // the destination is a parameter rather than derived from the repository root alone.
  const outputDir = options.outputDir ?? path.join(root, OUTPUT_DIR)
  await mkdir(outputDir, { recursive: true })
  // Everything by default; the experiment harness rebuilds one part at a time. A part that is
  // requested but whose files are missing is still rendered, so a partial run can never leave the
  // asset set inconsistent (the poster step wipes `src/generated/` before re-encoding).
  const parts = new Set(options.parts ?? ['image', 'tiles', 'animations'])
  const exists = async (file: string): Promise<boolean> =>
    stat(path.join(outputDir, file)).then(() => true, () => false)
  if (!parts.has('image') && !(await exists(PORTRAIT_FILES.image))) parts.add('image')
  if (!parts.has('tiles') && !(await exists(portraitTileFile(0, 0)))) parts.add('tiles')
  if (!parts.has('animations') && !(await exists(PORTRAIT_FILES.intro))) parts.add('animations')

  const bandHeight = input.blocks[0]?.height ?? 1
  const posters = await decodePosters(root, input.posters, bandHeight)
  const region = { left: 0, top: 0, width: input.size.width, height: input.size.height }

  const renderSolid = parts.has('image') || !(await exists(PORTRAIT_FILES.solid))
  const artwork = renderSolid ? await loadImage(path.join(root, MOSAIC_TARGET)) : null

  // Snap shared edges once to avoid translucent seams between adjacent flat fills.
  if (artwork) {
    const width = PORTRAIT_IMAGE_WIDTH / 2
    const scale = width / input.size.width
    const solid = createCanvas(width, Math.round(input.size.height * scale))
    const brush = solid.getContext('2d')
    for (const block of input.blocks) {
      const x = Math.round(block.left * scale)
      const y = Math.round(block.top * scale)
      const right = Math.round((block.left + block.width) * scale)
      const bottom = Math.round((block.top + block.height) * scale)
      brush.fillStyle = `rgb(${input.source.posters[block.poster]!.fill.join(',')})`
      brush.fillRect(x, y, right - x, bottom - y)
    }
    // All slots have landed. Use the artwork itself as the complete reveal mask,
    // filling narrow gaps and retaining the film's 28% artwork at maximum distance.
    const distant = createCanvas(width, solid.height)
    const context = distant.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(artwork, 0, 0, width, solid.height)
    context.globalCompositeOperation = 'source-atop'
    context.globalAlpha = 0.72
    context.drawImage(solid, 0, 0)
    await sharp(distant.toBuffer('image/png')).webp({ lossless: true }).toFile(path.join(outputDir, PORTRAIT_FILES.solid))
  }

  // ---- the finished portrait, at the resolution used for the wide view ----
  if (parts.has('image') && artwork) {
    const imageScale = PORTRAIT_IMAGE_WIDTH / input.size.width
    const imageHeight = Math.round(input.size.height * imageScale)
    const full = createCanvas(PORTRAIT_IMAGE_WIDTH, imageHeight)
    const context = full.getContext('2d')
    drawRegion(context, posters, input.blocks, region, imageScale)
    // Clip the textured end of the zoom blend without tinting individual posters.
    context.imageSmoothingQuality = 'high'
    context.globalCompositeOperation = 'destination-in'
    context.drawImage(artwork, 0, 0, full.width, full.height)
    const pixels = context.getImageData(0, 0, full.width, full.height).data
    await sharp(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength), {
      raw: { width: full.width, height: full.height, channels: 4 },
    })
      .webp({ quality: 80, effort: 5 })
      .toFile(path.join(outputDir, PORTRAIT_FILES.image))
  }

  // ---- the detail tiles ----
  //
  // Rendered one tile at a time: the full-resolution portrait is ~234 megapixels, which would be
  // most of a gigabyte as one canvas. A tile is only as large as the region it covers, and the
  // destination rectangle is translated so the same block loop draws it.
  const tiles: PortraitTile[] = []
  if (parts.has('tiles')) {
  const levelScale = PORTRAIT_TILE_LEVEL_WIDTH / input.size.width
  const levelHeight = Math.round(input.size.height * levelScale)
  const tileWidth = Math.ceil(PORTRAIT_TILE_LEVEL_WIDTH / PORTRAIT_TILE_GRID.columns)
  const tileHeight = Math.ceil(levelHeight / PORTRAIT_TILE_GRID.rows)
  for (let row = 0; row < PORTRAIT_TILE_GRID.rows; row += 1) {
    for (let column = 0; column < PORTRAIT_TILE_GRID.columns; column += 1) {
      const x = column * tileWidth
      const y = row * tileHeight
      const width = Math.min(tileWidth, PORTRAIT_TILE_LEVEL_WIDTH - x)
      const height = Math.min(tileHeight, levelHeight - y)
      const canvas = createCanvas(width, height)
      const context = canvas.getContext('2d')
      context.clearRect(0, 0, width, height)
      // The tile's own corner is the origin of its region, so the blocks land in the right place.
      drawRegion(context, posters, input.blocks, {
        left: x / levelScale,
        top: y / levelScale,
        width: width / levelScale,
        height: height / levelScale,
      }, levelScale)
      const pixels = context.getImageData(0, 0, width, height).data
      const file = portraitTileFile(column, row)
      await sharp(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength), {
        raw: { width, height, channels: 4 },
      })
        .webp({ quality: 72, effort: 2 })
        .toFile(path.join(outputDir, file))
      tiles.push({ file, x, y, width, height })
    }
  }
  }

  if (!parts.has('animations')) return { ...PORTRAIT_FILES, tiles }

  // ---- the entrance, recorded frame by frame ----
  //
  // The animation is the only picture during the entrance: the runtime swaps to the still image
  // when it ends rather than blending the two, so the last frame has to be the portrait. It is
  // built tile by tile, which is why it reads as an assembly rather than a fade.
  const flight = options.flight ?? FLIGHT_OPTIONS
  const scene = await buildFlightScene(root, { posters: input.posters, source: input.source }, flight)
  const rendered = renderFlightFrames(scene, flight)
  await encodeFlight(rendered, path.join(outputDir, PORTRAIT_FILES.intro), flight)

  // Reports the asset sizes in the build log: these are what the first press downloads.
  if (process.env.PORTRAIT_ASSETS_VERBOSE === '1') {
    const sizes = await Promise.all([
      ...Object.entries(PORTRAIT_FILES).map(async ([key, file]) => {
        const { size } = await stat(path.join(outputDir, file))
        return `${key} ${Math.round(size / 1024)} KiB`
      }),
      (async () => {
        const total = await Promise.all(tiles.map(async (tile) => (await stat(path.join(outputDir, tile.file))).size))
        return `${tiles.length} tiles ${Math.round(total.reduce((sum, bytes) => sum + bytes, 0) / 1024 / 1024 * 10) / 10} MiB total`
      })(),
    ])
    console.log(`portrait assets: ${sizes.join(', ')}`)
  }

  return { ...PORTRAIT_FILES, tiles }
}
