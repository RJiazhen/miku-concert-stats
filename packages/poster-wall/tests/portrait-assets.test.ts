import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, test } from 'vitest'
import { generateMosaic, MOSAIC_TARGET } from '../scripts/mosaic'
import { PORTRAIT_FILES, generatePortraitAssets } from '../scripts/portrait-assets'
import { OUTPUT_DIR } from '../scripts/posters'
import { FLIGHT_OPTIONS, buildFlightScene, cameraScaleAt } from '../scripts/portrait-flight.ts'
import {
  PORTRAIT_IMAGE_WIDTH,
  PORTRAIT_TILE_GRID,
  PORTRAIT_TILE_LEVEL_WIDTH,
} from '../src/wall/config'

/**
 * The prerendered portrait and its animations, checked against the real artwork.
 *
 * These files are the picture the visitor sees at the settled framing, so a bug in them is not a
 * performance problem — it is the wrong image. An earlier iteration produced a portrait shifted by
 * exactly its own scale, which looked like a plausible mosaic and was only caught by comparing
 * pixels. Hence the grid comparison below.
 */
describe('portrait assets', () => {
  let targetPath: string
  /** What the build published: file names, tile rectangles, and the plan's poster order. */
  let assets: Awaited<ReturnType<typeof generatePortraitAssets>>

  beforeAll(async () => {
    // Renders into `src/generated/`, the same place the build writes: the unit project has no dev
    // server, so this is the only way these files exist.
    const plan = await generateMosaic()
    assets = await generatePortraitAssets(process.cwd(), {
      posters: plan.data.posters.map((poster) => poster.id),
      blocks: plan.blocks,
      size: plan.size,
      source: plan.data,
    })
    targetPath = path.resolve(MOSAIC_TARGET)
  }, 240_000)

  test('writes aligned solid and textured portraits and the entrance animation', async () => {
    const image = await sharp(path.join(OUTPUT_DIR, PORTRAIT_FILES.image)).metadata()
    expect(image.width).toBe(PORTRAIT_IMAGE_WIDTH)
    expect(image.hasAlpha).toBe(true)
    const solid = await sharp(path.join(OUTPUT_DIR, assets.solid)).metadata()
    expect(solid.hasAlpha).toBe(true)
    expect(solid.width! / solid.height!).toBeCloseTo(image.width! / image.height!, 3)

    // The portrait's height follows the target's own ratio, so nothing is stretched.
    const target = await sharp(targetPath).metadata()
    const expectedHeight = image.width! * (target.height! / target.width!)
    expect(Math.abs(image.height! - expectedHeight)).toBeLessThan(2)

    {
      const file = PORTRAIT_FILES.intro
      const animation = await sharp(path.join(OUTPUT_DIR, file)).metadata()
      // The encoded file must match the settings the renderer was given, or the app's timing (which
      // is published from those same settings) would be wrong.
      expect(animation.width, file).toBe(FLIGHT_OPTIONS.frameWidth)
      expect(animation.pages, file).toBe(FLIGHT_OPTIONS.frames)
      expect(animation.height, file).toBeGreaterThan(0)
      // The frame keeps the target's ratio, so the animation is not a squashed strip.
      expect(animation.height! / animation.width!).toBeCloseTo(image.height! / image.width!, 2)
    }
  }, 240_000)

  test('reads as the target portrait', async () => {
    // Compare on a coarse grid: this is about the right artwork landing in the right place, not
    // about per-pixel fidelity.
    const columns = 62
    const rows = 96
    const { data, info } = await sharp(path.join(OUTPUT_DIR, PORTRAIT_FILES.image))
      .flatten({ background: '#090a10' })
      .resize(columns, rows, { fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true })
    const target = await sharp(targetPath)
      .flatten({ background: '#090a10' })
      .resize(columns, rows, { fit: 'fill' })
      .raw()
      .toBuffer()

    const luminance = (data: Buffer, index: number): number =>
      0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!
    let sumA = 0
    let sumB = 0
    let sumAB = 0
    let sumAA = 0
    let sumBB = 0
    const count = columns * rows
    for (let index = 0; index < data.length; index += 3) {
      const a = luminance(data, index)
      const b = luminance(target, index)
      sumA += a
      sumB += b
      sumAB += a * b
      sumAA += a * a
      sumBB += b * b
    }
    const correlation = (count * sumAB - sumA * sumB)
      / Math.sqrt((count * sumAA - sumA * sumA) * (count * sumBB - sumB * sumB))
    // The plan itself correlates around 0.86 with the target; anything near zero means the rendered
    // image is shifted, flipped or scaled.
    expect(info.width).toBe(columns)
    expect(correlation).toBeGreaterThan(0.75)
  }, 240_000)

  test('keeps one poster size and pieces the picture together to the last frame', async () => {
    // The entrance has no depth: every wall poster is one row high, and it keeps that size for the
    // whole flight, so a landing is a translation rather than a zoom.
    const plan = await generateMosaic()
    const scene = await buildFlightScene(process.cwd(), {
      posters: plan.data.posters.map((poster) => poster.id),
      source: plan.data,
    })
    const heights = new Set(scene.sources.map((source) => source.rect.height.toFixed(4)))
    expect(heights.size).toBe(1)
    const landings = scene.flights.filter((flight) => flight.slot >= 0)
    // Slots are poster-sized, so the picture is built from a few hundred whole posters rather than
    // thousands of fragments; a chunk of them are filled on frame zero and have no flight.
    expect(landings.length).toBeGreaterThan(300)
    for (const flight of landings) {
      // A slot is one wall row high, so the landing rectangle has the wall cell's height.
      expect(flight.to.height).toBeCloseTo(scene.sources[flight.source]!.rect.height, 6)
      expect(flight.arrive).toBeLessThanOrEqual(1.0001)
    }
    // Most landings are a real journey; a few posters already stand on a slot and only have to be
    // resolved into the picture's detail.
    const travels: number[] = []
    for (const flight of landings) {
      const from = scene.sources[flight.source]!.rect
      const travel = Math.hypot(
        from.x + from.width / 2 - (flight.to.x + flight.to.width / 2),
        from.y + from.height / 2 - (flight.to.y + flight.to.height / 2),
      )
      travels.push(travel / from.height)
    }
    travels.sort((a, b) => a - b)
    expect(travels.filter((value) => value < 0.5).length / travels.length).toBeLessThan(0.2)
    expect(travels[Math.floor(travels.length / 2)]!).toBeGreaterThan(1)
    // Nothing in the picture exists without a poster that arrived to reveal it.
    for (const block of scene.blocks) expect(Number.isFinite(block.reveal)).toBe(true)

    // The picture is never shown finished before the last frame.
    const lastFrame = (FLIGHT_OPTIONS.frames - 2) / (FLIGHT_OPTIONS.frames - 1)
    expect(scene.blocks.some((block) => block.reveal > lastFrame)).toBe(true)
    const revealedBy = (progress: number): number =>
      scene.blocks.filter((block) => block.reveal <= progress).length / scene.blocks.length
    // The opening frame is the wall plus only the pre-filled chest, so most of the picture is later.
    expect(revealedBy(0)).toBeLessThan(0.4)
    expect(revealedBy(0.5)).toBeLessThan(0.95)
    expect(revealedBy(1)).toBe(1)
  }, 240_000)

  test('keeps the transparent margins transparent', async () => {
    // Both top corners of the target are empty, so the portrait must be empty there too rather than
    // filling the rectangle with something.
    const { data, info } = await sharp(path.join(OUTPUT_DIR, PORTRAIT_FILES.image))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const alphaAt = (x: number, y: number): number => data[(y * info.width + x) * 4 + 3] ?? 0
    expect(alphaAt(2, 2)).toBeLessThan(16)
    expect(alphaAt(info.width - 3, 2)).toBeLessThan(16)
    // The middle of the figure is opaque.
    expect(alphaAt(Math.floor(info.width / 2), Math.floor(info.height * 0.25))).toBeGreaterThan(200)
  }, 240_000)

  test('publishes a tile grid that covers the high-resolution portrait', async () => {
    const { tiles } = assets
    expect(tiles).toHaveLength(PORTRAIT_TILE_GRID.columns * PORTRAIT_TILE_GRID.rows)

    // Every tile must meet its neighbours without gaps or overlaps, and the union must be the
    // whole level — otherwise a zoomed view would show seams or missing strips.
    const covered = tiles.reduce((sum, tile) => sum + tile.width * tile.height, 0)
    const level = tiles.reduce((max, tile) => Math.max(max, tile.x + tile.width), 0)
    const levelHeight = tiles.reduce((max, tile) => Math.max(max, tile.y + tile.height), 0)
    expect(level).toBe(PORTRAIT_TILE_LEVEL_WIDTH)
    expect(covered).toBe(level * levelHeight)

    for (const tile of tiles) {
      const meta = await sharp(path.join(OUTPUT_DIR, tile.file)).metadata()
      // The file's own pixels match the rectangle the plan gives it, so it lands without scaling.
      expect(meta.width, tile.file).toBe(tile.width)
      expect(meta.height, tile.file).toBe(tile.height)
      expect(meta.hasAlpha, tile.file).toBe(true)
    }
  }, 300_000)

  test('the entrance opens on a wall, pulls back, and lands on the portrait', async () => {
    const file = path.join(OUTPUT_DIR, PORTRAIT_FILES.intro)
    const meta = await sharp(file).metadata()
    const pages = meta.pages ?? 1
    expect(pages).toBe(FLIGHT_OPTIONS.frames)

    /** Mean alpha of a frame: an empty frame is the failure this guards against. */
    const meanAlpha = async (page: number): Promise<number> => {
      const { data } = await sharp(file, { page, pages: 1 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      let sum = 0
      let count = 0
      for (let index = 3; index < data.length; index += 4 * 5) {
        sum += data[index] ?? 0
        count += 1
      }
      return sum / Math.max(1, count)
    }

    const perFrame = await Promise.all(Array.from({ length: pages }, (_, page) => meanAlpha(page)))
    // Every frame has something on it. The wall is dense, the middle of the entrance is a field of
    // posters in flight, and the last frame is the finished picture.
    expect(Math.min(...perFrame)).toBeGreaterThan(25)
    // The first frame is a wall: it has to be full, or the app's fade-in lands on background.
    expect(perFrame[0]).toBeGreaterThan(80)

    // The camera pulls back and then holds. A regression here would make the view lurch or never
    // settle, which no pixel comparison above would catch.
    const at = (progress: number): number => cameraScaleAt({ settledScale: 1 }, FLIGHT_OPTIONS, progress)
    expect(at(0)).toBeCloseTo(FLIGHT_OPTIONS.camera.reach, 5)
    for (let step = 1; step <= 10; step += 1) {
      // Strictly closer every step through the pull-back, so it reads as one continuous move.
      expect(at(step / 10 * FLIGHT_OPTIONS.camera.settle)).toBeLessThan(at((step - 1) / 10 * FLIGHT_OPTIONS.camera.settle))
    }
    // And it is a fixed camera for the whole second half: the picture fills under a still frame.
    for (const progress of [FLIGHT_OPTIONS.camera.settle, 0.8, 1]) expect(at(progress)).toBeCloseTo(1, 5)

    // The picture converges: each frame's difference from the finished frame shrinks over the
    // second half. This is what separates an assembly from a cross-dissolve, where the difference
    // would fall linearly with opacity.
    const raw = await Promise.all(Array.from({ length: pages }, (_, page) =>
      sharp(file, { page, pages: 1 }).flatten({ background: '#090a10' }).raw().toBuffer()))
    const last = raw[raw.length - 1]!
    const difference = (frame: Buffer): number => {
      let sum = 0
      let count = 0
      for (let index = 0; index < frame.length; index += 3 * 11) {
        sum += Math.abs(frame[index]! - last[index]!)
        count += 1
      }
      return sum / Math.max(1, count)
    }
    const early = difference(raw[Math.floor(pages * 0.3)]!)
    const late = difference(raw[Math.floor(pages * 0.85)]!)
    expect(late).toBeLessThan(early * 0.6)

    // The last frame is the portrait: compared block by block, a hole where a poster used to be
    // would show up as one large local difference rather than a global one. The frame carries a
    // margin around the picture (`FLIGHT_OPTIONS.margin`), so only its centre is compared.
    const width = meta.width!
    const height = meta.height!
    // `margin` is the share of the frame the pattern occupies, so the pattern is that fraction of
    // the frame, centred.
    const portraitWidth = Math.round(width * FLIGHT_OPTIONS.margin)
    const portraitHeight = Math.round(height * FLIGHT_OPTIONS.margin)
    const frame = await sharp(file, { page: pages - 1, pages: 1 })
      .extract({
        left: Math.round((width - portraitWidth) / 2),
        top: Math.round((height - portraitHeight) / 2),
        width: portraitWidth,
        height: portraitHeight,
      })
      .flatten({ background: '#090a10' })
      .raw()
      .toBuffer()
    const portrait = await sharp(path.join(OUTPUT_DIR, PORTRAIT_FILES.image))
      .resize(portraitWidth, portraitHeight, { fit: 'fill' })
      .flatten({ background: '#090a10' })
      .raw()
      .toBuffer()
    const block = 12
    let worst = 0
    for (let y = 0; y + block <= portraitHeight; y += block) {
      for (let x = 0; x + block <= portraitWidth; x += block) {
        let sum = 0
        for (let dy = 0; dy < block; dy += 1) {
          for (let dx = 0; dx < block; dx += 1) {
            const at = ((y + dy) * portraitWidth + (x + dx)) * 3
            sum += Math.abs(frame[at]! - portrait[at]!)
          }
        }
        worst = Math.max(worst, sum / (block * block))
      }
    }
    // WebP at different qualities is the only expected difference.
    expect(worst).toBeLessThan(60)
  }, 300_000)

  test('animations are small enough to download on demand', async () => {
    // The three files are fetched together the first time the portrait is opened, so their size is
    // part of the design. These bounds are loose; they fail on an order-of-magnitude regression.
    const bytes = (await readFile(path.join(OUTPUT_DIR, PORTRAIT_FILES.intro))).byteLength
    // ~9.2 MB: the entrance opens on a full wall of artwork before any of the picture exists, which
    // is the most expensive part of it; the bound fails on an order-of-magnitude regression.
    expect(bytes).toBeLessThan(10_000_000)
    const imageBytes = (await readFile(path.join(OUTPUT_DIR, PORTRAIT_FILES.image))).byteLength
    // At 4096 px wide this is ~4.9 MB; the bound fails only on an order-of-magnitude regression.
    expect(imageBytes).toBeLessThan(8_000_000)
  }, 240_000)
})
