import { syncSiteLinks } from './site-domain.ts'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { loadCatalog } from '../shared/catalog.ts'
import { characterNameFor, parseCharacterNames } from '../shared/character-names.ts'
import { parseCharacterConfig } from '../shared/characters.ts'
import { buildCityIndex, rankCities } from '../shared/cities.ts'
import { parseSetlistMerges } from '../shared/edition-setlists.ts'
import { performanceSchedules, tourStopDates } from '../shared/event-schedule.ts'
import { allPerformanceNames, allSeriesNames, type LocalizedText, venueNameEn } from '../shared/localized-names.ts'
import { parsePlaceNames } from '../shared/place-names.ts'
import {
  catalogSchedules,
  derivedItemsByShow,
  setlistPerformanceIds,
  showCountsByPerformance,
} from '../shared/performance-setlists.ts'
import { buildProducerIndex, rolesPresent } from '../shared/producers.ts'
import { parseProducerFlags } from '../shared/producer-flags.ts'
import { fromVocaDB } from '../shared/repertoire.ts'
import { reviewRotations } from '../shared/rotation.ts'
import { buildSetlistDiffReport, pairDifferences } from '../shared/setlist-diff.ts'
import { showCoverage } from '../shared/show-coverage.ts'
import { translator } from '../shared/i18n/node-translate.ts'
import { parseSongTitles } from '../shared/song-titles.ts'
import { japaneseAliasTitle, parseSongAliases, songAliasTitles } from '../shared/song-aliases.ts'
import { parseSongVariants } from '../shared/song-variants.ts'
import { parseSeriesTitles } from '../shared/series-titles.ts'
import { parseVenueNames } from '../shared/venue-names.ts'
import { performanceYear, rankSongAppearances } from '../shared/stats.ts'
import { buildTimelineAsset } from '../shared/timeline-api.ts'
import { compareTourStops } from '../shared/tour-setlists.ts'
import { parseTours, tourPath } from '../shared/tours.ts'
import type { ApiRankFile, ApiSongRow } from '../shared/api-types.ts'
import {
  altCountsOf,
  buildAppearances,
  bucketCountsToRecord,
  charactersOf,
  emptySummary,
  parseReasons,
  producersOf,
  sameCounts,
  summarizeAppearances,
  validateTotals,
  type AppearanceSummary,
  type SongPerformanceEntry,
} from './api/appearances.ts'
import {
  BASE_URL,
  albumFallbackOf,
  normalizeTitle,
  localizedNameFields,
  performanceSiteUrl,
  performanceSummary,
  setlistItemPayload,
  songNameFields,
  songSummary,
  videosOf,
} from './api/payloads.ts'
import type { Catalog, PerformanceRow, SongRow } from '../shared/types.ts'

/** Directory, relative to the repository root, that holds the generated JSON API. */
const API_DIRECTORY = path.join('public', 'api', 'v1')

/** Directory bundled into the Worker for the dynamic search, rank, and debut routes. */
const SERVER_ASSET_DIRECTORY = path.join('server', 'assets', 'api')

/** How many sample rows each report detail list keeps. */
const REPORT_SAMPLE = 50

/** Repository root, whether this file is run from tsx or compiled output. */
const repoRoot = (): string => {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
}

/** Reads and parses one JSON file; the error names the file when it is malformed. */
const readJsonFile = <T>(root: string, relative: string): T => {
  return JSON.parse(readFileSync(path.join(root, relative), 'utf8')) as T
}

