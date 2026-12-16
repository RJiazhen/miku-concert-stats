/**
 * Shared poster kinds for the debug lab and the site poster wall.
 *
 * Both read the tour registry, the primary poster of each tour, and the packaged
 * files under `public/posters`. A later change to those sources is picked up the
 * next time either page builds its poster list.
 */

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

/** One wall poster kind, matching the site wall's tour poster. */
export type WallPosterKind = {
  /** Tour id, the same identity the site wall uses. */
  id: string
  /** Title derived from the tour id. */
  title: string
  posterKey: string
  /** Width ÷ height of the packaged poster. */
  aspect: number
  /** Absolute path of the packaged poster file. */
  file: string
  /** Packaged poster path, such as `/posters/name.webp`. */
  src: string
}

/** Aspect used when the artwork index has no size for a poster. */
const DEFAULT_ASPECT = 0.72

/**
 * Reads performance ids that exist in the built catalog.
 *
 * @param repoRoot Repository root
 */
const catalogPerformanceIds = (repoRoot: string): Set<number> | null => {
  const catalog = path.join(repoRoot, 'public/data/catalog.sqlite')
  if (!existsSync(catalog)) return null
  const require = createRequire(path.join(repoRoot, 'package.json'))
  const Database = require('better-sqlite3') as new (
    file: string,
    options?: { readonly?: boolean },
  ) => {
    prepare: (sql: string) => { all: () => Array<{ id: number }> }
    close: () => void
  }
  const db = new Database(catalog, { readonly: true })
  try {
    return new Set(db.prepare('SELECT id FROM performances').all().map((row) => row.id))
  } finally {
    db.close()
  }
}

/**
 * Lists the poster kinds the site wall shows, from the same files the site reads.
 *
 * @param repoRoot Repository root that holds `data/` and `public/posters`
 */
export const listWallPosterKinds = (repoRoot: string): WallPosterKind[] => {
  const tours = JSON.parse(readFileSync(path.join(repoRoot, 'data/tours.json'), 'utf8')) as {
    tours: Array<{ id: string; performanceIds?: number[] }>
  }
  const posters = JSON.parse(readFileSync(path.join(repoRoot, 'data/tour-posters.json'), 'utf8')) as {
    tours: Record<string, { posters?: Array<{ src?: string }> }>
  }
  const artworks = JSON.parse(readFileSync(path.join(repoRoot, 'data/poster-artworks.json'), 'utf8')) as {
    artworks?: Record<string, string>
    sizes?: Record<string, { width?: number; height?: number }>
  }
  const catalogIds = catalogPerformanceIds(repoRoot)
  const kinds: WallPosterKind[] = []
  for (const tour of tours.tours) {
    if (
      catalogIds !== null
      && !(tour.performanceIds ?? []).some((id) => catalogIds.has(id))
    ) {
      continue
    }
    const src = posters.tours[tour.id]?.posters?.[0]?.src
    if (typeof src !== 'string' || src === '') continue
    const file = path.join(repoRoot, 'public', src.replace(/^\//, ''))
    if (!existsSync(file)) continue
    const size = artworks.sizes?.[src]
    const aspect = size !== undefined
      && typeof size.width === 'number'
      && typeof size.height === 'number'
      && size.width > 0
      && size.height > 0
      ? size.width / size.height
      : DEFAULT_ASPECT
    kinds.push({
      id: tour.id,
      posterKey: artworks.artworks?.[src] ?? src,
      title: tour.id.replaceAll('-', ' '),
      aspect,
      file,
      src,
    })
  }
  return kinds
}

/**
 * Files whose change should rebuild the shared poster list.
 *
 * @param repoRoot Repository root
 */
export const wallPosterKindInputs = (repoRoot: string): string[] => [
  path.join(repoRoot, 'data/tours.json'),
  path.join(repoRoot, 'data/tour-posters.json'),
  path.join(repoRoot, 'data/poster-artworks.json'),
  path.join(repoRoot, 'public/posters'),
  path.join(repoRoot, 'public/data/catalog.sqlite'),
]
