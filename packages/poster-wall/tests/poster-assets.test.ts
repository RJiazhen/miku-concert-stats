import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { expect, test } from 'vitest'
import { OUTPUT_DIR, SOURCE_DIR, canonicalSize, posterModuleSource } from '../scripts/posters'
import { DETAIL_SOURCE_WIDTH, STANDARD_SOURCE_WIDTH } from '../src/wall/config'

/**
 * The poster encodes are produced by `scripts/posters.ts` before every dev run and build, and
 * the wall trusts them completely: it sizes each cell from `aspect` and draws the file into it.
 * Any disagreement between those numbers and the pixels shows up as stretched artwork, so the
 * invariants are checked against the real files instead of being assumed.
 */

const generatedDir = path.resolve(OUTPUT_DIR)
const sourceDir = path.resolve(SOURCE_DIR)

/** Reads one image's pixel size. */
const sizeOf = async (file: string): Promise<{ width: number; height: number }> => {
  const meta = await sharp(file).metadata()
  return { width: meta.width ?? 0, height: meta.height ?? 0 }
}

/** Reads a poster's source pixel size; all sources in this repo are orientation 1. */
const sourceSizeOf = async (id: string): Promise<{ width: number; height: number }> => {
  const files = await readdir(sourceDir)
  const file = files.find((candidate) => path.parse(candidate).name === id)
  if (file === undefined) throw new Error(`no source for ${id}`)
  const meta = await sharp(path.join(sourceDir, file), { failOn: 'none' }).metadata()
  return { width: meta.width ?? 0, height: meta.height ?? 0 }
}

/** Every generated asset, grouped by poster id. */
const assets = async (): Promise<{ ids: string[]; wall: Map<string, string>; detail: Map<string, string> }> => {
  const files = (await readdir(generatedDir)).filter((file) => file.endsWith('.webp'))
  const wall = new Map<string, string>()
  const detail = new Map<string, string>()
  for (const file of files) {
    if (file.endsWith('-wall.webp')) wall.set(file.replace(/-wall\.webp$/, ''), path.join(generatedDir, file))
    else if (file.endsWith('-detail.webp')) detail.set(file.replace(/-detail\.webp$/, ''), path.join(generatedDir, file))
  }
  return { ids: [...wall.keys()].sort(), wall, detail }
}

test('canonicalSize keeps one exact ratio and never upscales', () => {
  // The module publishes `aspect`, and the encoder receives the very same integers, so the cell
  // can map the bitmap onto the wall with one uniform scale. This pins that identity.
  for (const [sourceWidth, sourceHeight] of [[1800, 869], [1200, 630], [403, 500], [1697, 2400], [64, 64]]) {
    const wall = canonicalSize(sourceWidth, sourceHeight, STANDARD_SOURCE_WIDTH)
    expect(wall.aspect).toBe(wall.width / wall.height)
    expect(wall.width).toBeLessThanOrEqual(Math.min(STANDARD_SOURCE_WIDTH, sourceWidth))
    // The ratio it reports is the source ratio rounded to whole pixels.
    expect(wall.height).toBe(Math.round(wall.width * sourceHeight / sourceWidth))
  }
})

test('every source gets a wall encode that is a center crop, never a squash', async () => {
  const { ids, wall } = await assets()
  const sources = (await readdir(sourceDir)).filter((file) => /\.(jpe?g|png|webp)$/i.test(file))
  expect(sources.every((file) => ids.includes(path.parse(file).name)), 'one wall encode per source').toBe(true)

  for (const id of sources.map((file) => path.parse(file).name)) {
    const encoded = await sizeOf(wall.get(id)!)
    const source = await sourceSizeOf(id)
    // Height must be *exactly* the source ratio rounded to whole pixels: that is the size the
    // build asks sharp for, so `fit: 'cover'` scales uniformly and trims only the sub-pixel
    // sliver. A width-only resize rounds the same number the other way and squashes the art.
    expect(encoded.height, `${id} crop`).toBe(Math.round(encoded.width * source.height / source.width))
    expect(encoded.width, `${id} upscale`).toBeLessThanOrEqual(Math.min(STANDARD_SOURCE_WIDTH, source.width))
  }
})

test('the detail encode never disagrees with the wall encode by more than half a pixel', async () => {
  const { wall, detail } = await assets()
  expect(detail.size).toBeGreaterThan(0)

  const sourceIds = new Set((await readdir(sourceDir)).map((file) => path.parse(file).name))
  for (const id of detail.keys()) {
    if (!sourceIds.has(id)) continue
    const encoded = await sizeOf(detail.get(id)!)
    const base = await sizeOf(wall.get(id)!)
    const source = await sourceSizeOf(id)
    const drift = Math.abs((encoded.width / encoded.height) / (base.width / base.height) - 1)
    expect(drift, `${id} tier drift`).toBeLessThan(1e-3)
    expect(encoded.width, `${id} detail upscale`).toBeLessThanOrEqual(Math.min(DETAIL_SOURCE_WIDTH, source.width))
    // When the source supports the full detail width the two encodes are exactly commensurate,
    // so switching tier at maximum zoom cannot move the artwork at all.
    if (source.width >= DETAIL_SOURCE_WIDTH) {
      expect(encoded.width, `${id} detail width`).toBe(base.width * 2)
      expect(encoded.height, `${id} detail height`).toBe(base.height * 2)
    }
  }
})

test('the virtual module imports one real asset per poster', async () => {
  const { ids: allIds, detail } = await assets()
  const sourceIds = new Set((await readdir(sourceDir)).map((file) => path.parse(file).name))
  const ids = allIds.filter((id) => sourceIds.has(id))
  const source = posterModuleSource(ids.map((id) => ({
    id,
    title: id.replaceAll('-', ' '),
    aspect: 0.5,
    hasDetail: detail.has(id),
  })))

  // Every poster contributes a real `import`, which is what gives Vite something to resolve,
  // hash and fail on — a plain string path would ship as a runtime 404 instead.
  expect(source.match(/^import wall\d+ from "\/src\/generated\//gm)).toHaveLength(ids.length)
  expect(source.match(/^ {2}\{ id: /gm)).toHaveLength(ids.length)
  for (const id of ids) expect(source).toContain(`/src/generated/${id}-wall.webp`)

  // The committed type contract must stay in step with what the module exports.
  const declaration = await readFile(path.resolve('src/posters.d.ts'), 'utf8')
  expect(declaration).toContain("declare module 'virtual:posters'")
  expect(declaration).toContain('export const posters: Poster[]')
})
