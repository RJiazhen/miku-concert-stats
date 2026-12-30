import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { albumSongListId } from '../shared/album-setlists.ts'
import { buildTourSetlistTabs, reviewedProgrammeRows } from '../shared/tour-setlists.ts'
import { loadCatalog } from '../shared/catalog.ts'
import { producerCredit } from '../shared/credit.ts'
import { describeSetlistProgrammes, groupSlotCredits, setlistPerformanceIds, showCountsByPerformance } from '../shared/performance-setlists.ts'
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
      for (const id of [4322, 12709, 8037]) {
        const shows = catalog.performanceShowSetlists.filter((show) => show.performance_id === id)
        expect(shows.map((show) => show.showtime_local)).toEqual(['14:00', '18:30'])
      }
      for (const id of [9267, 9276]) {
        const finale = items.filter((item) => item.performance_id === id)
        expect(finale).toHaveLength(31)
        expect(finale[28]?.song_id).toBe(finale[15]?.song_id)
        expect(finale[28]?.performed_title).toBe('ぽっぴっぽー（Grand Finale）')
        expect(finale[28]?.liveVocals).toEqual([])
      }
      for (const [id, positions] of [
        [2871, [1, 5, 24, 26, 27, 28]],
        [8035, [1, 4, 6, 18, 19, 20, 22]],
        [9276, [1, 7, 12, 13, 30]],
      ] as const) {
        const choir = items.filter((item) => item.performance_id === id && item.notes?.includes('コーラス'))
        expect(choir.map((item) => item.position)).toEqual(positions)
      }
      for (const [yokohama, kobe, positions] of [
        [8033, 8035, [5, 8, 13]],
        [9267, 9276, [2, 3, 4, 6, 8, 9, 10, 11]],
      ] as const) {
        for (const position of positions) {
          const track = (id: number) => items.find((item) => item.performance_id === id && item.position === position)
          const reference = track(yokohama)
          expect(reference?.liveVocals?.length).toBeGreaterThan(0)
          expect(track(kobe)).toMatchObject({ song_id: reference?.song_id, liveVocals: reference?.liveVocals })
        }
      }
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

  it('keeps the 2019 and 2020 Symphony dates, programmes and vocals specific to each show', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      const stops2023 = catalog.performanceShowSetlists.filter((show) => [4878, 4879].includes(show.performance_id))
      const city = (show: typeof stops2023[number]) => show.performance_id === 4879 ? '神户' : '横滨'
      const programme = reviewedProgrammeRows(catalog, stops2023, city, (played) => '仅' + played.map(city).join(' / ') + '场')
      expect(programme[25]?.items[0]).toMatchObject({
        whenDisplay: '仅神户场', item: { song_id: 3312, notes: null, encore: 2 },
      })
      expect(programme.slice(0, 25).flatMap((row) => row.items).some((entry) => entry.whenDisplay?.startsWith('仅'))).toBe(false)
      const ids = [2870, 2871, 2954, 2955, 2956]
      const rows = catalog.performanceShowSetlists.filter((row) => ids.includes(row.performance_id))
      expect(rows.map((row) => [
        row.show_key, row.item_count,
        row.showtime_local ?? catalog.performances.find((p) => p.id === row.performance_id)?.showtime_local,
      ])).toEqual([
        ['2870:2019-10-14', 28, '18:00'], ['2871:2019-12-23', 28, '19:00'],
        ['2954:2020-09-21:day', 18, '13:30'], ['2954:2020-09-21:night', 20, '18:00'],
        ['2955:2020-10-17:day', 18, '14:00'], ['2955:2020-10-17:night', 18, '18:00'],
        ['2956:2020-11-27', 18, '19:00'],
      ])
      const items = catalog.performanceShowSetlistItems.filter((row) => ids.includes(row.performance_id))
      for (const idsByGroup of [[[2870, 2871]], [[2954], [2955, 2956]]]) {
        const stops = idsByGroup.flat().map((performanceId) => ({
          performanceId, hasSetlist: true, cityLabel: String(performanceId), startDate: null,
        }))
        const view = buildTourSetlistTabs(catalog, stops)
        expect(view.groups.map((group) => group.performanceIds)).toEqual(idsByGroup)
        for (const group of view.groups) {
          const shows = rows.filter((row) => group.showKeys?.includes(row.show_key))
          const merged = reviewedProgrammeRows(catalog, shows, (row) => row.show_key)
          // 2019 prints each show's whole #10 medley in turn, so its 4+4 parts occupy 8 rows.
          const expectedRows = group.representativeId === 2870
            ? Math.max(...shows.map((row) => row.item_count)) + 4
            : Math.max(...shows.map((row) => row.item_count))
          expect(merged).toHaveLength(expectedRows)
          for (const show of shows) {
            const restored = merged.flatMap((slot) => slot.items.filter((alt) => alt.shows?.includes(show)))
            expect(restored.map(({ item }) => [item.song_id, item.liveVocals, item.notes])).toEqual(
              items.filter((row) => row.show_key === show.show_key).map((row) => [row.song_id, row.liveVocals, row.notes]),
            )
          }
          if (group.representativeId === 2870) {
            const opening = groupSlotCredits(merged[0]!)
            expect(opening).toHaveLength(1)
            expect(opening[0]?.[0]?.item.notes).toBe('合唱団（コーラス）')
            expect(opening[0]?.map(({ item }) => item.song_id)).toEqual([8246])
            const replacements = merged.filter((row) => groupSlotCredits(row).length > 1)
            // #10 is a show-specific medley and prints sequentially; #2 stays a shared replacement slot.
            expect(replacements.map((row) => row.position)).toEqual([2])
            const osaka = items.filter((item) => item.performance_id === 2871)
            expect(osaka.some((item) => item.notes?.includes('NHK'))).toBe(false)
            expect(osaka.find((item) => item.position === 23)?.liveVocals).toEqual(['初音ミク', '大阪すみよし少年少女合唱団'])
            expect(merged[10]?.items[0]?.item.liveVocals).toEqual(['MEIKO'])
            expect(merged.filter((row) => row.items[0]?.item.notes?.includes('合唱団（コーラス）'))
              .map((row) => row.position)).toEqual([1, 5, 28, 30, 31, 32])
          }
          if (group.representativeId === 2954) {
            expect(merged[14]?.items.map((alt) => alt.item.song_id)).toEqual([4230, 2322])
            expect(merged[18]?.items.map((alt) => alt.item.song_id)).toEqual([10951, 214844])
          }
        }
      }
      expect(items).toHaveLength(148)
      expect(items.filter((row) => row.liveVocals?.length === 0)).toHaveLength(105)
      expect(items.filter((row) => row.liveVocals === undefined).map((row) => row.song_id))
        .toEqual([2000000006, 2000000007])
      expect(items.filter((row) => row.show_key === '2954:2020-09-21:night' && row.medleyPart?.number === '3')
        .map((row) => row.song_id)).toEqual([49871, 63276, 112085])
      expect(items.filter((row) => row.performance_id >= 2955 && row.position === 15)
        .map((row) => [row.song_id, row.liveVocals])).toEqual([
        [10951, []], [1516, ['初音ミク']], [68841, ['初音ミク', '鏡音リン', '鏡音レン', '巡音ルカ', 'KAITO', 'MEIKO']],
      ])
    } finally {
      db.close()
    }
  })

  it('groups the 2019 Symphony medleys by each show’s own medleyPart data', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      const shows = catalog.performanceShowSetlists.filter((row) => [2870, 2871].includes(row.performance_id))
      const rows = reviewedProgrammeRows(catalog, shows, (row) => row.performance_id === 2870 ? '横滨' : '大阪')
      const described = describeSetlistProgrammes(rows)
      const summary = described.map(({ number, part, partCount, rowSpan, startsGroup, endsGroup, startsPart, medley }) => ({
        number, part, partCount, rowSpan, startsGroup, endsGroup, startsPart, medley,
      }))
      // #3, #5, #14 are shared 2/2/4-part medleys; #10 is replaced whole by 4 parts per show.
      expect(summary.filter((entry) => entry.number === '3')).toEqual([
        { number: '3', part: 1, partCount: 2, rowSpan: 2, startsGroup: true, endsGroup: false, startsPart: true, medley: true },
        { number: '3', part: 2, partCount: 2, rowSpan: 2, startsGroup: false, endsGroup: true, startsPart: true, medley: true },
      ])
      expect(summary.filter((entry) => entry.number === '5').map((entry) => entry.part)).toEqual([1, 2])
      expect(summary.filter((entry) => entry.number === '14').map((entry) => entry.part)).toEqual([1, 2, 3, 4])
      const slot10 = summary.filter((entry) => entry.number === '10')
      // Yokohama's complete 4-part medley prints first, then Osaka's complete 4-part medley.
      expect(slot10).toHaveLength(8)
      expect(slot10.every((entry) => entry.rowSpan === 8 && entry.medley && entry.partCount === 4 && entry.startsPart)).toBe(true)
      expect(slot10.map((entry) => entry.part)).toEqual([1, 2, 3, 4, 1, 2, 3, 4])
      expect(slot10.map((entry) => [entry.startsGroup, entry.endsGroup])).toEqual([
        [true, false], [false, false], [false, false], [false, false],
        [false, false], [false, false], [false, false], [false, true],
      ])
      expect(rows.slice(11, 15).flatMap((row) => row.items).map(({ item, whenDisplay }) => [item.song_id, whenDisplay])).toEqual([
        [3177, '横滨'], [149312, '横滨'], [2000000019, '横滨'], [2000000020, '横滨'],
      ])
      expect(rows.slice(15, 19).flatMap((row) => row.items).map(({ item, whenDisplay }) => [item.song_id, whenDisplay])).toEqual([
        [2000000005, '大阪'], [2000000006, '大阪'], [2000000007, '大阪'], [18306, '大阪'],
      ])
      // Non-medley substitutions keep their printed programme number and span their alternatives.
      expect(summary[1]).toMatchObject({ number: '2', rowSpan: 2, medley: false, startsGroup: true })
      expect(summary[26]).toMatchObject({ number: '15', rowSpan: 1, medley: false })
      expect(summary.at(-1)).toMatchObject({ number: '20', rowSpan: 1, medley: false })
    } finally {
      db.close()
    }
  })

  it('marks the encore rows so the table can print the encore node', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      const items = catalog.performanceShowSetlistItems
      // 1397 is Magical Mirai 2017 Tokyo: the source marks an encore and a second encore.
      const tokyo = items.filter((item) => item.performance_id === 1397 && item.show_key === '1397:2017-09-01')
      expect(tokyo.filter((item) => item.encore === 1).map((item) => item.position)).toEqual([24, 25, 26, 27])
      expect(tokyo.filter((item) => item.encore === 2).map((item) => item.position)).toEqual([28])
      expect(tokyo.filter((item) => item.encore > 0).every((item) => item.notes === null)).toBe(true)
      // The main programme keeps no encore segment.
      expect(tokyo.filter((item) => item.position < 24).every((item) => item.encore === 0)).toBe(true)
    } finally {
      db.close()
    }
  })

  it('normalizes the structured medleys and propagates dedicated medley names', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      const itemsOf = (performanceId: number) =>
        catalog.performanceShowSetlistItems.filter((row) => row.performance_id === performanceId)
      const medleyOf = (performanceId: number, number: string) => {
        const ids = new Set(
          itemsOf(performanceId)
            .filter((row) => row.medleyPart?.number === number)
            .map((row) => row.medleyPart!.id),
        )
        return [...ids].map((id) => catalog.medleys.find((row) => row.id === id)!)
      }
      const medleyShape = (performanceId: number) =>
        itemsOf(performanceId)
          .filter((row) => row.medleyPart)
          .map((row) => [row.show_key, row.medleyPart?.number, row.medleyPart?.position])
      // 2520 has two shows with one 6-part medley each; 2521 has one 4-part medley;
      // 2523 has 11-part and 10-part medleys. All use printed programme slot numbers.
      expect(medleyShape(2520)).toHaveLength(12)
      expect(medleyShape(2520).every(([showKey, number, position]) =>
        number === '10' && (showKey === '2520:2010-03-09:day' || showKey === '2520:2010-03-09:night') && (position as number) >= 1 && (position as number) <= 6,
      )).toBe(true)
      expect(medleyShape(2521).filter(([, number]) => number === '8').map(([, , position]) => position)).toEqual([1, 2, 3, 4])
      expect(medleyShape(2523).filter(([, number]) => number === '6').map(([, , position]) => position))
        .toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
      expect(medleyShape(2523).filter(([, number]) => number === '13').map(([, , position]) => position))
        .toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
      for (const id of [2520, 2521, 2523]) {
        expect(itemsOf(id).some((row) => /メドレー|[①②]/u.test(row.notes ?? ''))).toBe(false)
      }
      // Unnamed medleys keep a short generated label, marked as generated on the row.
      expect(medleyOf(2523, '13').map((row) => row.name)).toEqual(['メドレー 13'])
      expect(medleyOf(2523, '13').map((row) => row.note)).toEqual(['generated'])
      // Dedicated medley names replace the fallback, including a per-show override.
      expect(medleyOf(2870, '3').map((row) => row.name)).toEqual(['巡音ルカメドレー'])
      expect(medleyOf(2870, '3').map((row) => row.note)).toEqual([null])
      expect(medleyOf(2871, '10').map((row) => row.name)).toEqual(['Christmas special'])
      expect(medleyOf(2957, '3').map((row) => row.name)).toEqual(['2007年楽曲ヒストリー'])
      // Song-specific notes survive while the medley marker and name leave the note.
      const christmas = itemsOf(2871).filter((row) => row.medleyPart?.number === '10')
      expect(christmas.map((row) => row.notes)).toEqual(['管弦乐小品', '圣诞歌曲 / 歌唱未確認', '圣诞歌曲 / 歌唱未確認', null])
    } finally {
      db.close()
    }
  })

  it('keeps unequal medley lengths per show instead of borrowing the longest show’s count', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      const shows = catalog.performanceShowSetlists.filter((row) => [2958, 2959].includes(row.performance_id))
      const rows = reviewedProgrammeRows(catalog, shows, (row) => row.show_key)
      const described = describeSetlistProgrammes(rows)
      // Osaka 2017 #10 has 3 parts, Tokyo 2017 #10 has 4; each show's medley prints in full.
      const slot10 = described.filter((entry) => entry.number === '10' && entry.medley)
      expect(slot10.map((entry) => entry.part)).toEqual([1, 2, 3, 1, 2, 3, 4])
      expect(slot10.every((entry) => entry.rowSpan === 7 && entry.partCount === 4)).toBe(true)
      expect(rows[24]!.items.map(({ item }) => item.song_id)).toEqual([106773])
      expect(slot10[6]).toMatchObject({ part: 4, startsPart: true, startsGroup: false, endsGroup: true, rowSpan: 7 })
      // Encore medleys keep a plain numeric ordinal (13th programme here), never an E-prefix.
      expect(described.filter((entry) => entry.startsGroup).map((entry) => entry.number))
        .toEqual(Array.from({ length: 15 }, (_, index) => String(index + 1)))
      expect(described.filter((entry) => entry.number === '13' && entry.medley).map((entry) => entry.part))
        .toEqual([1, 2, 3])
    } finally {
      db.close()
    }
  })

  it('merges Symphony 2021 with one instrumental substitution and preserves the encore', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({ all: (sql: string) => db.prepare(sql).all() as SqlRow[] })
      expect(catalog.songs.find((song) => song.id === 381464)).toMatchObject({
        name: '怪人', name_ja: '怪人', name_en: 'The Phantom',
      })
      expect(catalog.performanceShowSetlistItems.filter((row) => row.song_id === 381464)
        .every((row) => !row.performed_title)).toBe(true)
      const ids = [3710, 3869]
      const shows = catalog.performanceShowSetlists.filter((row) => ids.includes(row.performance_id))
      expect(shows.map((row) => row.show_key)).toEqual(['3710:2021-09-20', '3869:2021-11-20'])
      const stops = ids.map((performanceId) => ({ performanceId, hasSetlist: true, cityLabel: String(performanceId), startDate: null }))
      expect(buildTourSetlistTabs(catalog, stops).groups.map((g) => g.performanceIds)).toEqual([ids])
      const rows = reviewedProgrammeRows(catalog, shows, (row) => row.show_key)
      expect(rows).toHaveLength(20)
      expect(rows.filter((row) => row.items.length > 1).map((row) => row.position)).toEqual([11])
      expect(rows[10]?.items.map(({ item }) => [item.song_id, item.liveVocals])).toEqual([[18841, []], [14480, []]])
      expect(rows.slice(17).map((row) => row.items[0]?.item.song_id)).toEqual([2443, 5166, 381464])
      expect(rows[18]?.items[0]?.item.liveVocals).toEqual(['巡音ルカ', '初音ミク'])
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
      expect(catalog.medleys).toHaveLength(114)
      expect(catalog.medleySongs).toHaveLength(389)
      expect(parts).toHaveLength(389)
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
