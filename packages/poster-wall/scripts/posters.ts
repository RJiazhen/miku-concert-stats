/**
 * Poster asset pipeline: one canonical shape per artwork, two WebP encodes, and the source text
 * of the `virtual:posters` module.
 *
 * Vite calls `generatePosters()` before serving or bundling. It writes the encoded files into
 * `src/generated/` (gitignored) and returns a manifest; `posterModuleSource()` turns that
 * manifest into ordinary `import` statements, so every asset URL is resolved, content-hashed
 * and existence-checked by Vite instead of being a string the bundler cannot see.
 *
 * Why not emit the files as Rollup assets (`this.emitFile`)? That API is unsupported in serve
 * mode: the dev server has no bundle step, so the browser must be able to `GET` the bytes.
 */
import sharp, { type Sharp } from 'sharp'
import { createHash } from 'node:crypto'
import { access, mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DETAIL_SOURCE_WIDTH, STANDARD_SOURCE_WIDTH } from '../src/wall/config.ts'
import { readCacheJson, writeCacheJson } from './build-cache.ts'
import { listWallPosterKinds } from './wall-poster-kinds.ts'

/** One artwork, as the app consumes it. */
export type PosterEntry = {
  /** Source file name without extension; also the poster id in the UI. */
  id: string
  /** Human title derived from the id. */
  title: string
  /** Width ÷ height of the served wall file, exactly — this drives every layout decision. */
  aspect: number
  /** Whether a sharper encode was worth writing. */
  hasDetail: boolean
}

/** Where the artwork lives, relative to the repo root. */
export const SOURCE_DIR = 'posters-source'
/** Where the encodes are written, relative to the repo root (gitignored build output). */
export const OUTPUT_DIR = 'src/generated'

/** File name of one poster's wall encode. */
export const wallFile = (id: string): string => `${id}-wall.webp`
/** File name of one poster's detail encode. */
export const detailFile = (id: string): string => `${id}-detail.webp`

/** Canonical pixel size and ratio for one poster at a requested width. */
export type CanonicalSize = { width: number; height: number; aspect: number }

/**
 * Returns the exact pixel size a poster should be encoded at.
 *
 * The size *is* the canonical shape — the source ratio rounded to whole pixels — so `sharp`'s
 * `fit: 'cover'` scales both axes by the same factor and only trims the sub-pixel sliver the
 * rounding created. Resizing by width alone would round that same height the other way and
 * squash the artwork by up to 0.115%, which then gets baked into every file.
 *
 * @param targetWidth Preferred width; `null` or larger than the source keeps the source width,
 *   because upscaling a small original adds bytes without adding detail.
 */
export const canonicalSize = (sourceWidth: number, sourceHeight: number, targetWidth: number | null): CanonicalSize => {
  const width = targetWidth === null ? sourceWidth : Math.min(targetWidth, sourceWidth)
  const height = Math.max(1, Math.round(width * sourceHeight / sourceWidth))
  return { width, height, aspect: width / height }
}

/** Encodes one WebP at an exact pixel size, center-cropping the sub-pixel remainder. */
const encode = async (image: Sharp, width: number, height: number) =>
  image.clone().rotate().resize({ width, height, fit: 'cover', position: 'centre' }).webp({ quality: 80 }).toBuffer()

/** Cache directory shared with the Vite plugin, under Cloudflare's Nuxt build cache. */
const cacheDirectory = (root: string): string =>
  path.join(path.resolve(root, '../..'), 'node_modules', '.cache', 'nuxt', 'poster-wall')

/** Returns a content signature for one source file, including encode settings. */
const encodeSignature = async (file: string, label: string): Promise<string> => {
  const hash = createHash('sha256').update(label)
  hash.update(`${STANDARD_SOURCE_WIDTH}:${DETAIL_SOURCE_WIDTH}:q80\0`)
  hash.update(await readFile(file))
  return hash.digest('hex')
}

/** Whether an encoded output file exists and is non-empty. */
const outputExists = (file: string): Promise<boolean> =>
  stat(file).then((info) => info.isFile() && info.size > 0, () => false)

/** Reads one source file's pixel size, accounting for the EXIF orientations `.rotate()` applies. */
const sourceSize = async (file: string): Promise<{ width: number; height: number } | null> => {
  const meta = await sharp(file, { failOn: 'none' }).metadata()
  if (!meta.width || !meta.height) return null
  // Orientation 5–8 swaps the axes, so the ratio has to come from the rotated size.
  const sideways = (meta.orientation ?? 1) >= 5
  return sideways ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height }
}

/**
 * Re-encodes every poster in `posters-source/` into `src/generated/` and returns the manifest.
 *
 * The output directory is rebuilt from scratch so a removed source cannot leave a stale file
 * behind. Throws when a detail encode would disagree with the wall encode by more than half a
 * pixel: that disagreement is what made the artwork jump when the zoom swapped tiers.
 *
 * @param root Repository root; defaults to the process working directory.
 */