/** Writes one compact JSON file, creating its parent directory first. */
const writeJson = (root: string, relative: string, payload: unknown): void => {
  const file = path.join(root, relative)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(payload)}\n`)
}

/** First 16 hex characters of a file's SHA-256, or an empty string when it is missing. */
const shortFileHash = (file: string): string => {
  if (!existsSync(file)) return ''
  return createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16)
}

/** Short stable hash of a text, used to give a free-text producer a file-safe id. */
const shortTextHash = (value: string): string => createHash('sha1').update(value).digest('hex').slice(0, 12)

/** Stable id of one producer: the VocaDB artist id when known, otherwise a hash of the name. */
const producerIdOf = (row: { name: string; artistId: number | null }): string =>
  row.artistId === null ? `n${shortTextHash(row.name)}` : `a${row.artistId}`

/** Writes the complete read-only JSON API under `public/api/v1` plus the Worker's rank file. */
export const buildApiFiles = (root = repoRoot()): void => {
  syncSiteLinks(root)
  const catalogFile = path.join(root, 'public', 'data', 'catalog.sqlite')
  if (!existsSync(catalogFile)) throw new Error(`Missing ${catalogFile}; run pnpm build:catalog first`)

  const db = new Database(catalogFile, { readonly: true, fileMustExist: true })
  let catalog: Catalog
  try {
    catalog = loadCatalog({ all: (sql) => db.prepare(sql).all() as never[] })
  } finally {
    db.close()
  }

  const generatedAt = new Date().toISOString()
  const version = shortFileHash(catalogFile.replace(/\.sqlite$/, '.sqlite.gz'))
  const variants = parseSongVariants(readJsonFile(root, path.join('data', 'song-variants.json')))
  const flags = parseProducerFlags(readJsonFile(root, path.join('data', 'producer-flags.json')))
  const titlesZh = parseSongTitles(readJsonFile(root, path.join('data', 'song-titles.zh-CN.json')))
  const songAliases = parseSongAliases(readJsonFile(root, path.join('data', 'song-aliases.json')))
  const rules = parseCharacterConfig(readJsonFile(root, path.join('data', 'characters.json')))
  const places = parsePlaceNames({
    zh: readJsonFile(root, path.join('data', 'place-names.zh-CN.json')),
    en: readJsonFile(root, path.join('data', 'place-names.en.json')),
  })
  const seriesTitles = parseSeriesTitles({
    zh: readJsonFile(root, path.join('data', 'series-titles.zh-CN.json')),
    en: readJsonFile(root, path.join('data', 'series-titles.en.json')),
  })
  const venueNames = parseVenueNames(readJsonFile(root, path.join('data', 'venue-names.en.json')))
  const characterNames = parseCharacterNames({
    zh: readJsonFile(root, path.join('data', 'characters.zh-CN.json')),
    en: readJsonFile(root, path.join('data', 'characters.en.json')),
  })
  const merges = parseSetlistMerges(readJsonFile(root, path.join('data', 'setlist-merges.json')))
  const tourIndex = parseTours(readJsonFile(root, path.join('data', 'tours.json')))
  const review = reviewRotations(catalog)
  const showCounts = showCountsByPerformance(catalog, review)
  const setlistIds = setlistPerformanceIds(catalog)
  const performances = new Map(catalog.performances.map((row) => [row.id, row]))
  const seriesById = new Map(catalog.series.map((row) => [row.id, row]))
  const songsById = new Map(catalog.songs.map((row) => [row.id, row]))
  const statusById = new Map(catalog.performanceStatus.map((row) => [row.performance_id, row.status]))
  const showRows = new Map(catalog.performanceShowSetlists.map((row) => [row.show_key, row]))
  const medleyNames = new Map(catalog.medleys.map((row) => [row.id, row.name]))

  /** One 演出 name in all three site languages, series label and place names included. */
  const performanceNamesOf = (performance: PerformanceRow): LocalizedText =>
    allPerformanceNames({
      name: performance.name,
      seriesName: seriesById.get(performance.series_id)?.name ?? String(performance.series_id),
      seriesNumber: performance.series_number,
      seriesTitles,
      places,
    })

  /** One series name in all three site languages. */
  const seriesNamesOf = (name: string): LocalizedText => allSeriesNames(name, seriesTitles)

  /** English and Chinese name of one 演出, for payload rows that only need those two. */
  const localizedPerformanceOf = (performance: PerformanceRow): { nameEn: string; nameZh: string } => {
    const names = performanceNamesOf(performance)
    return { nameEn: names.en, nameZh: names.zh }
  }

  /** Song titles in the three site languages, falling back to the id only when the row is missing. */
  const songNamesOf = (songId: number): { name: string; nameJa: string | null; nameEn: string | null; nameZh: string | null } => {
    const song = songsById.get(songId)
    if (song === undefined) return { name: String(songId), nameJa: null, nameEn: null, nameZh: null }
    return songNameFields(song, titlesZh, songAliases)
  }

  const baseAppearances = buildAppearances(catalog, variants)
  const broadcastAppearances = buildAppearances(catalog, variants, { includeBroadcast: true })
  const baseSummaries = new Map<number, AppearanceSummary>()
  for (const [songId, byPerformance] of baseAppearances) {
    baseSummaries.set(songId, summarizeAppearances(byPerformance, performances))
  }
  const broadcastSummaries = new Map<number, AppearanceSummary>()
  for (const [songId, byPerformance] of broadcastAppearances) {
    broadcastSummaries.set(songId, summarizeAppearances(byPerformance, performances))
  }

  for (const mode of ['show', 'event'] as const) {
    validateTotals(mode, 'default', rankSongAppearances(catalog, { mode, variants }), baseSummaries, baseAppearances)
    validateTotals(
      mode,
      'includeBroadcast',
      rankSongAppearances(catalog, { mode, variants, includeBroadcast: true }),
      broadcastSummaries,
      broadcastAppearances,
    )
  }

  const canonicalSongs = catalog.songs.filter((song) => !variants.entries.has(song.id))
  const groupSongsOf = (song: SongRow): SongRow[] => {
    const ids = [song.id, ...variants.variantSongIdsOf(song.id)]
    return ids.flatMap((id) => songsById.get(id) ?? [])
  }
  const firstPerformanceOf = (byPerformance: Map<number, SongPerformanceEntry>): PerformanceRow | null => {
    let best: PerformanceRow | null = null
    for (const performanceId of byPerformance.keys()) {
      const performance = performances.get(performanceId)
      if (performance === undefined) continue
      if (best === null) {
        best = performance
        continue
      }
      const left = performance.start_date ?? '9999-99-99'
      const right = best.start_date ?? '9999-99-99'
      if (left < right || (left === right && performance.id < best.id)) best = performance
    }
    return best
  }

  const apiDirectory = path.join(root, API_DIRECTORY)
  rmSync(apiDirectory, { recursive: true, force: true })
  rmSync(path.join(root, SERVER_ASSET_DIRECTORY), { recursive: true, force: true })

  const songRows = canonicalSongs.map((song) =>
    songSummary({
      song,
      summary: baseSummaries.get(song.id) ?? emptySummary(),
      first: firstPerformanceOf(baseAppearances.get(song.id) ?? new Map<number, SongPerformanceEntry>()),
      variants,
      groupSongs: groupSongsOf(song),
      rules,
      titlesZh,
      nameJa: japaneseAliasTitle(songAliases, song.id) ?? song.name_ja,
      flags,
      performanceNamesOf,
    }),
  )
  songRows.sort((left, right) => right.showCount - left.showCount || left.id - right.id)

  const seriesRows = catalog.series.map((series) => {
    const rows = catalog.performances.filter((performance) => performance.series_id === series.id)
    const years = rows
      .map((performance) => performanceYear(performance.start_date))
      .filter((year): year is number => year !== null)
      .sort((left, right) => left - right)
    const names = seriesNamesOf(series.name)
    return {
      id: series.id,
      name: series.name,
      nameJa: series.name_ja,
      nameEn: names.en,
      nameZh: names.zh,
      sourceUrl: series.source_url,
      performanceCount: rows.length,
      showCount: rows.reduce((total, performance) => total + (showCounts.get(performance.id) ?? 0), 0),
      firstYear: years[0] ?? null,
      lastYear: years.at(-1) ?? null,
      url: `${BASE_URL}/series/${series.id}`,
    }
  })
  seriesRows.sort((left, right) => left.id - right.id)

  const performanceRows = catalog.performances.map((performance) => {
    const seriesName = seriesById.get(performance.series_id)?.name ?? String(performance.series_id)
    return performanceSummary({
      performance,
      seriesName,
      showCount: showCounts.get(performance.id) ?? 0,
      hasSetlist: setlistIds.has(performance.id),
      status: statusById.get(performance.id) ?? null,
      names: performanceNamesOf(performance),
      seriesNames: seriesNamesOf(seriesName),
      venueEn: venueNameEn(venueNames, performance.venue_name),
    })
  })
  performanceRows.sort((left, right) => (right.startDate ?? '').localeCompare(left.startDate ?? '') || right.id - left.id)
  const performanceRowById = new Map(performanceRows.map((row) => [row.id, row]))

  /** Chronological catalog stops for one tour id (skips ids missing from the catalog). */
  const tourStopPerformances = (tourId: string): PerformanceRow[] => {
    const tour = tourIndex.byId.get(tourId)
    if (tour === undefined) return []
    return tour.performanceIds
      .map((id) => performances.get(id))
      .filter((row): row is PerformanceRow => row !== undefined)
      .sort(compareTourStops)
  }

  /** Public tour index rows (detail files add the stop list separately). */
  const tourRows = tourIndex.tours.map((tour) => {
    const series = seriesById.get(tour.seriesId)
    const seriesName = series?.name ?? String(tour.seriesId)
    const seriesNames = seriesNamesOf(seriesName)
    const stops = tourStopPerformances(tour.id)
    const stopRows = stops.flatMap((performance) => {
      const row = performanceRowById.get(performance.id)
      return row === undefined ? [] : [row]
    })
    const dates = stops
      .flatMap(tourStopDates)
      .sort((left, right) => left.localeCompare(right))
    return {
      id: tour.id,
      name: tour.name,
      series: {
        id: tour.seriesId,
        name: seriesName,
        nameEn: seriesNames.en,
        nameZh: seriesNames.zh,
      },
      sourceUrl: tour.sourceUrl,
      note: tour.note ?? null,
      performanceCount: stopRows.length,
      showCount: stopRows.reduce((total, row) => total + row.showCount, 0),
      firstDate: dates[0] ?? null,
      lastDate: dates.at(-1) ?? null,
      url: `${BASE_URL}${tourPath(tour.id)}`,
    }
  })
  tourRows.sort((left, right) => (right.firstDate ?? '').localeCompare(left.firstDate ?? '') || left.id.localeCompare(right.id))

  const producerIndex = buildProducerIndex(catalog, { flags })
  const producerRows = producerIndex.countedRows
    .map((row) => ({
      id: producerIdOf(row),
      name: row.name,
      artistId: row.artistId,
      roles: rolesPresent(row.roles),
      songCount: row.songCount,
      performedSongCount: row.performedSongCount,
      appearanceCount: row.appearanceCount,
      performanceCount: row.performanceCount,
      showCount: row.showCount,
      firstYear: row.firstYear,
      lastYear: row.lastYear,
      topSongs: row.topSongId === null ? [] : [{ id: row.topSongId, ...songNamesOf(row.topSongId) }],
      url: `${BASE_URL}/producers/${encodeURIComponent(row.name)}`,
    }))
    .sort((left, right) => right.songCount - left.songCount || left.name.localeCompare(right.name, 'ja'))

  const cityIndex = buildCityIndex(places)
  const cityRanking = rankCities(catalog.performances, cityIndex, { showCounts })
  const cityRows = cityRanking.rows.map((row) => ({
    city: row.city,
    /** English name of the same city; null when no checked Latin spelling exists. */
    cityEn: cityIndex.englishNames.get(row.city) ?? null,
    originalNames: row.originalNames,
    concerts: row.concerts,
    shows: row.shows,
    firstYear: row.firstYear,
    lastYear: row.lastYear,
    url: `${BASE_URL}/cities`,
    performances: row.performanceIds.flatMap((id) => {
      const performance = performances.get(id)
      if (performance === undefined) return []
      return [
        {
          id: performance.id,
          name: performance.name,
          ...localizedPerformanceOf(performance),
          nameJa: performance.name_ja,
          startDate: performance.start_date,
          seriesId: performance.series_id,
          url: performanceSiteUrl(performance.id),
        },
      ]
    }),
  }))

  const rankSongs: ApiSongRow[] = canonicalSongs.map((song) => {
    const groupSongs = groupSongsOf(song)
    const summary = baseSummaries.get(song.id) ?? emptySummary()
    const alt = broadcastSummaries.get(song.id)
    const zh = titlesZh[String(song.id)]
    const aliases = songAliasTitles(songAliases, song.id)
    const countedProducers = producersOf(groupSongs, flags)
    const row: ApiSongRow = {
      id: song.id,
      name: song.name,
      nameJa: japaneseAliasTitle(songAliases, song.id) ?? song.name_ja,
      nameEn: song.name_en,
      nameZh: zh?.title ?? null,
      producer: countedProducers.join(', ') || null,
      category: song.category,
      show: summary.show,
      event: summary.event,
      firstYear: summary.firstYear,
      lastYear: summary.lastYear,
      approximate: summary.approximate,
      characters: charactersOf(groupSongs, rules),
      producers: countedProducers,
      series: bucketCountsToRecord(summary.series),
      year: bucketCountsToRecord(summary.year),
      firstSeries: Object.fromEntries([...summary.firstSeries].map(([id, year]) => [String(id), year])),
    }
    if (alt !== undefined && !sameCounts(summary, alt)) row.withBroadcast = altCountsOf(alt)
    if (zh?.aliases !== undefined && zh.aliases.length > 0) row.nameZhAliases = zh.aliases
    if (aliases.length > 0) row.aliases = aliases
    return row
  })

  const characterOptions = rules
    .map((rule) => ({
      name: rule.name,
      /** Chinese and English display names, so a reader can map a canonical name without guessing. */
      nameZh: characterNameFor(characterNames, rule.name, 'zh') ?? rule.name,
      nameEn: characterNameFor(characterNames, rule.name, 'en') ?? rule.name,
      count: rankSongs.filter((row) => row.characters.includes(rule.name)).length,
    }))
    .filter((option) => option.count > 0)
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, 'ja'))

  const years = catalog.performances
    .map((performance) => performanceYear(performance.start_date))
    .filter((year): year is number => year !== null)
    .sort((left, right) => left - right)

  writeJson(root, path.join(API_DIRECTORY, 'index.json'), {
    site: '初音未来演唱会曲目播放统计',
    baseUrl: BASE_URL,
    generatedAt,
    catalogVersion: version,
    apiVersion: 1,
    counts: {
      series: catalog.series.length,
      tours: tourRows.length,
      performances: catalog.performances.length,
      songs: canonicalSongs.length,
      setlistShows: catalog.performanceShowSetlists.length,
      producers: producerRows.length,
      cities: cityRows.length,
    },
    modes: {
      show: '按场次：一天算一场，日场与夜场各算一场；没有场次的演出不计。',
      event: '按演出：每个演出（一个城市站）最多算一次。',
    },
    filters: {
      series: 'series={id}',
      year: 'yearFrom={yyyy}&yearTo={yyyy}',
      character: 'character={name}',
      producer: 'producer={name}',
      broadcast: 'includeBroadcast=1',
      medley: 'includeMedleyComponents=1',
    },
    // Every name the API returns carries the three site languages; a missing translation is null.
    names: {
      song: ['name', 'nameJa', 'nameEn', 'nameZh'],
      performance: ['name', 'nameJa', 'nameEn', 'nameZh'],
      series: ['name', 'nameEn', 'nameZh'],
      venue: ['venue', 'venueEn'],
      city: ['city', 'cityEn'],
      character: 'filters.json characters[]: name (canonical), nameZh, nameEn',
      fallback:
        'missing translation: use the reader language, else nameEn when the Japanese title is katakana-only, ' +
        'else the Japanese title (nameJa, then name); series, venue, city, and character names keep the catalog spelling',
    },
    showtimeLocal: 'Local start time (HH:MM) on performance summaries and individual shows, using the performance timezone, null when unknown.',
    medleyPart: 'Grouped song rows include a medley id, printed programme number and one-based position within the medley.',
    liveVocals: 'Performance setlist items: singer names for this rendition, [] for instrumental, omitted when unverified.',
    endpoints: {
      filters: '/api/v1/filters.json',
      search: '/api/v1/search?q={title}',
      rank: '/api/v1/rank?mode=show&limit=20',
      debuts: '/api/v1/debuts?year=2024',
      songs: '/api/v1/songs.json',
      song: '/api/v1/songs/{id}.json',
      series: '/api/v1/series.json',
      seriesDetail: '/api/v1/series/{id}.json',
      tours: '/api/v1/tours.json',
      tour: '/api/v1/tours/{id}.json',
      performances: '/api/v1/performances.json',
      performance: '/api/v1/performances/{id}.json',
      setlist: '/api/v1/setlist?id={performanceId}&show={index|key|all}&limit=40&format=tuple',
      producers: '/api/v1/producers.json',
      producer: '/api/v1/producers/{id}.json',
      cities: '/api/v1/cities.json',
      timeline: '/api/v1/timeline?mode=show&yearFrom=2015&yearTo=2025',
      qualityReport: '/api/v1/reports/quality.json',
      setlistDifferences: '/api/v1/reports/setlist-differences.json',
    },
  })

  writeJson(root, path.join(API_DIRECTORY, 'filters.json'), {
    series: seriesRows.map((row) => ({
      id: row.id,
      name: row.name,
      nameEn: row.nameEn,
      nameZh: row.nameZh,
      performanceCount: row.performanceCount,
      showCount: row.showCount,
    })),
    characters: characterOptions,
    producers: producerRows.map((row) => ({
      id: row.id,
      name: row.name,
      roles: row.roles,
      songCount: row.songCount,
    })),
    yearFrom: years[0] ?? null,
    yearTo: years.at(-1) ?? null,
    modes: ['show', 'event'],
  })

  writeJson(root, path.join(API_DIRECTORY, 'songs.json'), { songs: songRows })
  writeJson(root, path.join(API_DIRECTORY, 'series.json'), { series: seriesRows })
  writeJson(root, path.join(API_DIRECTORY, 'tours.json'), { tours: tourRows })
  writeJson(root, path.join(API_DIRECTORY, 'performances.json'), { performances: performanceRows })
  writeJson(root, path.join(API_DIRECTORY, 'producers.json'), { producers: producerRows })
  writeJson(root, path.join(API_DIRECTORY, 'cities.json'), {
    cities: cityRows,
    unknown: {
      concerts: cityRanking.unknown.concerts,
      shows: cityRanking.unknown.shows,
      performanceIds: cityRanking.unknown.performanceIds,
    },
  })

  for (const series of seriesRows) {
    const rows = performanceRows.filter((row) => row.series.id === series.id)
    writeJson(root, path.join(API_DIRECTORY, 'series', `${series.id}.json`), { series: { ...series, performances: rows } })
  }

  for (const tour of tourRows) {
    const rows = tourStopPerformances(tour.id).flatMap((performance) => {
      const row = performanceRowById.get(performance.id)
      return row === undefined ? [] : [row]
    })
    writeJson(root, path.join(API_DIRECTORY, 'tours', `${tour.id}.json`), {
      tour: { ...tour, performances: rows },
    })
  }

  const schedules = catalogSchedules(catalog)
  const fallbackSchedules = performanceSchedules(catalog, review)
  // Compact setlists for the parameterised `/api/v1/setlist` endpoint: the per-performance
  // files are static, so the dynamic route needs its own bundled index.
  const setlistIndex: Array<Record<string, unknown>> = []
  for (const performance of catalog.performances) {
    const derived = schedules.get(performance.id)
    const schedule = derived ?? fallbackSchedules.get(performance.id) ?? []
    const items = derivedItemsByShow(catalog, performance.id)
    const setlist = catalog.performanceSetlists.find((row) => row.performance_id === performance.id)
    const seriesName = seriesById.get(performance.series_id)?.name ?? String(performance.series_id)
    const summary = performanceSummary({
      performance,
      seriesName,
      showCount: showCounts.get(performance.id) ?? 0,
      hasSetlist: setlistIds.has(performance.id),
      status: statusById.get(performance.id) ?? null,
      names: performanceNamesOf(performance),
      seriesNames: seriesNamesOf(seriesName),
      venueEn: venueNameEn(venueNames, performance.venue_name),
    })
    const detailShows = schedule.map((show) => {
      const row = showRows.get(show.key)
      return {
        showKey: show.key,
        date: show.date === '' ? null : show.date,
        half: show.half,
        programmeId: row?.programme_id ?? null,
        showtimeLocal: row?.showtime_local ?? performance.showtime_local,
        label: show.label,
        itemCount: row?.item_count ?? 0,
        uncertain: row?.uncertain === 1,
        reasons: row === undefined ? [] : parseReasons(row.reasons),
        items: (items.get(show.key) ?? []).map((item) =>
          setlistItemPayload(catalog, item, songsById, medleyNames, titlesZh, songAliases),
        ),
      }
    })
    const setlistShows = detailShows.filter((show) => show.items.length > 0)
    if (setlistShows.length > 0) {
      setlistIndex.push({
        id: summary.id,
        name: summary.name,
        nameEn: summary.nameEn,
        nameZh: summary.nameZh,
        venue: summary.venue,
        startDate: summary.startDate,
        endDate: summary.endDate,
        url: summary.url,
        shows: setlistShows.map((show) => ({
          key: show.showKey,
          label: show.label,
          date: show.date,
          // Compact tuple rows keep the bundled index small: position, title, Chinese title, note.
          items: show.items.map((item) => [item.position, item.name, item.nameZh ?? null, item.notes ?? null]),
        })),
      })
    }
    writeJson(root, path.join(API_DIRECTORY, 'performances', `${performance.id}.json`), {
      ...summary,
      setlist:
        setlist === undefined
          ? null
          : {
              sourceKind: setlist.source_kind,
              change: setlist.change,
              status: setlist.status,
              resolution: setlist.resolution,
              pendingReview: setlist.pending_review === 1,
              conflict: setlist.conflict === 1,
              pageNote: setlist.page_note,
            },
      albumFallback: albumFallbackOf(catalog, performance),
      shows: detailShows,
      sources: catalog.performanceSetlistSources
        .filter((row) => row.performance_id === performance.id)
        .map((row) => ({
          url: row.url,
          title: row.title,
          accessedAt: row.accessed_at,
          confidence: row.confidence,
          note: row.note,
          conflict: row.conflict === 1,
        })),
      links: catalog.performanceLinks
        .filter((row) => row.performance_id === performance.id)
        .map((row) => ({ url: row.url, description: row.description })),
      url: performanceSiteUrl(performance.id),
    })
  }

  for (const song of canonicalSongs) {
    const byPerformance = baseAppearances.get(song.id) ?? new Map<number, SongPerformanceEntry>()
    const summary = baseSummaries.get(song.id) ?? emptySummary()
    const groupSongs = groupSongsOf(song)
    const groupIds = groupSongs.map((row) => row.id)
    const coverage = showCoverage(catalog, review, groupIds, translator('zh'))
    const alt = broadcastSummaries.get(song.id)
    const altDiffers = alt !== undefined && !sameCounts(summary, alt)
    writeJson(root, path.join(API_DIRECTORY, 'songs', `${song.id}.json`), {
      song: songSummary({
        song,
        summary,
        first: firstPerformanceOf(byPerformance),
        variants,
        groupSongs,
        rules,
        titlesZh,
        nameJa: japaneseAliasTitle(songAliases, song.id) ?? song.name_ja,
        flags,
        performanceNamesOf,
      }),
      counts: {
        show: summary.show,
        event: summary.event,
        performanceCount: summary.performanceCount,
        seriesCount: summary.seriesCount,
        firstYear: summary.firstYear,
        lastYear: summary.lastYear,
        approximate: summary.approximate,
        reasons: summary.reasons,
        withBroadcast: altDiffers && alt !== undefined ? { show: alt.show, event: alt.event } : null,
      },
      bySeries: [...summary.series.entries()]
        .map(([seriesId, bucket]) => ({
          seriesId,
          name: seriesById.get(seriesId)?.name ?? String(seriesId),
          ...localizedNameFields(seriesNamesOf(seriesById.get(seriesId)?.name ?? String(seriesId))),
          url: `${BASE_URL}/series/${seriesId}`,
          showCount: bucket.showKeys.size,
          eventCount: bucket.eventIds.size,
          firstSeriesNumber: bucket.seriesNumbers.size === 0 ? null : Math.min(...bucket.seriesNumbers),
          lastSeriesNumber: bucket.seriesNumbers.size === 0 ? null : Math.max(...bucket.seriesNumbers),
        }))
        .sort((left, right) => right.showCount - left.showCount || left.seriesId - right.seriesId),
      byYear: [...summary.year.entries()]
        .map(([year, bucket]) => ({ year, showCount: bucket.showKeys.size, eventCount: bucket.eventIds.size }))
        .sort((left, right) => right.year - left.year),
      performances: [...byPerformance.entries()]
        .flatMap(([performanceId, entry]) => {
          const performance = performances.get(performanceId)
          if (performance === undefined) return []
          const covered = coverage.get(performanceId)
          return [
            {
              id: performance.id,
              name: performance.name,
              nameJa: performance.name_ja,
              ...localizedPerformanceOf(performance),
              startDate: performance.start_date,
              seriesId: performance.series_id,
              seriesNumber: performance.series_number,
              url: performanceSiteUrl(performance.id),
              showKeys: [...entry.showKeys].sort(),
              showCount: entry.showKeys.size,
              coverage: covered === undefined ? null : { total: covered.total, covered: covered.covered, labels: covered.labels ?? [] },
              approximate: entry.reasons.size > 0,
              reasons: [...entry.reasons].sort(),
            },
          ]
        })
        .sort((left, right) => (right.startDate ?? '').localeCompare(left.startDate ?? '') || right.id - left.id),
      variants: variants.variantSongIdsOf(song.id).map((variantId) => {
        const entry = variants.entries.get(variantId)
        return {
          id: variantId,
          ...songNamesOf(variantId),
          kind: entry?.kind ?? null,
          note: entry?.note ?? null,
        }
      }),
      videos: videosOf(catalog, groupIds),
      sourceUrl: song.source_url,
      url: `${BASE_URL}/songs/${song.id}`,
    })
  }

  for (const producer of producerRows) {
    const row = producerIndex.byName.get(producer.name)
    if (row === undefined) continue
    writeJson(root, path.join(API_DIRECTORY, 'producers', `${producer.id}.json`), {
      producer: {
        ...producer,
        songs: row.songs.map((song) => ({
          id: song.songId,
          ...songNamesOf(song.songId),
          roles: song.roles,
          publishYear: song.publishYear,
          showCount: song.showCount,
          performanceCount: song.performanceCount,
          url: `${BASE_URL}/songs/${song.songId}`,
        })),
        performances: row.performanceIds.flatMap((id) => {
          const performance = performances.get(id)
          if (performance === undefined) return []
          const seriesName = seriesById.get(performance.series_id)?.name ?? String(performance.series_id)
          return [
            {
              id: performance.id,
              name: performance.name,
              nameJa: performance.name_ja,
              ...localizedPerformanceOf(performance),
              startDate: performance.start_date,
              seriesId: performance.series_id,
              seriesName,
              seriesNameEn: seriesNamesOf(seriesName).en,
              seriesNameZh: seriesNamesOf(seriesName).zh,
              showCount: showCounts.get(performance.id) ?? 0,
              url: performanceSiteUrl(performance.id),
            },
          ]
        }),
      },
      url: producer.url,
    })
  }

  const videosBySong = new Set(catalog.videos.map((row) => row.song_id))
  const songsWithoutVideo = catalog.songs
    .filter((song) => fromVocaDB(song) && !videosBySong.has(song.id))
    .map((song) => ({ id: song.id, ...songNamesOf(song.id), url: `${BASE_URL}/songs/${song.id}` }))
  const incompletePerformances = catalog.performances
    .filter((performance) => !setlistIds.has(performance.id) || performance.start_date === null)
    .map((performance) => ({
      id: performance.id,
      name: performance.name,
      ...localizedPerformanceOf(performance),
      seriesId: performance.series_id,
      url: performanceSiteUrl(performance.id),
      reason: performance.start_date === null ? 'no date' : 'no setlist',
    }))
  const albumFallbackPerformances = catalog.performances.flatMap((performance) => {
    const fallback = albumFallbackOf(catalog, performance)
    if (fallback === null) return []
    return [
      {
        id: performance.id,
        name: performance.name,
        ...localizedPerformanceOf(performance),
        seriesId: performance.series_id,
        url: performanceSiteUrl(performance.id),
        ...fallback,
      },
    ]
  })
  const mergedVariants = new Set<number>(variants.entries.keys())
  const mergedCanonicals = new Set<number>([...variants.entries.values()].map((entry) => entry.canonical))
  const duplicateBuckets = new Map<string, { id: number; name: string }[]>()
  for (const song of catalog.songs) {
    if (mergedVariants.has(song.id)) continue
    const key = normalizeTitle(song.name)
    const bucket = duplicateBuckets.get(key) ?? []
    bucket.push({ id: song.id, name: song.name })
    duplicateBuckets.set(key, bucket)
  }
  const duplicateCandidates = [...duplicateBuckets.entries()]
    .filter(([, list]) => list.length > 1 && list.some((song) => !mergedCanonicals.has(song.id)))
    .map(([key, songs]) => ({ key, songs }))
  const uncertainLines = review.lines.filter((line) => line.uncertain)

  writeJson(root, path.join(API_DIRECTORY, 'reports', 'quality.json'), {
    generatedAt,
    catalogVersion: version,
    summary: {
      songs: catalog.songs.length,
      performances: catalog.performances.length,
      songLists: catalog.songLists.length,
      videos: catalog.videos.length,
      mergedVariants: variants.size,
      mergedSetlistGroups: merges.size,
      songsWithoutVideo: songsWithoutVideo.length,
      incompletePerformances: incompletePerformances.length,
      albumFallbackPerformances: albumFallbackPerformances.length,
      uncertainLines: uncertainLines.length,
      duplicateCandidates: duplicateCandidates.length,
      pendingReview: catalog.performanceSetlists.filter((row) => row.pending_review === 1).length,
    },
    songsWithoutVideo,
    incompletePerformances,
    albumFallbackPerformances,
    listsWithoutAnnouncement: catalog.songLists
      .filter((row) => row.source === 'vocadb' && row.announced_at === null)
      .map((row) => ({ id: row.id, name: row.name })),
    uncertainLines: {
      count: uncertainLines.length,
      samples: uncertainLines.slice(0, REPORT_SAMPLE).map((line) => ({
        songListId: line.songListId,
        position: line.position,
        notes: line.notes,
        performanceIds: line.performanceIds,
        reasons: line.reasons,
      })),
    },
    mismatchedShows: review.shows.map((row) => {
      const performance = performances.get(row.performanceId)
      return {
        ...row,
        name: performance?.name ?? String(row.performanceId),
        ...(performance === undefined ? {} : localizedPerformanceOf(performance)),
      }
    }),
    duplicateCandidates,
    medleyQuarantine: catalog.medleyQuarantine.map((row) => ({
      songListId: row.song_list_id,
      position: row.position,
      listedSongId: row.listed_song_id,
      reason: row.reason,
    })),
    pendingReview: catalog.performanceSetlists
      .filter((row) => row.pending_review === 1)
      .map((row) => {
        const performance = performances.get(row.performance_id)
        return {
          performanceId: row.performance_id,
          name: performance?.name ?? String(row.performance_id),
          ...(performance === undefined ? {} : localizedPerformanceOf(performance)),
          status: row.status,
          resolution: row.resolution,
        }
      }),
    note: '缺失数据不会补造：songsWithoutVideo 只列 VocaDB 曲目，播放量快照为空时不估算。',
  })

  const diffReport = buildSetlistDiffReport(catalog, merges)
  const pairPayload = (pair: (typeof diffReport.editions)[number]): Record<string, unknown> => {
    const differences = pairDifferences(catalog, pair)
    return {
      ...pair,
      onlyLeft: differences.onlyLeft.map((id) => ({ id, ...songNamesOf(id) })),
      onlyRight: differences.onlyRight.map((id) => ({ id, ...songNamesOf(id) })),
    }
  }
  writeJson(root, path.join(API_DIRECTORY, 'reports', 'setlist-differences.json'), {
    generatedAt,
    catalogVersion: version,
    summary: diffReport.summary,
    pairCount: diffReport.pairCount,
    mergedPairCount: diffReport.mergedPairCount,
    editions: diffReport.editions.map(pairPayload),
    adjacentEditions: diffReport.adjacentEditions.map(pairPayload),
    note: '同一系列年度的歌单两两对比，分级见 summary；相邻系列年度只作参考。',
  })

  const rankFile: ApiRankFile = {
    generatedAt,
    catalogVersion: version,
    songs: rankSongs,
    producers: producerRows.map((row) => ({
      id: row.id,
      name: row.name,
      roles: row.roles,
      songCount: row.songCount,
    })),
    series: seriesRows.map((row) => ({
      id: row.id,
      name: row.name,
      nameEn: row.nameEn,
      nameZh: row.nameZh,
      performanceCount: row.performanceCount,
      showCount: row.showCount,
    })),
    characters: characterOptions,
    yearFrom: years[0] ?? null,
    yearTo: years.at(-1) ?? null,
  }
  writeJson(root, path.join(SERVER_ASSET_DIRECTORY, 'rank.json'), rankFile)
  writeJson(root, path.join(SERVER_ASSET_DIRECTORY, 'setlists.json'), { performances: setlistIndex })

  // Compact per-演出 rows for the dynamic timeline endpoint: the Worker rebuilds an equivalent
  // catalog from this file and runs the page's own `buildTimeline`, so filters stay available
  // without bundling the SQLite catalog.
  writeJson(root, path.join(SERVER_ASSET_DIRECTORY, 'timeline.json'), buildTimelineAsset({
    catalog,
    generatedAt,
    catalogVersion: version,
    nameZhOf: (songId) => titlesZh[String(songId)]?.title ?? null,
    performanceNamesOf: localizedPerformanceOf,
    seriesNamesOf: (name) => localizedNameFields(seriesNamesOf(name)),
    characters: readJsonFile(root, path.join('data', 'characters.json')),
    variants: readJsonFile(root, path.join('data', 'song-variants.json')),
    places: {
      zh: readJsonFile(root, path.join('data', 'place-names.zh-CN.json')),
      en: readJsonFile(root, path.join('data', 'place-names.en.json')),
    },
  }))

  console.log(
    `Wrote ${apiDirectory}: ${canonicalSongs.length} songs, ${tourRows.length} tours, ` +
      `${catalog.performances.length} performances, ${producerRows.length} producers, ${cityRows.length} cities`,
  )
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  buildApiFiles()
}
