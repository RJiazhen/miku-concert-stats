/**
 * Hand registry of tours and which catalog 演出 belong to each.
 *
 * `data/tours.json` is the source. Tours are not a VocaDB entity and are not
 * written into catalog SQL. Every 演出 belongs to exactly one tour; a one-off
 * event is a tour of a single show. The homepage banner resolves posters as
 * 演出 → tour → `data/tour-posters.json`.
 */

/** Version of the JSON layout. */
const FILE_VERSION = 1

/** Stable slug: lowercase letters, digits, and single hyphens. */
const TOUR_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Planned calendar span for a cancelled (or otherwise undated) tour.
 * Prefer `YYYY-MM-DD`; year-only `YYYY` is allowed when the precise day is unknown.
 */
const ORIGINAL_DATE = /^\d{4}(-\d{2}-\d{2})?$/

/** One official tour and the 演出 that belong to it. */
export type Tour = {
  id: string
  name: string
  seriesId: number
  /** Official page for the whole tour, or null when the catalog stores none. */
  sourceUrl: string | null
  performanceIds: readonly number[]
  /**
   * Earliest planned stop date when catalog stops store no `start_date`
   * (typically a fully cancelled tour). `YYYY-MM-DD` or year-only `YYYY`.
   */
  originalFirstDate?: string
  /**
   * Latest planned stop date when catalog stops store no `start_date`.
   * `YYYY-MM-DD` or year-only `YYYY`; omit when it matches `originalFirstDate`.
   */
  originalLastDate?: string
  note?: string
}

/** Parsed `data/tours.json`. */
export type TourIndex = {
  version: typeof FILE_VERSION
  checkedAt: string
  tours: readonly Tour[]
  /** Tour id to its row. */
  byId: ReadonlyMap<string, Tour>
  /** Performance id to the one tour it belongs to. */
  byPerformanceId: ReadonlyMap<number, Tour>
}