export const generatePosters = async (root = process.cwd()): Promise<PosterEntry[]> => {
  const sourceDir = path.join(root, SOURCE_DIR)
  const outputDir = path.join(root, OUTPUT_DIR)
  await mkdir(outputDir, { recursive: true })
  // Overwrite in place, then prune orphans. Never delete-all-first: a concurrent Vite request for
  // `virtual:posters` would 500 on missing `/src/generated/*-wall.webp` mid-rebuild (dev restart /
  // export / artwork watch all call this).
  const files = (await readdir(sourceDir)).filter((file) => /\.(jpe?g|png|webp)$/i.test(file)).sort()
  const entries: PosterEntry[] = []
  const keep = new Set<string>()
  const manifestFile = path.join(cacheDirectory(root), 'poster-encodes.json')
  const cached = await readCacheJson<Record<string, string>>(manifestFile, 'poster-encodes-v2') ?? {}
  const nextManifest: Record<string, string> = {}

  for (const file of files) {
    const input = path.join(sourceDir, file)
    const size = await sourceSize(input)
    if (size === null) continue
    const id = path.parse(file).name
    const wall = canonicalSize(size.width, size.height, STANDARD_SOURCE_WIDTH)
    const wallName = wallFile(id)
    keep.add(wallName)

    // The detail encode's height comes from the wall ratio, not from the source again, so the
    // two files stay commensurate: at 1800 px wide it is exactly twice the wall file, and a
    // tier switch cannot change the scale by even a fraction.
    const detail = canonicalSize(size.width, size.height, DETAIL_SOURCE_WIDTH)
    const hasDetail = detail.width > wall.width
    const detailName = detailFile(id)
    if (hasDetail) keep.add(detailName)

    const signature = await encodeSignature(input, 'posters-source-v2')
    nextManifest[id] = signature
    const current = cached[id] === signature
      && await outputExists(path.join(outputDir, wallName))
      && (!hasDetail || await outputExists(path.join(outputDir, detailName)))
    if (current) {
      entries.push({ id, title: id.replaceAll('-', ' '), aspect: wall.aspect, hasDetail })
      continue
    }

    const image = sharp(input, { failOn: 'none' })
    await writeFile(path.join(outputDir, wallName), await encode(image, wall.width, wall.height))
    if (hasDetail) {
      const width = detail.width
      const height = Math.max(1, Math.round(width / wall.aspect))
      await writeFile(path.join(outputDir, detailName), await encode(image, width, height))
      const drift = Math.abs((width / height) / wall.aspect - 1)
      // Two integer pixel grids can only be exactly commensurate when one is a multiple of the
      // other, which arbitrary source ratios rarely allow. Bound the leftover instead.
      if (drift > 1e-3) throw new Error(`${id}: detail encode drifts ${(drift * 100).toFixed(4)}% from its wall ratio`)
    }

    entries.push({ id, title: id.replaceAll('-', ' '), aspect: wall.aspect, hasDetail })
  }

  const mosaicIds = new Set(listWallPosterKinds(path.resolve(root, '../..')).map((kind) => kind.id))
  for (const file of await readdir(outputDir)) {
    if (!/-wall\.webp$|-detail\.webp$/.test(file)) continue
    if (keep.has(file)) continue
    const id = file.replace(/-wall\.webp$|-detail\.webp$/, '')
    if (mosaicIds.has(id)) continue
    await unlink(path.join(outputDir, file))
  }
  await writeCacheJson(manifestFile, 'poster-encodes-v2', nextManifest)
  return entries
}

/** In-flight mosaic encode, shared so overlapping callers do not rewrite the same files. */
let mosaicEncodeInflight: Promise<PosterEntry[]> | null = null
/** Package root of the in-flight mosaic encode. */
let mosaicEncodeRoot = ''

/**
 * Encodes every usable wall poster for the finished picture.
 *
 * Ids are tour ids, matching the wall queue, so a filled slot can draw the same artwork.
 * A poster whose encodes are already newer than its source is left untouched.
 *
 * @param root Package root; defaults to the process working directory.
 */
