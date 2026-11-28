/**
 * Concert map markers: dated 演出 with a resolvable city and GeoNames
 * city-level coordinates. Pins are not venue-precise. There is no difficulty
 * field in the catalog; this module does not invent one.
 */
import { matchCity, type CityIndex } from './cities.ts'
import { coordinateForCity, type CityCoordinate } from './city-coordinates.ts'
import { showPath } from './homepage.ts'
import { isBroadcastAppearance } from './stats.ts'
import type { Catalog, PerformanceRow } from './types.ts'

/** Default how many dated stops the map/timeline lists. */
export const CONCERT_MAP_MARKER_LIMIT = 24

/** One labeled map marker + timeline row. */
export type ConcertMapMarker = {
  id: number
  href: string
  name: string
  startDate: string
  endDate: string | null
  venue: string | null
  city: string
  countryCode: string
  lat: number
  lng: number
  geonameId: number
  coordinateSourceUrl: string
}

/** Options for selecting which performances become map markers. */
export type ConcertMapOptions = {
  limit?: number
  /** Override coordinate lookup (tests). */
  coordinateOf?: (city: string) => CityCoordinate | null
}

/**
 * Builds chronological map markers from catalog performances that have a
 * city match and a GeoNames city coordinate. Newest start_date first; skips
 * broadcast / online rows and undated or cancelled-unusable rows without a date.
 */
export const buildConcertMapMarkers = (
  catalog: Catalog,
  cityIndex: CityIndex,
  options: ConcertMapOptions = {},
): ConcertMapMarker[] => {
  const limit = options.limit ?? CONCERT_MAP_MARKER_LIMIT
  const coordinateOf = options.coordinateOf ?? coordinateForCity
  const statusById = new Map(catalog.performanceStatus.map((row) => [row.performance_id, row.status]))
  const candidates: ConcertMapMarker[] = []

  for (const performance of catalog.performances) {
    const marker = markerFromPerformance(performance, cityIndex, statusById, coordinateOf)
    if (marker !== null) candidates.push(marker)
  }

  candidates.sort((left, right) => {
    if (left.startDate !== right.startDate) return right.startDate.localeCompare(left.startDate)
    return right.id - left.id
  })

  return candidates.slice(0, limit)
}

/**
 * Turns one performance into a map marker when it has a date, a city match,
 * and a city-level coordinate. Returns null when any of those are missing.
 */
const markerFromPerformance = (
  performance: PerformanceRow,
  cityIndex: CityIndex,
  statusById: ReadonlyMap<number, string>,
  coordinateOf: (city: string) => CityCoordinate | null,
): ConcertMapMarker | null => {
  if (isBroadcastAppearance(performance)) return null
  if (performance.country_code === 'ONLINE') return null
  const status = statusById.get(performance.id)
  if (status === 'cancelled' || status === 'postponed') return null
  const startDate = performance.start_date?.trim() ?? ''
  if (startDate === '') return null
  const cityMatch = matchCity(performance, cityIndex)
  if (cityMatch === null) return null
  const coordinate = coordinateOf(cityMatch.city)
  if (coordinate === null) return null
  return {
    id: performance.id,
    href: showPath(performance.id),
    name: performance.name,
    startDate,
    endDate: performance.end_date,
    venue: performance.venue_name,
    city: cityMatch.city,
    countryCode: coordinate.country,
    lat: coordinate.lat,
    lng: coordinate.lng,
    geonameId: coordinate.geonameId,
    coordinateSourceUrl: coordinate.sourceUrl,
  }
}

/**
 * Equirectangular projection of WGS84 lat/lng into an SVG viewBox of the
 * given width and height. City-level only — not a surveying transform.
 */
export const projectEquirectangular = (
  lat: number,
  lng: number,
  width: number,
  height: number,
): { x: number; y: number } => ({
  x: ((lng + 180) / 360) * width,
  y: ((90 - lat) / 180) * height,
})
