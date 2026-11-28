import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { applyCatalogSql } from '../scripts/build-catalog.ts'
import { buildCityIndex } from '../shared/cities.ts'
import { cityCoordinateCount, coordinateForCity } from '../shared/city-coordinates.ts'
import {
  buildConcertMapMarkers,
  projectEquirectangular,
} from '../shared/concert-map.ts'
import { loadCatalog } from '../shared/catalog.ts'
import { parsePlaceNames } from '../shared/place-names.ts'
import type { Catalog, SqlRow } from '../shared/types.ts'

/** Opens the committed SQL catalog in memory for map marker checks. */
const loadCommittedCatalog = (): { catalog: Catalog; close: () => void } => {
  const db = new Database(':memory:')
  applyCatalogSql(db)
  return {
    catalog: loadCatalog({
      all: (sql: string) => db.prepare(sql).all() as SqlRow[],
    }),
    close: () => db.close(),
  }
}

/** Place index matching the cities ranking pages. */
const cityIndex = buildCityIndex(
  parsePlaceNames({
    zh: JSON.parse(readFileSync('data/place-names.zh-CN.json', 'utf8')) as Record<string, string>,
    'zh-Hant': JSON.parse(readFileSync('data/place-names.zh-Hant.json', 'utf8')) as Record<string, string>,
    en: JSON.parse(readFileSync('data/place-names.en.json', 'utf8')) as Record<string, string>,
  }),
)

describe('city coordinates gazetteer', () => {
  it('stores GeoNames city-level matches for most show-locations cities', () => {
    const file = JSON.parse(
      readFileSync(join(process.cwd(), 'data/city-coordinates.json'), 'utf8'),
    ) as { source: { name: string; dump: string }; cities: Record<string, unknown> }
    expect(file.source.name).toBe('GeoNames')
    expect(file.source.dump).toBe('cities5000')
    expect(cityCoordinateCount()).toBeGreaterThanOrEqual(60)
    expect(coordinateForCity('阿姆斯特丹')?.matchedAlias).toBe('Amsterdam')
    expect(coordinateForCity('阿姆斯特丹')?.lat).toBeCloseTo(52.37, 0)
  })
})

describe('buildConcertMapMarkers', () => {
  it('returns at least ten labeled city-level stops from the committed catalog', () => {
    const { catalog, close } = loadCommittedCatalog()
    try {
      const markers = buildConcertMapMarkers(catalog, cityIndex)
      expect(markers.length).toBeGreaterThanOrEqual(10)
      for (const marker of markers) {
        expect(marker.lat).toBeTypeOf('number')
        expect(marker.lng).toBeTypeOf('number')
        expect(marker.city.length).toBeGreaterThan(0)
        expect(marker.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(marker.href).toBe(`/shows/${marker.id}`)
      }
      expect(markers[0]!.startDate >= markers[markers.length - 1]!.startDate).toBe(true)
    } finally {
      close()
    }
  })
})

describe('projectEquirectangular', () => {
  it('maps the equator and prime meridian to the viewBox center axes', () => {
    expect(projectEquirectangular(0, 0, 360, 180)).toEqual({ x: 180, y: 90 })
    expect(projectEquirectangular(90, -180, 360, 180)).toEqual({ x: 0, y: 0 })
  })
})