/** Reads a non-empty string field. */
const requiredText = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be text`)
  return value
}

/** Reads one tour object. */
const parseTour = (value: unknown): Tour => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Tour entry must be an object')
  }
  const record = value as Record<string, unknown>
  const id = requiredText(record.id, 'Tour id')
  if (!TOUR_ID.test(id)) throw new Error(`Tour id ${id} must be a lowercase slug`)
  const name = requiredText(record.name, `Tour ${id} name`)
  if (typeof record.seriesId !== 'number' || !Number.isInteger(record.seriesId)) {
    throw new Error(`Tour ${id} seriesId must be an integer`)
  }
  if (record.sourceUrl !== null && typeof record.sourceUrl !== 'string') {
    throw new Error(`Tour ${id} sourceUrl must be a string or null`)
  }
  if (typeof record.sourceUrl === 'string' && record.sourceUrl.trim() === '') {
    throw new Error(`Tour ${id} sourceUrl must not be blank`)
  }
  if (!Array.isArray(record.performanceIds) || record.performanceIds.length === 0) {
    throw new Error(`Tour ${id} needs at least one performance`)
  }
  const performanceIds: number[] = []
  for (const performanceId of record.performanceIds) {
    if (typeof performanceId !== 'number' || !Number.isInteger(performanceId)) {
      throw new Error(`Tour ${id} has a performance id that is not an integer`)
    }
    if (performanceIds.includes(performanceId)) {
      throw new Error(`Tour ${id} lists performance ${performanceId} twice`)
    }
    performanceIds.push(performanceId)
  }
  const tour: Tour = {
    id,
    name,
    seriesId: record.seriesId,
    sourceUrl: record.sourceUrl,
    performanceIds,
  }
  if (record.originalFirstDate !== undefined) {
    const first = requiredText(record.originalFirstDate, `Tour ${id} originalFirstDate`)
    if (!ORIGINAL_DATE.test(first)) {
      throw new Error(`Tour ${id} originalFirstDate must be YYYY or YYYY-MM-DD`)
    }
    tour.originalFirstDate = first
  }
  if (record.originalLastDate !== undefined) {
    if (tour.originalFirstDate === undefined) {
      throw new Error(`Tour ${id} originalLastDate requires originalFirstDate`)
    }
    const last = requiredText(record.originalLastDate, `Tour ${id} originalLastDate`)
    if (!ORIGINAL_DATE.test(last)) {
      throw new Error(`Tour ${id} originalLastDate must be YYYY or YYYY-MM-DD`)
    }
    tour.originalLastDate = last
  }
  if (record.note !== undefined) {
    tour.note = requiredText(record.note, `Tour ${id} note`)
  }
  return tour
}

/**
 * Validates `data/tours.json`.
 * Throws when the version is wrong, a tour id or performance id is repeated,
 * or a tour has no shows.
 */
export const parseTours = (value: unknown): TourIndex => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Tour file must be an object')
  }
  const record = value as Record<string, unknown>
  if (record.version !== FILE_VERSION) throw new Error(`Tour file version must be ${FILE_VERSION}`)
  const checkedAt = requiredText(record.checkedAt, 'Tour file checkedAt')
  if (!Array.isArray(record.tours)) throw new Error('Tour file tours must be an array')
  const tours = record.tours.map(parseTour)
  const byId = new Map<string, Tour>()
  const byPerformanceId = new Map<number, Tour>()
  for (const tour of tours) {
    if (byId.has(tour.id)) throw new Error(`Tour ${tour.id} is listed twice`)
    byId.set(tour.id, tour)
    for (const performanceId of tour.performanceIds) {
      const previous = byPerformanceId.get(performanceId)
      if (previous !== undefined) {
        throw new Error(`Performance ${performanceId} is in both ${previous.id} and ${tour.id}`)
      }
      byPerformanceId.set(performanceId, tour)
    }
  }
  return { version: FILE_VERSION, checkedAt, tours, byId, byPerformanceId }
}

/** The tour a 演出 belongs to, or null when the registry does not list it. */
export const tourForPerformance = (index: TourIndex, performanceId: number): Tour | null =>
  index.byPerformanceId.get(performanceId) ?? null

/** Query key that scopes tour prev/next to the same series. */
export const TOUR_NAV_QUERY = 'nav'

/** Query value for same-series prev/next (set when opening a tour from a series page). */
export const TOUR_NAV_SERIES = 'series'

/** How tour detail prev/next walks neighbors. */
export type TourAdjacentScope = 'all' | 'series'

/** Optional query on a tour detail path. */
export type TourPathOptions = {
  /** When `series`, prev/next stays inside the tour’s series. */
  nav?: 'series'
}

/** Canonical tour detail path, optionally with a series-nav query. */
export const tourPath = (tourId: string, options?: TourPathOptions): string => {
  const base = `/tours/${tourId}`
  if (options?.nav === 'series') return `${base}?${TOUR_NAV_QUERY}=${TOUR_NAV_SERIES}`
  return base
}

/**
 * Reads the tour-nav scope from a route query.
 * Only `nav=series` enables same-series neighbors; everything else is global.
 */
export const tourAdjacentScopeFromQuery = (
  query: Record<string, unknown> | { [key: string]: unknown },
): TourAdjacentScope => {
  const raw = query[TOUR_NAV_QUERY]
  const value = Array.isArray(raw) ? raw[0] : raw
  return value === TOUR_NAV_SERIES ? 'series' : 'all'
}

/** In-page hash for one 演出 stop on a tour page. */
export const tourPerformanceHash = (performanceId: number): string => `p-${performanceId}`

/** Tour detail path scrolled to one stop (`/tours/{id}#p-{performanceId}`). */
export const tourPathForPerformance = (
  tourId: string,
  performanceId: number,
  options?: TourPathOptions,
): string => `${tourPath(tourId, options)}#${tourPerformanceHash(performanceId)}`

/**
 * Resolves a 演出 to its tour deep-link, or null when the registry has no tour.
 */
