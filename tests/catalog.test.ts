import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { albumSongListId } from '../shared/album-setlists.ts'
import { loadCatalog } from '../shared/catalog.ts'
import { producerCredit } from '../shared/credit.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '../shared/performance-setlists.ts'
import { producerNamesFor } from '../shared/producer-options.ts'
import { LOCAL_PERFORMANCE_ID_BASE } from '../shared/repertoire.ts'
import { reviewRotations } from '../shared/rotation.ts'
import type { SqlRow } from '../shared/types.ts'
import { applyCatalogSql } from '../scripts/build-catalog.ts'

describe('committed catalog', () => {
  it('keeps show-specific singers and instrumental renditions separate from song credits', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      const items = catalog.performanceShowSetlistItems
      const symphony = items.filter((item) => [2957, 2958, 2959, 2504, 2960].includes(item.performance_id))
      expect(symphony).toHaveLength(137)
      expect(symphony.every((item) => item.liveVocals !== undefined)).toBe(true)
      expect(symphony.find((item) => item.performance_id === 2957 && item.position === 5)?.liveVocals).toEqual([])
      expect(symphony.find((item) => item.performance_id === 2958 && item.position === 6)?.liveVocals).toEqual(['鏡音リン'])
      expect(items.filter((item) => item.song_id === 399060)).toHaveLength(0)
      expect(catalog.performances.find((row) => row.id === 2504)).toMatchObject({
        name: '初音ミクシンフォニー 2018-2019 横浜市', showtime_local: '18:00',
      })
    } finally {
      db.close()
    }
  })

  it('registers the non-VOCALOID repertoire so a 場次 shows its full programme', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const outside = catalog.songs.filter((song) => song.category !== 'vocaloid')
      expect(outside.length).toBeGreaterThan(0)
      // A classical piece: no vocalist, no producer credit, and the wiki is the source.
      const ninth = catalog.songs.find((song) => song.name === '交響曲第9番')
      expect(ninth?.category).toBe('classical')
      expect(ninth?.artist_string).toBe('ベートーヴェン')
      expect(ninth?.vocalists).toEqual([])
      expect(ninth?.source_url.startsWith('https://w.atwiki.jp/hmiku/')).toBe(true)
      // The Kodo 2023 programme keeps its instrumental and folk pieces per 場次.
      const kodo = catalog.performanceShowSetlistItems.filter((row) => row.performance_id === 5910)
      const kodoSongIds = new Set(kodo.map((row) => row.song_id))
      const kodoOutside = outside.filter((song) => kodoSongIds.has(song.id))
      expect(kodoOutside.length).toBeGreaterThan(0)
      expect(kodoOutside.every((song) => song.category === 'instrumental')).toBe(true)
      const firstShow = kodo.filter((row) => row.show_key === '5910:2023-06-03:day')
      expect(firstShow.length).toBeGreaterThan(19)
      // A VOCALOID song VocaDB only lists as covers is registered too, still marked `vocaloid`.
      const fukkireta = catalog.songs.find((song) => song.name === 'おちゃめ機能')
      expect(fukkireta?.category).toBe('vocaloid')
      expect(fukkireta?.id).toBeGreaterThan(1_000_000_000)
      expect(fukkireta?.vocalists).toEqual([])
    } finally {
      db.close()
    }
  })

  it('records the 2014 Magical Mirai premiere as Osaka and stores no guessed playback', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const premiere = catalog.premieres.find((row) => row.series_id === 81 && row.series_number === 2014)
      expect(premiere?.premiere_date).toBe('2014-08-30')
      const performance = catalog.performances.find((row) => row.id === premiere?.premiere_performance_id)
      expect(performance?.name).toContain('OSAKA')
      expect(performance?.start_date).toBe('2014-08-30')
      const tokyo = catalog.performances.find((row) => row.id === 2518)
      expect(tokyo?.start_date).toBe('2014-09-20')
      expect(tokyo?.id).not.toBe(premiere?.premiere_performance_id)
      expect(catalog.sources[0]?.url).toBe('https://vocadb.net/')
      expect(catalog.songLists.every((list) => list.announced_at === null)).toBe(true)
      const rotation = catalog.setlistItems.find((row) => row.song_list_id === 17933 && row.listed_song_id === 42733)
      const saihate = catalog.setlistItems.find((row) => row.song_list_id === 17933 && row.listed_song_id === 459)
      expect(rotation?.notes).toBe('Fukuoka Day 1 / Tokyo Day 1 / Tokyo Day 3 / Osaka Day 2')
      expect(saihate?.notes).toBe('Osaka')
    } finally {
      db.close()
    }
  })

  it('loads the structured producers of a known song and defaults to an empty list', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const handInHand = catalog.songs.find((song) => song.id === 680530)
      expect(handInHand?.producers).toContainEqual({ artistId: 89, name: 'kz', roles: 'producer, composer' })
      expect(catalog.songs.every((song) => Array.isArray(song.producers))).toBe(true)
      expect(catalog.songs.some((song) => song.producers?.length === 0)).toBe(true)
    } finally {
      db.close()
    }
  })

  it('shows structured producers first and keeps the free-text fallback for uncovered songs', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const tellYourWorld = catalog.songs.find((song) => song.id === 399060)
      if (!tellYourWorld) throw new Error('Missing song 399060')
      // The free text credits `Google`, which VocaDB marks as Publisher, so it must not be shown.
      expect(producerCredit(tellYourWorld.artist_string)).toBe('kz, Google')
      expect(producerNamesFor(tellYourWorld)).toEqual(['kz'])

      const anamanaguchi = catalog.songs.find((song) => song.id === 115016)
      if (!anamanaguchi) throw new Error('Missing song 115016')
      expect(anamanaguchi.producers).toEqual([])
      expect(producerNamesFor(anamanaguchi)).toEqual(['Anamanaguchi'])
    } finally {
      db.close()
    }
  })

  it('fills the symphony performances from album tracklists and marks the source', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const albumList = catalog.songLists.find((row) => row.album_id === 30961)
      expect(albumList?.source).toBe('album')
      expect(albumList?.medium).toBe('bluray')
      expect(albumList?.source_url).toBe('https://vocadb.net/Al/30961')
      const tokyo2017 = catalog.performances.find((row) => row.id === 2959)
      expect(tokyo2017?.song_list_id).toBe(albumSongListId(30961))
      expect(catalog.setlistItems.filter((row) => row.song_list_id === albumSongListId(30961))).toHaveLength(15)
      expect(catalog.songLists.every((row) => row.source !== 'album' || row.album_id !== null)).toBe(true)
      // 2026 and 2027 have no released album, so those six performances stay without a setlist.
      const missing = catalog.performances.filter((row) => row.series_id === 256 && row.song_list_id === null)
      expect(missing.map((row) => row.id).sort((left, right) => left - right)).toEqual([12713, 12714, 12739, 12740, 13209, 13210])
    } finally {
      db.close()
    }
  })

  it('derives one setlist per 場次 instead of storing the whole shared list', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      // Every performance with a source list gained a derived 演出 row, plus curated external
      // programmes (wiki tables or independently sourced setlists) that have no VocaDB list.
      const withList = catalog.performances.filter((row) => row.song_list_id !== null)
      const wikiOnly = catalog.performanceSetlists.filter((row) => row.source_list_id === null)
      expect(catalog.performanceSetlists).toHaveLength(withList.length + wikiOnly.length)
      expect(wikiOnly.map((row) => row.performance_id)).toEqual([
        7704,
        9123,
        9317,
        12222,
        12223,
        12224,
        12225,
        12226,
        12227,
        12228,
        12449,
        12713,
        12714,
        12715,
        12739,
        12940,
        3000000001,
        3000000002,
        3000000003,
        3000000004,
        3000000005,
        3000000006,
        3000000007,
        3000000008,
        3000000009,
        3000000010,
        3000000011,
        3000000012,
        3000000013,
        3000000014,
      ])
      expect(wikiOnly.every((row) => row.source_kind === 'wiki')).toBe(true)
      // 夏祭初音鑑 ran twice: 5 days in Osaka (27 shows) and 9 days in Tokyo (38 shows).
      const mikuganOsaka = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000005)
      const mikuganTokyo = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000010)
      expect(mikuganOsaka).toHaveLength(10)
      expect(mikuganOsaka.every((row) => row.item_count === 11)).toBe(true)
      expect(mikuganTokyo).toHaveLength(18)
      expect(mikuganTokyo.every((row) => row.item_count === 20)).toBe(true)
      // The standalone lives added from atwiki / official reports keep their per-show split.
      const pokemiku = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000009)
      expect(pokemiku).toHaveLength(6)
      expect(pokemiku.every((row) => row.item_count === 27)).toBe(true)
      const lawson = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000008)
      expect(lawson).toHaveLength(3)
      expect(lawson.every((row) => row.item_count === 24)).toBe(true)
      const mikufes2009 = catalog.performanceShowSetlists.find((row) => row.performance_id === 3000000002)
      expect(mikufes2009?.item_count).toBe(28)
      const loop = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000014)
      expect(loop.map((row) => [row.date, row.item_count])).toEqual([['2026-09-21', 1]])
      const yozora = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000013)
      expect(yozora).toHaveLength(9)
      expect(yozora.every((row) => row.item_count === 4)).toBe(true)
      for (const date of ['2026-12-05', '2026-12-12', '2026-12-19']) {
        expect(yozora.filter((row) => row.date === date).map((row) => row.half).sort()).toEqual(['day', 'morning', 'night'])
      }
      const wowow2014 = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3000000012)
      expect(wowow2014).toHaveLength(1)
      expect(wowow2014[0]?.item_count).toBe(8)
      // 鼓童×初音ミク 響演 2026: 11/20 night + 11/21 day, one shared 24-row table
      // (17 Vocaloid rows + 7 Kodo instrumentals completed from an attendee summary).
      const kodo2026 = catalog.performanceShowSetlists.filter((row) => row.performance_id === 12940)
      expect(kodo2026.map((row) => row.show_key)).toEqual([
        '12940:2026-11-20:night',
        '12940:2026-11-21:day',
      ])
      expect(kodo2026.every((row) => row.item_count === 24)).toBe(true)
      // EXPO 2026 Europe: 8 cities / 9 shows (Madrid two nights), same 26-song table for every stop.
      const expo2026Eu = catalog.performanceShowSetlists.filter((row) =>
        [12222, 12223, 12224, 12225, 12226, 12227, 12228, 12449].includes(row.performance_id),
      )
      expect(expo2026Eu).toHaveLength(9)
      expect(expo2026Eu.every((row) => row.item_count === 26)).toBe(true)
      // 2023 Osaka carried 39 source rows, but no single show played more than 24.
      const osaka = catalog.performanceShowSetlists.filter((row) => row.performance_id === 6045)
      expect(osaka).toHaveLength(6)
      expect(osaka.every((row) => row.item_count === 24)).toBe(true)
      // The 2019 Shanghai stop is 25 songs per show; city replacements live on the tour
      // programme (omitted_count 0 after overlay), and the schedule splits each day into day/night.
      const shanghai = catalog.performanceShowSetlists.filter((row) => row.performance_id === 3752)
      expect(shanghai).toHaveLength(4)
      expect(shanghai.every((row) => row.item_count === 25 && row.omitted_count === 0)).toBe(true)
      const shanghaiSongs = catalog.performanceShowSetlistItems
        .filter((row) => row.show_key === '3752:2019-11-02:day')
        .map((row) => row.song_id)
      expect(shanghaiSongs).toContain(1501)
      expect(shanghaiSongs).not.toContain(1500)
      const chengduSongs = catalog.performanceShowSetlistItems
        .filter((row) => row.show_key === '3753:2019-11-09')
        .map((row) => row.song_id)
      expect(chengduSongs).toContain(1500)
      expect(chengduSongs).not.toContain(164107)
      // 2019 Osaka had an exhibition-only day; the curated schedule must drop it.
      const osaka2019 = catalog.performanceShowSetlists.filter((row) => row.performance_id === 2515)
      expect(osaka2019).toHaveLength(4)
      expect(osaka2019.some((row) => row.show_key.includes('2019-08-09'))).toBe(false)
      // A shared list with no notes of its own is replaced by the wiki's per-city table.
      const seattle = catalog.performanceSetlists.find((row) => row.performance_id === 1859)
      expect(seattle?.status).toBe('complete')
      expect(seattle?.source_list_id).toBe(6571)
      const seattleItems = catalog.performanceShowSetlistItems.filter((row) => row.performance_id === 1859)
      expect(seattleItems.every((row) => row.evidence === 'wiki')).toBe(true)
      // Seattle is the one stop that skipped Miku (Anamanaguchi), so its list is shorter.
      const houston = catalog.performanceShowSetlistItems.filter((row) => row.performance_id === 1933)
      expect(houston.length).toBe(seattleItems.length + 1)
      // A wiki table that splits a day into day and night keeps them apart.
      const taipeiDay = catalog.performanceShowSetlistItems
        .filter((row) => row.show_key === '1941:2016-06-26:day')
        .map((row) => row.song_id)
      const taipeiNight = catalog.performanceShowSetlistItems
        .filter((row) => row.show_key === '1941:2016-06-26:night')
        .map((row) => row.song_id)
      expect(taipeiDay).not.toEqual(taipeiNight)
      // The Singapore 2011 wiki table only writes `Fire◎Flower`, but its VocaDB list records the
      // 2011 remaster (3383). The override stays scoped: Tokyo keeps the 2008 original (6387).
      const singapore2011 = catalog.performanceShowSetlistItems
        .filter((row) => row.performance_id === 2527)
        .map((row) => row.song_id)
      expect(singapore2011).toContain(3383)
      expect(singapore2011).not.toContain(6387)
      const tokyo2011 = catalog.performanceShowSetlistItems
        .filter((row) => row.performance_id === 2523)
        .map((row) => row.song_id)
      expect(tokyo2011).toContain(6387)
      expect(tokyo2011).not.toContain(3383)
      // Album fallbacks are gone: every symphony stop now has a per-city wiki list.
      const symphony = catalog.performanceSetlists.find((row) => row.performance_id === 2959)
      expect(symphony?.source_kind).toBe('wiki')
      expect(symphony?.pending_review).toBe(0)
      expect(catalog.performanceSetlistSources.length).toBeGreaterThan(0)
      // Every cited source records the day it was read and a confidence level.
      expect(
        catalog.performanceSetlistSources.every(
          (row) => /^https?:\/\//.test(row.url) && /^\d{4}-\d{2}-\d{2}$/.test(row.accessed_at),
        ),
      ).toBe(true)
      const parts = catalog.performanceShowSetlistItems.filter((row) => row.medleyPart)
      expect(catalog.medleys).toHaveLength(28)
      expect(catalog.medleySongs).toHaveLength(86)
      expect(parts).toHaveLength(86)
      for (const group of catalog.medleys) {
        const rows = parts.filter((row) => row.medleyPart?.id === group.id)
        expect(rows.length).toBeGreaterThan(1)
        expect(new Set(rows.map((row) => row.show_key)).size).toBe(1)
        expect(catalog.medleySongs.filter((row) => row.medley_id === group.id)).toEqual(
          rows.map((row, i) => ({ medley_id: group.id, position: i + 1, song_id: row.song_id })),
        )
        expect(rows.map((row) => row.medleyPart?.position)).toEqual(rows.map((_, i) => i + 1))
      }
      for (const id of [2958, 2959]) {
        const numbers = parts.filter((row) => row.performance_id === id).map((row) => row.medleyPart?.number)
        expect(numbers.filter((number) => number === '10')).toHaveLength(id === 2958 ? 3 : 4)
        expect(numbers.slice(-3)).toEqual(['E1', 'E1', 'E1'])
      }
    } finally {
      db.close()
    }
  })

  it('keeps a 演出 VocaDB does not list as a local id with no VocaDB page', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const chengdu = catalog.performances.find((row) => row.id === 3_000_000_001)
      expect(chengdu?.series_id).toBe(173)
      expect(chengdu?.series_number).toBe(2026)
      expect(chengdu?.start_date).toBe('2026-12-26')
      expect(chengdu?.end_date).toBeNull()
      expect(chengdu?.showtime_local).toBe('19:00')
      // A manual row never claims a VocaDB event or song list.
      expect(chengdu?.song_list_id).toBeNull()
      expect(chengdu?.vocadb_status).toBeNull()
      expect((chengdu?.id ?? 0) >= LOCAL_PERFORMANCE_ID_BASE).toBe(true)
      expect(chengdu?.source_url.startsWith('https://vocadb.net/')).toBe(false)
      expect(catalog.performanceStatus.some((row) => row.performance_id === chengdu?.id)).toBe(false)
      const items = catalog.performanceShowSetlistItems
      const songs = items.filter((row) => row.performance_id === chengdu?.id)
      expect(songs).toHaveLength(24)
      expect(songs.map((row) => row.song_id)).toEqual(
        items.filter((row) => row.show_key === '13120:2026-10-31:day').map((row) => row.song_id),
      )
    } finally {
      db.close()
    }
  })

  it('counts 场次 from the derived layer and knows which 演出 have a wiki setlist', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      // The indexes must print the same 4 shows `/shows/13120` lists, even though VocaDB has no
      // song list for it: the day/night split lives only in the derived layer.
      const counts = showCountsByPerformance(catalog, reviewRotations(catalog))
      expect(counts.get(13120)).toBe(4)
      // A 演出 that has no derived rows falls back to its date range.
      expect(counts.get(12740)).toBe(1)
      // A cancelled 演出 has no date at all, so it contributes no 场次.
      expect(counts.get(2886)).toBe(0)
      const withSetlist = setlistPerformanceIds(catalog)
      expect(withSetlist.has(13120)).toBe(true)
      expect(withSetlist.has(12740)).toBe(false)
      // Every 演出 with derived rows is in the set, whatever its VocaDB column says.
      for (const row of catalog.performanceSetlists) expect(withSetlist.has(row.performance_id)).toBe(true)
    } finally {
      db.close()
    }
  })

  it('names the two 2026 MIKU WITH YOU stops after their cities', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      // VocaDB has no city in the Shanghai name, so 0012 adds it; without it the two stops read
      // as `MIKU WITH YOU 2026` and `MIKU WITH YOU 2026 in Chengdu`.
      const shanghai = catalog.performances.find((row) => row.id === 13120)
      expect(shanghai?.name).toBe('MIKU WITH YOU 2026 in Shanghai')
      expect(shanghai?.series_suffix).toBe('in Shanghai')
      expect(shanghai?.name_ja).toContain('上海站')
      const chengdu = catalog.performances.find((row) => row.id === 3_000_000_001)
      expect(chengdu?.name).toBe('MIKU WITH YOU 2026 in Chengdu')
      expect(chengdu?.series_suffix).toBe('in Chengdu')
    } finally {
      db.close()
    }
  })
})
