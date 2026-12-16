/**
 * Skeleton slots for the poster wall.
 *
 * The wall needs a layout before the catalog has loaded, so its very first paint
 * can be a drifting skeleton instead of a loading sentence. Tour ids, series
 * ids, and poster sizes all live in committed build-time JSON, so this module
 * builds that layout from those files alone — no catalog, no network.
 *
 * The returned aspects are in registry order and come from the generated poster
 * index, so each skeleton box has exactly the shape its image will fill.
 */
import tourPostersFile from '../data/tour-posters.json'
import toursFile from '../data/tours.json'
import { postersForTourEntry, type TourPostersFile } from './homepage-carousel.ts'
import { artworkKeyOf, aspectOfPoster } from './poster-artworks.ts'
import { parseTours } from './tours.ts'

/** One skeleton slot: an aspect ratio plus a stable key for the renderer. */
export type PosterWallPlaceholder = {
  /** Tour id the slot belongs to. */
  id: string
  posterKey: string
  /** Width ÷ height the real poster will use. */
  aspect: number
}

/** Parsed once: the registry is static build-time data. */
const tourIndex = parseTours(toursFile)

/** Registry poster entries keyed by tour id. */
const posters = (tourPostersFile as TourPostersFile).tours

/**
 * Primary source for one tour, or `null` when the registry has none.
 * Reads the precomputed index, so no image has to load first.
 */
const primarySource = (tourId: string) => {
  const entry = posters[tourId]
  return entry === undefined ? null : postersForTourEntry(entry)[0]?.src ?? null
}

export const tourPosterAspect = (tourId: string): number | null => aspectOfPoster(primarySource(tourId))

/**
 * One placeholder per tour (optionally scoped to one series), in registry order.
 * Used while the catalog is still loading; the real cards replace them one for
 * one, at the same shapes.
 */
export const posterWallPlaceholders = (seriesId: number | null = null): PosterWallPlaceholder[] =>
  tourIndex.tours
    .filter((tour) => seriesId === null || tour.seriesId === seriesId)
    .flatMap(({ id }) => {
      const src = primarySource(id)
      return src === null ? [] : [{ id, posterKey: artworkKeyOf(src), aspect: aspectOfPoster(src) ?? 0 }]
    })
