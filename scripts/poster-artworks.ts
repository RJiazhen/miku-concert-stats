/**
 * Writes `data/poster-artworks.json`: one artwork id and one natural size per
 * packaged poster.
 *
 * Posters are compared by file content, so tours that reuse one image through
 * different paths (the three `mikupa-2011-*` previews, for example) share one
 * artwork id. The recorded width and height let the poster wall lay out the
 * correct slot shape (and its skeleton) before any image has downloaded.
 *
 * Usage:
 *   tsx scripts/poster-artworks.ts       # rewrite the index
 *   # or, as part of packaging: vp run posters:package
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { postersForTourEntry, type TourPostersFile } from '../shared/homepage-carousel.ts'

/** Path of the generated index, relative to the repo root. */
const INDEX_PATH = path.join('data', 'poster-artworks.json')

/** Layout version written by this script. */
const INDEX_VERSION = 2

/** Repo-relative file behind a public URL such as `/posters/x.webp`. */
const publicFileFromSrc = (src: string): string =>
  path.join(process.cwd(), 'public', src.replace(/^\//, ''))

/** Short content hash used as the artwork id. */
const hashOf = (file: string): string =>
  createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12)

/** Natural pixel size of one packaged poster. */
const sizeOf = async (file: string): Promise<{ width: number; height: number }> => {
  const metadata = await sharp(file).metadata()
  return { width: metadata.width ?? 0, height: metadata.height ?? 0 }
}

/** Every packaged poster path referenced by the registry, in registry order. */
const posterPaths = (data: TourPostersFile): string[] => {
  const paths: string[] = []
  const seen = new Set<string>()
  for (const entry of Object.values(data.tours)) {
    for (const poster of postersForTourEntry(entry)) {
      if (seen.has(poster.src)) continue
      seen.add(poster.src)
      paths.push(poster.src)
    }
  }
  return paths
}

/**
 * Regenerates the artwork index from the packaging output.
 * Returns the number of poster paths written.
 */
export const writePosterArtworkIndex = async (): Promise<number> => {
  const data = JSON.parse(
    readFileSync(path.join(process.cwd(), 'data', 'tour-posters.json'), 'utf8'),
  ) as TourPostersFile
  const artworks: Record<string, string> = {}
  const sizes: Record<string, { width: number; height: number }> = {}
  for (const src of posterPaths(data)) {
    const file = publicFileFromSrc(src)
    // A poster that has not been packaged yet keeps a stable id of its own path,
    // so a stale run never merges two different images.
    if (!existsSync(file)) {
      artworks[src] = `pending:${src}`
      continue
    }
    artworks[src] = `art-${hashOf(file)}`
    sizes[src] = await sizeOf(file)
  }
  const sortedArtworks = Object.fromEntries(
    Object.entries(artworks).sort(([a], [b]) => a.localeCompare(b)),
  )
  const sortedSizes = Object.fromEntries(Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b)))
  // Avoid restarting the running lab when Nuxt packages an unchanged catalog.
  const file = path.join(process.cwd(), INDEX_PATH)
  const content = `${JSON.stringify({ version: INDEX_VERSION, artworks: sortedArtworks, sizes: sortedSizes }, null, 2)}\n`
  const changed = !existsSync(file) || readFileSync(file, 'utf8') !== content
  if (changed) writeFileSync(file, content)
  const groups = new Map<string, number>()
  for (const id of Object.values(sortedArtworks)) groups.set(id, (groups.get(id) ?? 0) + 1)
  const shared = [...groups.values()].filter((size) => size > 1)
  console.log(
    `${changed ? 'Wrote' : 'Reused'} ${Object.keys(sortedArtworks).length} poster(s) in ${INDEX_PATH}; ` +
      `${Object.keys(sortedSizes).length} sized; ${shared.length} shared artwork group(s).`,
  )
  return Object.keys(sortedArtworks).length
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  try {
    await writePosterArtworkIndex()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(message)
    process.exit(1)
  }
}
