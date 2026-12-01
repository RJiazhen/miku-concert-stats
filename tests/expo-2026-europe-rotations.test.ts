import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { applyCatalogSql } from '../scripts/build-catalog.ts'
import { loadCatalog } from '../shared/catalog.ts'
import type { Catalog, SqlRow } from '../shared/types.ts'

/// Loads the catalog built from the committed SQL increments.
const loadBuiltCatalog = (): { catalog: Catalog; close: () => void } => {
  const db = new Database(':memory:')
  applyCatalogSql(db)
  const catalog = loadCatalog({
    all: (sql: string) => db.prepare(sql).all() as SqlRow[],
  })
  return { catalog, close: () => db.close() }
}

/// Ordered song ids of one derived 场次.
const songsOfShow = (catalog: Catalog, showKey: string): number[] => {
  return catalog.performanceShowSetlistItems
    .filter((row) => row.show_key === showKey)
    .sort((left, right) => left.position - right.position)
    .map((row) => row.song_id)
    .filter((id): id is number => id !== null)
}

/** 初音ミク Wiki 71517: A日程 and B日程 cities, with Madrid split over its two days. */
const A_SHOWS = [
  '12222:2026-11-12',
  '12224:2026-11-15',
  '12226:2026-11-20',
  '12228:2026-11-24',
  '12449:2026-11-27',
]
const B_SHOWS = [
  '12223:2026-11-14',
  '12225:2026-11-17',
  '12227:2026-11-22',
  '12228:2026-11-25',
]

describe('HATSUNE MIKU EXPO 2026 EUROPE A/B rotations', () => {
  it('gives every A日程 city the same 26-song programme and every B日程 city the B programme', () => {
    const { catalog, close } = loadBuiltCatalog()
    try {
      const aProgramme = songsOfShow(catalog, A_SHOWS[0] as string)
      const bProgramme = songsOfShow(catalog, B_SHOWS[0] as string)
      expect(aProgramme).toHaveLength(26)
      expect(bProgramme).toHaveLength(26)

      for (const show of A_SHOWS) expect(songsOfShow(catalog, show)).toEqual(aProgramme)
      for (const show of B_SHOWS) expect(songsOfShow(catalog, show)).toEqual(bProgramme)
    } finally {
      close()
    }
  })

  it('swaps exactly the four 回替わり slots between the two programmes', () => {
    const { catalog, close } = loadBuiltCatalog()
    try {
      const aProgramme = songsOfShow(catalog, A_SHOWS[0] as string)
      const bProgramme = songsOfShow(catalog, B_SHOWS[0] as string)
      const differing = aProgramme
        .map((songId, position) => (songId === bProgramme[position] ? null : position))
        .filter((position): position is number => position !== null)
      expect(differing).toHaveLength(4)
    } finally {
      close()
    }
  })

  it('keeps both Madrid days as separate 场次 with their own programme', () => {
    const { catalog, close } = loadBuiltCatalog()
    try {
      const madrid = catalog.performanceShowSetlists
        .filter((row) => row.performance_id === 12228)
        .map((row) => row.show_key)
        .sort()
      expect(madrid).toEqual(['12228:2026-11-24', '12228:2026-11-25'])
    } finally {
      close()
    }
  })
})
