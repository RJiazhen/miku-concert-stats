import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { generatePosters, OUTPUT_DIR, SOURCE_DIR } from '../scripts/posters'

/**
 * Encodes the poster artwork when `src/generated/` is missing or incomplete.
 *
 * The asset tests assert against the pixels the build produced, so they need those files. A dev
 * server would normally have created them already; a fresh clone or a CI job would not, so this
 * runs the same generator instead of depending on a server having been up.
 */
export const setup = async (): Promise<void> => {
  const sources = (await readdir(path.resolve(SOURCE_DIR))).filter((file) => /\.(jpe?g|png|webp)$/i.test(file))
  const encodes = (await readdir(path.resolve(OUTPUT_DIR)).catch(() => []))
    .filter((file) => file.endsWith('-wall.webp'))
  // One wall encode per source: anything less means a previous run was interrupted.
  if (sources.every((file) => encodes.includes(`${path.parse(file).name}-wall.webp`))) return
  await generatePosters()
}
