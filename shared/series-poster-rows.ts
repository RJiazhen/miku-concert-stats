/**
 * Tour rows and poster cards for the `/series` pages and the immersive
 * `/series/wall` poster wall.
 *
 * The builders are pure: callers pass the catalog, the tour registry, and
 * localized label callbacks, so the same row feeds the list mode, the wall,
 * and the full-window overlay.
 */
import { posterForTour } from './homepage-carousel.ts'
import { buildTourOverview, type ShowCounts } from './overview.ts'
import { performanceStatusOf } from './performance-date-label.ts'
import { artworkKeyOf, aspectOfPoster } from './poster-artworks.ts'
import { tourPath, type Tour, type TourAdjacentScope } from './tours.ts'
import type { PerformanceRow, PerformanceStatusRow, PerformanceStatusValue } from './types.ts'

/** One tour with the facts the series pages print. */
export type SeriesPosterRow = {
  id: string
  label: string
  seriesId: number
  seriesLabel: string
  /** Calendar range, original planned span, or a status/blank marker when undated. */
  dates: string
  year: number | null
  /** Catalog venues of stops; used for `?place=` matching. */
  venues: readonly (string | null)[]
  /** Localized city list joined for compact cells. */
  locations: string
  /** City labels for the overlay / expanded list. */
  locationList: readonly string[]
  shows: number
  hasSetlist: boolean
  /** True when every stop is a sourced cancellation. */
  cancelled: boolean
  /** Catalog stop ids in chronological order. */
  performanceIds: readonly number[]
}

/** Callbacks the caller localizes before building rows. */
export type SeriesPosterRowLabels = {
  /** Localized series name for a series id. */
  seriesLabel: (seriesId: number) => string
  /** Localized city (or fallback) for one catalog 演出. */
  cityLabel: (performance: PerformanceRow) => string
  /** Text used when a tour has no dated stop (cancelled / postponed / undated). */
  dateLabel: (status: PerformanceStatusValue | null) => string
  /**
   * Localized tour name. Omit to keep the registry name; the caller passes a
   * translator that already knows the series name for the tour’s series id.
   */
  tourLabel?: (name: string, seriesId: number) => string
}

/** Inputs for `buildSeriesPosterRows`. */
export type BuildSeriesPosterRowsOptions = SeriesPosterRowLabels & {
  /** Tour registry entries to consider. */
  tours: readonly Tour[]
  /** Catalog 演出 rows (only ids present in the catalog become stops). */
  performances: readonly PerformanceRow[]
  /** 场次 per 演出 id, including day/night halves. */
  showCounts?: ShowCounts
  /** 演出 ids with a setlist (VocaDB or derived). */
  setlistIds?: ReadonlySet<number>
  /** Hand-checked outcome rows for cancelled / postponed stops. */
  statuses?: readonly PerformanceStatusRow[]
  /** Only tours of this series when set. */
  seriesId?: number | null
}

/**
 * Ordered unique city labels for a tour’s stops (first occurrence wins so a
 * return visit does not repeat the same city).
 */
const locationLabelsOf = (
  performanceIds: readonly number[],
  byId: ReadonlyMap<number, PerformanceRow>,
  cityLabel: (performance: PerformanceRow) => string,
): string[] => {
  const labels: string[] = []
  const seen = new Set<string>()
  for (const id of performanceIds) {
    const performance = byId.get(id)
    if (performance === undefined) continue
    const label = cityLabel(performance)
    if (seen.has(label)) continue
    seen.add(label)
    labels.push(label)
  }
  return labels
}

/** True when every listed stop has a hand-checked cancelled status. */
const isCancelledTour = (
  performanceIds: readonly number[],
  statuses: readonly PerformanceStatusRow[],
): boolean => {
  if (performanceIds.length === 0) return false
  return performanceIds.every((id) => performanceStatusOf(statuses, id) === 'cancelled')
}

/**
 * Builds one row per tour, newest-first, optionally scoped to one series.
 * Stops missing from the catalog are skipped; undated tours fall back to the
 * caller’s status label.
 */
export const buildSeriesPosterRows = (options: BuildSeriesPosterRowsOptions): SeriesPosterRow[] => {
  const scoped =
    options.seriesId == null
      ? options.tours
      : options.tours.filter((tour) => tour.seriesId === options.seriesId)
  const overview = buildTourOverview(
    scoped,
    options.performances,
    options.showCounts,
    options.setlistIds,
  )
  const byId = new Map<number, PerformanceRow>()
  for (const row of options.performances) byId.set(row.id, row)
  const statuses = options.statuses ?? []

  return overview.map((row) => {
    const firstId = row.performanceIds[0]
    const dates =
      row.dates ??
      options.dateLabel(
        firstId === undefined ? null : performanceStatusOf(statuses, firstId),
      )
    const locationList = locationLabelsOf(row.performanceIds, byId, options.cityLabel)
    return {
      id: row.id,
      label: options.tourLabel?.(row.name, row.seriesId) ?? row.name,
      seriesId: row.seriesId,
      seriesLabel: options.seriesLabel(row.seriesId),
      dates,
      year: row.year,
      venues: row.venues,
      locations: locationList.join(' / ') || '—',
      locationList,
      shows: row.shows,
      hasSetlist: row.hasSetlist,
      // Badge when dates already print the planned span; undated cancelled keep the date-cell label.
      cancelled: isCancelledTour(row.performanceIds, statuses) && row.dates !== null,
      performanceIds: row.performanceIds,
    }
  })
}

/** Keep the first tour in overview order, even when its poster is missing. */
export const latestSeriesPosters = (rows: readonly SeriesPosterRow[]): Map<number, string | null> => {
  const posters = new Map<number, string | null>()
  for (const row of rows) {
    if (posters.has(row.seriesId)) continue
    posters.set(row.seriesId, posterForTour(row.id)?.src ?? null)
  }
  return posters
}

/** Card used by the wall, list, and overlay; adds poster art and the detail href. */
export type SeriesPosterCard = SeriesPosterRow & {
  posterSrc: string | null
  posterOriginalSrc: string | null
  posterAlt: string
  /**
   * Artwork identity shared by every tour that shows the same image, even when
   * the packaged files have different paths. The wall keeps equal keys apart.
   */
  posterKey: string
  /**
   * Width ÷ height of the packaged poster, read from the generated index so the
   * wall can size (and skeleton) the slot before the image downloads.
   */
  posterAspect: number | null
  /** Detail href (`/tours/{id}`, with `?nav=series` only for series-scoped cards). */
  href: string
}

/** Options for `seriesPosterCards`. */
export type SeriesPosterCardsOptions = {
  /**
   * Prev/next pool walked on the tour detail page: `series` (default) keeps
   * same-series neighbors for a series page, while `all` follows every tour in
   * the `/series` list order for the unfiltered `/series` tours list.
   */
  adjacentScope?: TourAdjacentScope
}

/** Attaches the primary poster (if any) and the detail href to each row. */
export const seriesPosterCards = (
  rows: readonly SeriesPosterRow[],
  options?: SeriesPosterCardsOptions,
): SeriesPosterCard[] =>
  rows.map((row) => {
    const poster = posterForTour(row.id)
    const nav = options?.adjacentScope === 'all' ? undefined : { nav: 'series' as const }
    return {
      ...row,
      posterSrc: poster?.src ?? null,
      posterOriginalSrc: poster?.originalSrc ?? null,
      posterAlt: poster?.sourceLabel || row.label,
      posterKey: artworkKeyOf(poster?.src ?? null),
      posterAspect: aspectOfPoster(poster?.src ?? null),
      href: tourPath(row.id, nav),
    }
  })
