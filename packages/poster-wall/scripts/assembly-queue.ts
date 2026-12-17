/**
 * Analyses the poster queue the browser's wall shows, for assembly slot matching.
 *
 * The analysis is kept out of `vite-plugin.ts` so its code hash participates in the slot cache
 * key without invalidating when unrelated plugin code changes.
 */

import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { SOURCE_DIR } from './posters.ts'

/** Average colour and aspect of one queue image. */
export type QueueTrait = { aspect: number; fill: [number, number, number] }

/** Matches the image extensions the assembly queue analyser accepts. */
const QUEUE_IMAGE = /\.(jpe?g|png|webp)$/i

/**
 * Measures aspect and average colour of one poster file.
 *
 * @param file Absolute image path
 */
const analyseQueueFile = async (file: string): Promise<QueueTrait | null> => {
  try {
    const image = sharp(file, { failOn: 'none' }).rotate()
    const meta = await image.metadata()
    const sideways = (meta.orientation ?? 1) >= 5
    const width = sideways ? meta.height ?? 1 : meta.width ?? 1
    const height = sideways ? meta.width ?? 1 : meta.height ?? 1
    const sample = await sharp(file, { failOn: 'none' })
      .rotate()
      .resize({ width: 24, height: 24, fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    let r = 0
    let g = 0
    let b = 0
    const channels = sample.info.channels
    const pixels = Math.max(1, sample.info.width * sample.info.height)
    for (let index = 0; index < sample.data.length; index += channels) {
      r += sample.data[index]!
      g += sample.data[index + 1] ?? sample.data[index]!
      b += sample.data[index + 2] ?? sample.data[index]!
    }
    return {
      aspect: width / Math.max(1, height),
      fill: [Math.round(r / pixels), Math.round(g / pixels), Math.round(b / pixels)],
    }
  } catch {
    return null
  }
}

/**
 * Analyses the current poster queue for assembly matching.
 *
 * Site builds read packaged tour posters and key them by tour id. The lab falls
 * back to `posters-source`, keyed by file name.
 *
 * @param packageRoot Root of the poster-wall package
 * @param repoRoot Repository root holding `public/posters` and `data/tour-posters.json`
 */
export const analyseAssemblyQueue = async (
  packageRoot: string,
  repoRoot: string,
): Promise<Record<string, QueueTrait>> => {
  const queue: Record<string, QueueTrait> = {}
  const sourceDir = path.join(packageRoot, SOURCE_DIR)
  const sourceFiles = await readdir(sourceDir).catch(() => [] as string[])
  for (const file of sourceFiles) {
    if (!QUEUE_IMAGE.test(file)) continue
    const trait = await analyseQueueFile(path.join(sourceDir, file))
    if (trait !== null) queue[path.parse(file).name] = trait
  }

  const siteDir = path.join(repoRoot, 'public', 'posters')
  const siteFiles = await readdir(siteDir).catch(() => null)
  if (siteFiles === null) return queue
  const byFile = new Map<string, QueueTrait>()
  for (const file of siteFiles) {
    if (!QUEUE_IMAGE.test(file)) continue
    const trait = await analyseQueueFile(path.join(siteDir, file))
    if (trait === null) continue
    byFile.set(file, trait)
    queue[path.parse(file).name] = trait
  }

  const raw = await readFile(path.join(repoRoot, 'data', 'tour-posters.json'), 'utf8').catch(() => null)
  if (raw === null) return queue
  try {
    const parsed = JSON.parse(raw) as {
      tours?: Record<string, { posters?: { src?: string }[] }>
    }
    for (const [tourId, tour] of Object.entries(parsed.tours ?? {})) {
      const src = tour.posters?.[0]?.src
      if (typeof src !== 'string') continue
      const trait = byFile.get(path.basename(src))
      if (trait !== undefined) queue[tourId] = trait
    }
  } catch {
    return queue
  }
  return queue
}
