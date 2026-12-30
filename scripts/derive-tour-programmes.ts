/**
 * Derives tour programme SQL from data/tour-programmes.json and overlays
 * performance_show_setlist_* rows for covered shows from when_show_keys.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { referenceCatalog, repoRoot } from './catalog-layers.ts'
import {
  parseWhenShowKeys,
  resolveShowItems,
  type TourProgramme,
  type TourProgrammeAlt,
  type TourProgrammeShow,
  type TourProgrammeSlot,
} from '../shared/tour-programme.ts'
import { chunkInserts } from './sql/emit.ts'
import type { Catalog } from '../shared/types.ts'

const SOURCE = path.join('data', 'tour-programmes.json')

/** JSON shape of one alt in data/tour-programmes.json. */
type JsonAlt = {
  songId?: number | null
  medleyId?: number | null
  whenDisplay?: string | null
  whenShowKeys?: string[]
  notes?: string | null
}

/** JSON shape of one slot. */
type JsonSlot = {
  position: number
  alts: JsonAlt[]
}

/** JSON shape of one show. */
type JsonShow = {
  showKey: string
  performanceId: number
  date?: string | null
  half?: 'day' | 'night' | null
  shortName: string
}

/** JSON shape of one tour entry. */
type JsonTour = {
  sourceUrl?: string | null
  accessedAt?: string | null
  confidence: string
  note?: string | null
  shows: JsonShow[]
  slots: JsonSlot[]
}

/** Root file shape. */
type JsonRoot = {
  version: number
  tours: Record<string, JsonTour>
}

/** Reads the curation file; missing file yields an empty tour map. */
const readProgrammes = (root: string): JsonRoot => {
  try {
    return JSON.parse(readFileSync(path.join(root, SOURCE), 'utf8')) as JsonRoot
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return { version: 1, tours: {} }
    }
    throw error
  }
}

/** Converts one JSON alt into the in-memory programme alt. */
const parseAlt = (raw: JsonAlt): TourProgrammeAlt => ({
  songId: raw.songId ?? null,
  medleyId: raw.medleyId ?? null,
  whenDisplay: raw.whenDisplay ?? null,
  whenShowKeys: raw.whenShowKeys ?? [],
  notes: raw.notes ?? null,
})

/** Converts the JSON file into TourProgramme values. */
const parseProgrammes = (rootJson: JsonRoot): TourProgramme[] =>
  Object.entries(rootJson.tours).map(([tourId, tour]) => ({
    tourId,
    sourceUrl: tour.sourceUrl ?? null,
    accessedAt: tour.accessedAt ?? null,
    confidence: tour.confidence,
    note: tour.note ?? null,
    shows: tour.shows.map(
      (show): TourProgrammeShow => ({
        showKey: show.showKey,
        performanceId: show.performanceId,
        date: show.date ?? null,
        half: show.half ?? null,
        shortName: show.shortName,
      }),
    ),
    slots: tour.slots.map(
      (slot): TourProgrammeSlot => ({
        position: slot.position,
        alts: slot.alts.map(parseAlt),
      }),
    ),
  }))

/** Builds an in-memory catalog so song ids in the programme can be checked. */
const readCatalog = (root: string) => referenceCatalog(root)

/**
 * Validates that every song_id in the programmes exists in the catalog.
 * Throws on the first missing id.
 */
const validateSongIds = (programmes: readonly TourProgramme[], songIds: ReadonlySet<number>): void => {
  for (const programme of programmes) {
    for (const slot of programme.slots) {
      for (const alt of slot.alts) {
        if (alt.songId !== null && !songIds.has(alt.songId)) {
          throw new Error(`tour ${programme.tourId}: unknown song_id ${alt.songId}`)
        }
      }
    }
  }
}