const encodeMosaicPosters = async (root: string): Promise<PosterEntry[]> => {
  const outputDir = path.join(root, OUTPUT_DIR)
  await mkdir(outputDir, { recursive: true })
  const kinds = listWallPosterKinds(path.resolve(root, '../..'))
  if (kinds.length === 0) throw new Error('mosaic: no usable posters to analyse')
  const manifestFile = path.join(cacheDirectory(root), 'mosaic-encodes.json')
  const cached = await readCacheJson<Record<string, string>>(manifestFile, 'mosaic-encodes-v2') ?? {}
  const nextManifest: Record<string, string> = {}
  const entries: PosterEntry[] = []
  for (const kind of kinds) {
    const size = await sourceSize(kind.file)
    if (size === null) continue
    const wall = canonicalSize(size.width, size.height, STANDARD_SOURCE_WIDTH)
    const detail = canonicalSize(size.width, size.height, DETAIL_SOURCE_WIDTH)
    const hasDetail = detail.width > wall.width
    const wallPath = path.join(outputDir, wallFile(kind.id))
    const detailPath = path.join(outputDir, detailFile(kind.id))
    const signature = await encodeSignature(kind.file, 'mosaic-encode-v2')
    nextManifest[kind.id] = signature
    const current = cached[kind.id] === signature
      && await outputExists(wallPath)
      && (!hasDetail || await outputExists(detailPath))
    if (current) {
      const meta = await sharp(wallPath).metadata()
      const aspect = meta.width && meta.height ? meta.width / meta.height : wall.aspect
      entries.push({ id: kind.id, title: kind.title, aspect, hasDetail })
      continue
    }
    const image = sharp(kind.file, { failOn: 'none' })
    await writeFile(wallPath, await encode(image, wall.width, wall.height))
    if (hasDetail) {
      const width = detail.width
      const height = Math.max(1, Math.round(width / wall.aspect))
      await writeFile(detailPath, await encode(image, width, height))
      const drift = Math.abs((width / height) / wall.aspect - 1)
      if (drift > 1e-3) throw new Error(`${kind.id}: detail encode drifts ${(drift * 100).toFixed(4)}% from its wall ratio`)
    }
    entries.push({ id: kind.id, title: kind.title, aspect: wall.aspect, hasDetail })
  }
  await writeCacheJson(manifestFile, 'mosaic-encodes-v2', nextManifest)
  return entries
}

/**
 * Encodes every usable wall poster for the finished picture.
 *
 * Concurrent callers share one pass, so a page load cannot start a second rewrite
 * while the first is still writing the files the page is about to import.
 *
 * @param root Package root; defaults to the process working directory.
 */
export const generateMosaicPosters = async (root = process.cwd()): Promise<PosterEntry[]> => {
  if (mosaicEncodeInflight !== null && mosaicEncodeRoot === root) return mosaicEncodeInflight
  mosaicEncodeRoot = root
  const pending = encodeMosaicPosters(root).finally(() => {
    if (mosaicEncodeInflight === pending) mosaicEncodeInflight = null
  })
  mosaicEncodeInflight = pending
  return pending
}

/**
 * Reads the encodes already on disk back into a manifest, without re-encoding anything.
 *
 * The app never needs this — it imports the virtual module — but tooling and tests do: they must
 * see the same poster list the browser sees, and re-encoding just to obtain it would be slow and
 * would race a running dev server.
 */
export const readGeneratedPosters = async (root = process.cwd()): Promise<PosterEntry[]> => {
  const outputDir = path.join(root, OUTPUT_DIR)
  const files = (await readdir(outputDir)).filter((file) => file.endsWith('-wall.webp')).sort()
  const entries: PosterEntry[] = []
  for (const file of files) {
    const id = file.replace(/-wall\.webp$/, '')
    const meta = await sharp(path.join(outputDir, file)).metadata()
    if (!meta.width || !meta.height) continue
    const hasDetail = await access(path.join(outputDir, detailFile(id))).then(() => true, () => false)
    entries.push({ id, title: id.replaceAll('-', ' '), aspect: meta.width / meta.height, hasDetail })
  }
  return entries
}

/**
 * Builds the source text of the `virtual:posters` module.
 *
 * Every asset becomes a real `import`, which is the whole point: Vite resolves the file, fails
 * the build when it is missing, and content-hashes it in production. The alternative —
 * publishing `'/generated/' + id` strings — cannot be tracked, so a missing file ships as a
 * runtime 404 and a changed file keeps its old URL in caches.
 */
export const posterModuleSource = (
  entries: readonly PosterEntry[],
  assetSpecifier: (file: string) => string = (file) => JSON.stringify(`/${OUTPUT_DIR}/${file}`),
): string => {
  const imports: string[] = []
  const rows = entries.map((entry, index) => {
    // Specifiers are supplied by the Vite plugin so the files resolve from the package root.
    imports.push(`import wall${index} from ${assetSpecifier(wallFile(entry.id))}`)
    const detail = entry.hasDetail
      ? (imports.push(`import detail${index} from ${assetSpecifier(detailFile(entry.id))}`), `, srcHigh: detail${index}`)
      : ''
    return `  { id: ${JSON.stringify(entry.id)}, title: ${JSON.stringify(entry.title)}, aspect: ${entry.aspect}, src: wall${index}${detail} },`
  })
  return [
    '// Generated by scripts/posters.ts — do not edit.',
    ...imports,
    '',
    'export const posters = [',
    ...rows,
    ']',
    '',
  ].join('\n')
}