export const tourPathForPerformanceId = (
  index: TourIndex,
  performanceId: number,
  options?: TourPathOptions,
): string | null => {
  const tour = tourForPerformance(index, performanceId)
  if (tour === null) return null
  return tourPathForPerformance(tour.id, performanceId, options)
}

/** Parses `#p-123` from a location hash; returns null when the hash is not a stop anchor. */
export const performanceIdFromTourHash = (hash: string): number | null => {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  const match = /^p-(\d+)$/.exec(raw)
  if (match === null) return null
  const id = Number(match[1])
  return Number.isInteger(id) ? id : null
}

/** Minimal performance fields used to order tours chronologically. */
export type TourDatePerformance = {
  id: number
  start_date: string | null
}

/** One neighboring tour for prev/next navigation on the detail page. */
export type TourNeighbor = {
  id: string
  name: string
  /** Tour date span (`YYYY-MM-DD` or `first – last`); null when undated. */
  dates: string | null
}

/** Earliest and latest start dates of a tour, or nulls when it has no date. */
const tourDateBounds = (
  tour: Tour,
  byPerformanceId: ReadonlyMap<number, TourDatePerformance>,
): { first: string | null; last: string | null } => {
  let first: string | null = null
  let last: string | null = null
  for (const performanceId of tour.performanceIds) {
    const date = byPerformanceId.get(performanceId)?.start_date
    if (date === null || date === undefined || date === '') continue
    if (first === null || date.localeCompare(first) < 0) first = date
    if (last === null || date.localeCompare(last) > 0) last = date
  }
  if (first !== null) return { first, last }
  if (tour.originalFirstDate === undefined) return { first: null, last: null }
  return { first: tour.originalFirstDate, last: tour.originalLastDate ?? tour.originalFirstDate }
}

/** Formats a tour date span like the `/series` list (`first – last`), or single date. */
const formatTourDates = (bounds: { first: string | null; last: string | null }): string | null => {
  if (bounds.first === null) return null
  if (bounds.last === null || bounds.last === bounds.first) return bounds.first
  return `${bounds.first} – ${bounds.last}`
}

/**
 * Previous and next tours in the same newest-first order as `buildTourOverview`
 * (the `/series` tours list): latest stop date first, undated tours last, then
 * registry name. `previous` walks to the older neighbor, `next` to the newer.
 * `scope: 'series'` limits the walk to the current tour’s series;
 * `scope: 'all'` walks the full registry (default).
 */
export const adjacentTours = (
  index: TourIndex,
  tourId: string,
  performances: readonly TourDatePerformance[],
  scope: TourAdjacentScope = 'all',
): { previous: TourNeighbor | null; next: TourNeighbor | null } => {
  const current = index.byId.get(tourId)
  if (current === undefined) return { previous: null, next: null }

  const byPerformanceId = new Map(performances.map((row) => [row.id, row]))
  const pool =
    scope === 'series'
      ? index.tours.filter((tour) => tour.seriesId === current.seriesId)
      : index.tours
  const ordered = pool
    .map((tour) => {
      const bounds = tourDateBounds(tour, byPerformanceId)
      return {
        id: tour.id,
        name: tour.name,
        last: bounds.last,
        dates: formatTourDates(bounds),
      }
    })
    .sort((left, right) => {
      if (left.last !== right.last) {
        if (left.last === null) return 1
        if (right.last === null) return -1
        return right.last.localeCompare(left.last)
      }
      return left.name.localeCompare(right.name, 'ja')
    })

  const position = ordered.findIndex((tour) => tour.id === tourId)
  if (position < 0) return { previous: null, next: null }

  const previous = position < ordered.length - 1 ? ordered[position + 1]! : null
  const next = position > 0 ? ordered[position - 1]! : null
  return {
    previous:
      previous === null ? null : { id: previous.id, name: previous.name, dates: previous.dates },
    next: next === null ? null : { id: next.id, name: next.name, dates: next.dates },
  }
}
