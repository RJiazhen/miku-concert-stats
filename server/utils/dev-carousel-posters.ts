import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import {
  carouselYPercentOf,
  DEFAULT_CAROUSEL_Y_PERCENT,
  postersForTourEntry,
  type HomepagePosterRecord,
  type TourPostersFile,
} from '../../shared/homepage-carousel.ts'
import { parseTours, type Tour } from '../../shared/tours.ts'
import toursFile from '../../data/tours.json'

/** Absolute repo root for the current Nitro process (worktree cwd). */
export const carouselPostersRepoRoot = (): string => process.cwd()

/** On-disk path of the tour poster registry. */
export const tourPostersJsonPath = (root = carouselPostersRepoRoot()): string =>
  path.join(root, 'data', 'tour-posters.json')

/** One tunable poster row for the `/dev/carousel-poster-y` page. */
export type DevCarouselPosterRow = {
  tourId: string
  tourName: string
  posterIndex: number
  src: string
  originalSrc: string
  sourceLabel: string
  carouselYPercent: number
  /** Newest catalog/planned stop date for the tour (`YYYY-MM-DD` or `YYYY`); empty when unknown. */
  sortDate: string
}

/** Reads and parses `data/tour-posters.json`. */
export const readTourPostersFile = (root = carouselPostersRepoRoot()): TourPostersFile => {
  const raw = readFileSync(tourPostersJsonPath(root), 'utf8')
  return JSON.parse(raw) as TourPostersFile
}

/** Loads `performances.id → start_date` from the built catalog when present. */
const performanceStartDates = (root = carouselPostersRepoRoot()): Map<number, string> => {
  const catalog = path.join(root, 'public', 'data', 'catalog.sqlite')
  if (!existsSync(catalog)) return new Map()
  const db = new Database(catalog, { readonly: true, fileMustExist: true })
  try {
    const rows = db
      .prepare(`SELECT id, start_date FROM performances WHERE start_date IS NOT NULL AND start_date != ''`)
      .all() as Array<{ id: number; start_date: string }>
    return new Map(rows.map((row) => [row.id, row.start_date]))
  } finally {
    db.close()
  }
}

/**
 * Newest stop date for a tour: latest catalog `start_date`, else registry
 * `originalLastDate` / `originalFirstDate` for undated (cancelled) tours.
 */
const newestTourSortDate = (tour: Tour, dates: ReadonlyMap<number, string>): string => {
  let latest = ''
  for (const performanceId of tour.performanceIds) {
    const date = dates.get(performanceId)?.trim()
    if (!date) continue
    if (latest === '' || date.localeCompare(latest) > 0) latest = date
  }
  if (latest !== '') return latest
  return tour.originalLastDate ?? tour.originalFirstDate ?? ''
}

/**
 * Lists every mapped tour poster with its effective carousel Y percent so the
 * dev tuner can preview and persist focal points. Ordered by tour date
 * descending (newest first), then poster index.
 */
export const listDevCarouselPosters = (root = carouselPostersRepoRoot()): DevCarouselPosterRow[] => {
  const file = readTourPostersFile(root)
  const tours = parseTours(toursFile)
  const dates = performanceStartDates(root)
  const rows: DevCarouselPosterRow[] = []
  for (const [tourId, entry] of Object.entries(file.tours)) {
    const posters = postersForTourEntry(entry)
    const tour = tours.byId.get(tourId)
    const tourName = tour?.name ?? tourId
    const sortDate = tour ? newestTourSortDate(tour, dates) : ''
    for (const [posterIndex, poster] of posters.entries()) {
      rows.push({
        tourId,
        tourName,
        posterIndex,
        src: poster.src,
        originalSrc: poster.originalSrc,
        sourceLabel: poster.sourceLabel,
        carouselYPercent: carouselYPercentOf(poster),
        sortDate,
      })
    }
  }
  rows.sort(
    (left, right) =>
      (right.sortDate === '' ? 0 : 1) - (left.sortDate === '' ? 0 : 1) ||
      right.sortDate.localeCompare(left.sortDate) ||
      left.posterIndex - right.posterIndex ||
      left.tourId.localeCompare(right.tourId),
  )
  return rows
}

/**
 * Writes a clamped Y percent onto one poster in `data/tour-posters.json`.
 * Omits the field when the value equals the default top crop so the registry
 * stays sparse. Returns the effective percent that was stored/applied.
 */
export const patchDevCarouselPosterY = (
  tourId: string,
  posterIndex: number,
  carouselYPercent: number,
  root = carouselPostersRepoRoot(),
): { carouselYPercent: number } => {
  if (!Number.isFinite(carouselYPercent)) {
    throw createError({ statusCode: 400, statusMessage: 'carouselYPercent must be a finite number' })
  }
  const clamped = Math.min(100, Math.max(0, carouselYPercent))
  const filePath = tourPostersJsonPath(root)
  const file = readTourPostersFile(root)
  const entry = file.tours[tourId]
  if (entry == null) {
    throw createError({ statusCode: 404, statusMessage: `Unknown tour poster mapping: ${tourId}` })
  }

  const posters = postersForTourEntry(entry)
  if (posterIndex < 0 || posterIndex >= posters.length) {
    throw createError({
      statusCode: 404,
      statusMessage: `Poster index ${posterIndex} out of range for ${tourId}`,
    })
  }

  const nextPosters: HomepagePosterRecord[] = posters.map((poster, index) => {
    if (index !== posterIndex) return poster
    const { carouselYPercent: _drop, ...rest } = poster
    if (clamped === DEFAULT_CAROUSEL_Y_PERCENT) return rest
    return { ...rest, carouselYPercent: clamped }
  })

  file.tours[tourId] = { posters: nextPosters }
  writeFileSync(filePath, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
  return { carouselYPercent: clamped }
}
