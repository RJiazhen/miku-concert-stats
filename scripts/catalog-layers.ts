/**
 * Catalog layer order.
 *
 * The catalog is built from two kinds of layers:
 *
 * - **committed increments** under `data/increments/`: VocaDB snapshots and the hand
 *   corrections that go with them;
 * - **derived layers** rendered from the JSON sources while the catalog is built, so no
 *   derived SQL has to be committed and can never go stale.
 *
 * Every layer owns a numeric slot, and the slots decide the run order. The derived
 * setlist layer sits in slot `0010`, between the wiki songs (`0009`) and the hand
 * corrections (`0011`): the curated setlists cite songs that `0009` inserts, and the
 * corrections in `0011` still have to land on the derived rows. The derived tour
 * programme layer sits in slot `0015`, after every committed increment, because it
 * overlays the rows the setlist layer produced.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { loadCatalog } from '../shared/catalog.ts'
import type { Catalog, SqlRow } from '../shared/types.ts'
import { derivePerformanceSetlistsSql } from './derive-performance-setlists.ts'
import { deriveTourProgrammesSql } from './derive-tour-programmes.ts'

/** Repository root, whether this file is run from tsx or compiled output. */
export const repoRoot = (): string =>
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Name of the derived 演出-layer setlist layer. */
export const SETLISTS_LAYER = '0010-performance-setlists'

/** Name of the derived tour programme layer. */
export const TOUR_PROGRAMMES_LAYER = '0015-tour-programmes'

/** One catalog layer: a committed increment file or a derived JSON layer. */
type CatalogLayer = {
  /** Layer name; a committed layer uses its increment file name. */
  name: string
  /** Increment file the layer reads, when it is a committed layer. */
  file?: string
  /** Renders the layer's SQL from the JSON sources, when it is a derived layer. */
  derive?: (catalog: Catalog, root: string) => string
}

/** Numeric slot of a layer name; `0001-vocadb-catalog.sql` is slot 1. */
const slotOf = (name: string): number => {
  const slot = Number.parseInt(name, 10)
  if (!Number.isInteger(slot)) throw new Error(`Catalog layer ${name} has no numeric slot`)
  return slot
}

/** Committed increment file names, in file-name order. */
const committedLayers = (root: string): string[] => {
  const directory = path.join(root, 'data', 'increments')
  try {
    return readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()
  } catch (error) {
    const missing = error instanceof Error && 'code' in error && error.code === 'ENOENT'
    if (!missing) throw error
    return []
  }
}

/**
 * The derived layers, each rendered from the JSON sources.
 * Built on demand: the layer list reads the derivation functions, which import this
 * module back, so the references must not be captured while the modules initialize.
 */
const derivedLayers = (): CatalogLayer[] => [
  { name: SETLISTS_LAYER, derive: derivePerformanceSetlistsSql },
  { name: TOUR_PROGRAMMES_LAYER, derive: deriveTourProgrammesSql },
]

/**
 * Run order of the catalog layers: committed increments and derived JSON layers, by slot.
 * Two layers in one slot would fight over the same rows, so that is an error.
 */
export const catalogLayerOrder = (root: string): CatalogLayer[] => {
  const layers: CatalogLayer[] = [
    ...committedLayers(root).map((file): CatalogLayer => ({ name: file, file })),
    ...derivedLayers(),
  ]
  layers.sort((left, right) => slotOf(left.name) - slotOf(right.name) || left.name.localeCompare(right.name))
  for (let index = 1; index < layers.length; index += 1) {
    const previous = layers[index - 1]!
    const current = layers[index]!
    if (slotOf(previous.name) === slotOf(current.name)) {
      throw new Error(`Duplicate catalog layer slot: ${previous.name} and ${current.name}`)
    }
  }
  return layers
}

/** Catalog rows as plain objects, read from an open database. */
export const catalogFrom = (db: Database.Database): Catalog =>
  loadCatalog({
    /** Runs one read-only query against the in-memory catalog. */
    all: (sql: string) => db.prepare(sql).all() as SqlRow[],
  })

/** Reads the schema and every committed increment into an open database. */
const applyCommitted = (db: Database.Database, root: string, skip: readonly string[]): void => {
  db.exec(readFileSync(path.join(root, 'data', 'schema.sql'), 'utf8'))
  for (const file of committedLayers(root)) {
    if (skip.includes(file)) continue
    db.exec(readFileSync(path.join(root, 'data', 'increments', file), 'utf8'))
  }
}

/**
 * Builds the catalog rows the derived layers read.
 *
 * The derived setlists are rendered against the fully corrected catalog: the hand
 * corrections change song ids and dates the derivation reads, so they have to be in
 * place before the derivation runs. The tour programme layer then reads the rendered
 * setlists.
 */
export const referenceCatalog = (root: string, skip: readonly string[] = []): Catalog => {
  const db = new Database(':memory:')
  try {
    applyCommitted(db, root, skip)
    return catalogFrom(db)
  } finally {
    db.close()
  }
}

/** Rendered SQL of the derived layers, cached per process so one build derives once. */
type DerivedSql = { setlists: string; tourProgrammes: string }

const derivedCache = new Map<string, DerivedSql>()

/**
 * Renders both derived layers from the committed increments.
 * The result is cached per root and skip list, so repeated catalog builds in one
 * process derive the JSON only once.
 */
const derivedSql = (root: string, skip: readonly string[]): DerivedSql => {
  const key = `${root}|${[...skip].sort().join(',')}`
  const cached = derivedCache.get(key)
  if (cached !== undefined) return cached
  const db = new Database(':memory:')
  try {
    applyCommitted(db, root, skip)
    const setlists = derivePerformanceSetlistsSql(catalogFrom(db), root)
    db.exec(setlists)
    const tourProgrammes = deriveTourProgrammesSql(catalogFrom(db), root)
    const value: DerivedSql = { setlists, tourProgrammes }
    derivedCache.set(key, value)
    return value
  } finally {
    db.close()
  }
}

/**
 * Applies schema.sql and every catalog layer in run order.
 * `skip` leaves named layers out, so a generator can read the catalog before its own output.
 */
export const applyCatalogLayers = (
  db: Database.Database,
  root: string,
  skip: readonly string[] = [],
): void => {
  db.exec(readFileSync(path.join(root, 'data', 'schema.sql'), 'utf8'))
  let derived: DerivedSql | null = null
  for (const layer of catalogLayerOrder(root)) {
    if (skip.includes(layer.name)) continue
    if (layer.derive === undefined) {
      db.exec(readFileSync(path.join(root, 'data', 'increments', layer.file!), 'utf8'))
      continue
    }
    derived ??= derivedSql(root, skip)
    db.exec(layer.name === SETLISTS_LAYER ? derived.setlists : derived.tourProgrammes)
  }
}
