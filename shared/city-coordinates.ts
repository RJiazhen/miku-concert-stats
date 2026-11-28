/**
 * City-level lat/lng for the concert map, matched from show-location aliases
 * to the GeoNames cities5000 gazetteer. Not venue-precise.
 */
import cityCoordinatesFile from '../data/city-coordinates.json'
import { cityKey } from './cities.ts'

/** One GeoNames-backed city coordinate row. */
export type CityCoordinate = {
  country: string
  matchedAlias: string
  geonameId: number
  geonameName: string
  lat: number
  lng: number
  sourceUrl: string
}

/** Shape of `data/city-coordinates.json`. */
export type CityCoordinatesFile = {
  version: number
  note: string
  source: {
    name: string
    dump: string
    dumpUrl: string
    license: string
    licenseUrl: string
    attribution: string
    accessedAt: string
  }
  cities: Record<string, CityCoordinate>
}

const file = cityCoordinatesFile as CityCoordinatesFile

/**
 * Index of coordinates keyed by `cityKey` so 东京都 / 东京 resolve the same
 * as the city ranking matcher.
 */
const buildIndex = (cities: Record<string, CityCoordinate>): Map<string, CityCoordinate> => {
  const index = new Map<string, CityCoordinate>()
  for (const [name, row] of Object.entries(cities)) {
    index.set(cityKey(name), row)
    index.set(name, row)
  }
  return index
}

const defaultIndex = buildIndex(file.cities)

/** Attribution string for the map footer. */
export const cityCoordinatesAttribution = (): string => file.source.attribution

/** Looks up a city-level coordinate by ranking city key or show-locations city name. */
export const coordinateForCity = (
  city: string,
  index: ReadonlyMap<string, CityCoordinate> = defaultIndex,
): CityCoordinate | null => index.get(cityKey(city)) ?? index.get(city) ?? null

/** Number of cities with a GeoNames match in the committed file. */
export const cityCoordinateCount = (
  cities: Record<string, CityCoordinate> = file.cities,
): number => Object.keys(cities).length
