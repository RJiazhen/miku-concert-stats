import { readFileSync } from 'node:fs'
import path from 'node:path'
import { referenceCatalog, repoRoot } from './catalog-layers.ts'
import { reviewRotations } from '../shared/rotation.ts'
import {
  buildPerformanceSetlists,
  parsePerformanceSetlistCuration,
  validateCurationAgainstCatalog,
  type PerformanceSetlistBuild,
  type PerformanceSetlistCurationIndex,
} from '../shared/performance-setlists.ts'
import { chunkInserts, sqlLiteral } from './sql/emit.ts'
import type { Catalog } from '../shared/types.ts'

const CURATION = path.join('data', 'performance-setlists.json')

/** Reads the hand-checked curation file, treating a missing file as empty. */
const readCuration = (root: string): unknown => {
  try {
    return JSON.parse(readFileSync(path.join(root, CURATION), 'utf8'))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return { version: 1, performances: {}, lists: {} }
    }
    throw error
  }
}

/** Renders the derivation as one replaceable layer. */
export const renderPerformanceSetlists = (build: PerformanceSetlistBuild): string => {
  const parts: string[] = [
    '-- Derived 演出-layer setlists, generated from data/performance-setlists.json while the',
    '-- catalog is built. Nothing derived is committed, so this SQL never goes stale.',
    '-- Source: data/increments/0001-vocadb-catalog.sql, 0004-album-setlists.sql,',
    '--         and data/performance-setlists.json (hand-checked sources and corrections).',
    'DELETE FROM medley_songs;',
    'DELETE FROM medleys;',
    'DELETE FROM performance_show_setlist_items;',
    'DELETE FROM performance_show_setlists;',
    'DELETE FROM performance_setlists;',
    'DELETE FROM performance_setlist_sources;',
    'DELETE FROM performance_status;',
  ]
  const append = (sql: string): void => {
    if (sql) parts.push(sql)
  }
  append(
    chunkInserts(
      'performance_setlists',
      [
        'performance_id',
        'source_list_id',
        'source_kind',
        'change',
        'status',
        'resolution',
        'source_row_count',
        'day_night_dates',
        'no_show_dates',
        'single_show_dates',
        'conflict',
        'pending_review',
        'note',
        'page_note',
      ],
      build.setlists.map((row) => [
        row.performance_id,
        row.source_list_id,
        row.source_kind,
        row.change,
        row.status,
        row.resolution,
        row.source_row_count,
        row.day_night_dates,
        row.no_show_dates,
        row.single_show_dates,
        row.conflict,
        row.pending_review,
        row.note,
        row.page_note,
      ]),
    ),
  )
  append(
    chunkInserts(
      'performance_setlist_sources',
      ['performance_id', 'url', 'title', 'accessed_at', 'confidence', 'note', 'conflict'],
      build.sources.map((row) => [
        row.performance_id,
        row.url,
        row.title,
        row.accessed_at,
        row.confidence,
        row.note,
        row.conflict,
      ]),
    ),
  )
  append(
    chunkInserts(
      'performance_show_setlists',
      ['performance_id', 'show_key', 'date', 'half', 'item_count', 'omitted_count', 'uncertain', 'reasons'],
      build.shows.map((row) => [
        row.performance_id,
        row.show_key,
        row.date,
        row.half,
        row.item_count,
        row.omitted_count,
        row.uncertain,
        row.reasons,
      ]),
    ),
  )
  for (const row of build.shows) {
    if (row.programme_id) {
      append(`UPDATE performance_show_setlists SET programme_id = ${sqlLiteral(row.programme_id)} WHERE show_key = ${sqlLiteral(row.show_key)};`)
    }
  }
  append(
    chunkInserts(
      'performance_show_setlist_items',
      ['performance_id', 'show_key', 'position', 'source_position', 'song_id', 'medley_id', 'evidence', 'notes', 'encore'],
      build.items.map((row) => [
        row.performance_id,
        row.show_key,
        row.position,
        row.source_position,
        row.song_id,
        row.medley_id,
        row.evidence,
        row.notes,
        row.encore,
      ]),
    ),
  )
  // Keep the sparse performance credits separate from unannotated inserts.
  for (const row of build.items) {
    if (row.medleyPart !== undefined) {
      append(
        `UPDATE performance_show_setlist_items SET medley_part = ${sqlLiteral(JSON.stringify(row.medleyPart))} ` +
        `WHERE performance_id = ${row.performance_id} AND show_key = ${sqlLiteral(row.show_key)} AND position = ${row.position};`,
      )
    }
    if (row.liveVocals === undefined) continue
    append(
      `UPDATE performance_show_setlist_items SET live_vocals = ${sqlLiteral(JSON.stringify(row.liveVocals))} ` +
      `WHERE performance_id = ${row.performance_id} AND show_key = ${sqlLiteral(row.show_key)} AND position = ${row.position};`,
    )
  }
  append(
    chunkInserts(
      'medleys',
      ['id', 'name', 'note', 'source_url'],
      build.medleys.map((row) => [row.id, row.name, row.note, row.source_url]),
    ),
  )
  append(
    chunkInserts(
      'medley_songs',
      ['medley_id', 'position', 'song_id'],
      build.medleySongs.map((row) => [row.medley_id, row.position, row.song_id]),
    ),
  )
  append(
    chunkInserts(
      'performance_status',
      ['performance_id', 'status', 'note', 'source_url', 'accessed_at'],
      build.statuses.map((row) => [row.performance_id, row.status, row.note, row.source_url, row.accessed_at]),
    ),
  )
  parts.push('')
  return parts.join('\n')
}

/** Derives the tables from the catalog rows and the curation file. */
export const derivePerformanceSetlists = (
  catalog: Catalog,
  root = repoRoot(),
): { sql: string; build: PerformanceSetlistBuild } => {
  const review = reviewRotations(catalog)
  const curation: PerformanceSetlistCurationIndex = parsePerformanceSetlistCuration(readCuration(root))
  validateCurationAgainstCatalog(curation, catalog, review)
  const build = buildPerformanceSetlists(catalog, review, curation)
  return { sql: renderPerformanceSetlists(build), build }
}

/**
 * Renders the derived setlist layer from the catalog rows read so far.
 * The catalog build calls this while it applies the layer, so the SQL never has to be committed.
 */
export const derivePerformanceSetlistsSql = (catalog: Catalog, root = repoRoot()): string =>
  derivePerformanceSetlists(catalog, root).sql

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename
if (isDirectRun) {
  const root = repoRoot()
  const { sql, build } = derivePerformanceSetlists(referenceCatalog(root), root)
  if (process.argv.includes('--sql')) {
    process.stdout.write(sql)
    process.exit(0)
  }
  console.log(
    `${build.stats.performances} performances, ${build.stats.shows} shows, ${build.stats.items} items, ` +
      `${build.stats.omittedRows} omitted rows, ${build.stats.pendingReview} pending review, ${build.stats.conflicts} conflicts`,
  )
  console.log('The setlist layer is derived while the catalog is built; no SQL file is committed.')
  if (process.argv.includes('--check')) {
    console.log('data/performance-setlists.json derives cleanly.')
  }
}