/** Renders tour_* INSERT statements. */
const renderTourTables = (programmes: readonly TourProgramme[]): string => {
  const parts: string[] = [
    '-- Tour-level programmes, generated from data/tour-programmes.json while the catalog is',
    '-- built. Nothing derived is committed, so this SQL never goes stale.',
    'DELETE FROM tour_setlist_alts;',
    'DELETE FROM tour_shows;',
    'DELETE FROM tour_setlists;',
  ]
  const append = (sql: string): void => {
    if (sql) parts.push(sql)
  }
  append(
    chunkInserts(
      'tour_setlists',
      ['tour_id', 'source_url', 'accessed_at', 'confidence', 'note'],
      programmes.map((programme) => [
        programme.tourId,
        programme.sourceUrl,
        programme.accessedAt,
        programme.confidence,
        programme.note,
      ]),
    ),
  )
  append(
    chunkInserts(
      'tour_shows',
      ['tour_id', 'show_key', 'performance_id', 'date', 'half', 'short_name'],
      programmes.flatMap((programme) =>
        programme.shows.map((show) => [
          programme.tourId,
          show.showKey,
          show.performanceId,
          show.date,
          show.half,
          show.shortName,
        ]),
      ),
    ),
  )
  append(
    chunkInserts(
      'tour_setlist_alts',
      [
        'tour_id',
        'position',
        'alt_index',
        'song_id',
        'medley_id',
        'when_display',
        'when_show_keys',
        'notes',
      ],
      programmes.flatMap((programme) =>
        programme.slots.flatMap((slot) =>
          slot.alts.map((alt, altIndex) => [
            programme.tourId,
            slot.position,
            altIndex,
            alt.songId,
            alt.medleyId,
            alt.whenDisplay,
            JSON.stringify(alt.whenShowKeys),
            alt.notes,
          ]),
        ),
      ),
    ),
  )
  return `${parts.join('\n')}\n`
}

/**
 * Renders DELETE+INSERT overlays for performance_show_setlist_* covered by programmes.
 * Keeps other performances untouched (OR-free deletes scoped by show_key lists).
 */
const renderShowOverlay = (programmes: readonly TourProgramme[]): string => {
  const parts: string[] = [
    '-- Overlay performance_show_setlist_* from tour programmes (when_show_keys).',
  ]
  for (const programme of programmes) {
    for (const show of programme.shows) {
      const items = resolveShowItems(programme, show.showKey)
      parts.push(
        `DELETE FROM performance_show_setlist_items WHERE performance_id = ${show.performanceId} AND show_key = '${show.showKey.replaceAll("'", "''")}';`,
      )
      parts.push(
        `DELETE FROM performance_show_setlists WHERE performance_id = ${show.performanceId} AND show_key = '${show.showKey.replaceAll("'", "''")}';`,
      )
      parts.push(
        chunkInserts(
          'performance_show_setlists',
          ['performance_id', 'show_key', 'date', 'half', 'item_count', 'omitted_count', 'uncertain', 'reasons'],
          [
            [
              show.performanceId,
              show.showKey,
              show.date,
              show.half,
              items.length,
              0,
              0,
              '[]',
            ],
          ],
        ),
      )
      parts.push(
        chunkInserts(
          'performance_show_setlist_items',
          [
            'performance_id',
            'show_key',
            'position',
            'source_position',
            'song_id',
            'medley_id',
            'evidence',
            'notes',
            'encore',
          ],
          items.map((item) => [
            item.performance_id,
            item.show_key,
            item.position,
            item.source_position,
            item.song_id,
            item.medley_id,
            item.evidence,
            item.notes,
            item.encore,
          ]),
        ),
      )
    }
  }
  return parts.filter(Boolean).join('\n') + '\n'
}

/**
 * Renders the derived tour programme layer.
 * The catalog build calls this while it applies the layer, so the SQL never has to be committed.
 */
export const deriveTourProgrammesSql = (catalog: Catalog, root = repoRoot()): string => {
  const programmes = parseProgrammes(readProgrammes(root))
  validateSongIds(programmes, new Set(catalog.songs.map((song) => song.id)))
  // Touch parseWhenShowKeys so empty keys stay valid JSON in round-trips.
  for (const programme of programmes) {
    for (const slot of programme.slots) {
      for (const alt of slot.alts) {
        parseWhenShowKeys(JSON.stringify(alt.whenShowKeys))
      }
    }
  }
  return `${renderTourTables(programmes)}\n${renderShowOverlay(programmes)}`
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename
if (isDirectRun) {
  const root = repoRoot()
  const programmes = parseProgrammes(readProgrammes(root))
  const sql = deriveTourProgrammesSql(readCatalog(root), root)
  if (process.argv.includes('--sql')) {
    process.stdout.write(sql)
  } else {
    console.log(`${programmes.length} tour programme(s) derived from ${SOURCE}.`)
    console.log('The tour programme layer is derived while the catalog is built; no SQL file is committed.')
  }
}
