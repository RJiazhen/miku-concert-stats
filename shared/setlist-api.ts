/**
 * Trimmed setlist access for `GET /api/v1/setlist`.
 *
 * The per-performance files under `/api/v1/performances/{id}.json` are static assets, so they
 * cannot react to query parameters. This module backs a dynamic endpoint that reads one compact
 * bundled index and returns only what the caller asked for: one show instead of all of them,
 * a bounded song count, and an optional plain-object shape.
 */

/** Order of the tuple fields returned by default, so callers can document them once. */
export const SETLIST_ITEM_FIELDS = ['position', 'name', 'nameZh', 'notes'] as const

/** One song row: `[position, name, nameZh, notes]`. */
export type ApiSetlistItemTuple = [number, string, string | null, string | null]

/** One show with its recorded songs. */
export type ApiSetlistShow = {
  key: string
  label: string
  date: string | null
  items: ApiSetlistItemTuple[]
}

/** One performance and every recorded 場次 of it. */
export type ApiSetlistPerformance = {
  id: number
  name: string
  nameEn: string | null
  nameZh: string | null
  venue: string
  startDate: string | null
  endDate: string | null
  /** Site page for this performance, e.g. `/tours/magical-mirai-2024#p-7215`. */
  url: string
  shows: ApiSetlistShow[]
}

/** Bundled asset shape written by `build-api`. */
export type ApiSetlistFile = { performances: ApiSetlistPerformance[] }

/** How one song row is rendered; `tuple` is the compact default. */
export type SetlistItemFormat = 'tuple' | 'object'

/** One show row in the response; `items` is absent unless the caller asked for that show. */
export type ApiSetlistShowResponse = {
  key: string
  label: string
  date: string | null
  itemCount: number
  /** True when `limit` cut the song list short. */
  truncated?: boolean
  items?: unknown[]
}

/** Options the route resolves from the query string. */
export type SetlistQuery = {
  /** Show key, or `all` to include every show's songs; absent returns labels only. */
  show?: string
  /** Largest number of songs kept per returned show. */
  limit: number
  format: SetlistItemFormat
  /** Whether the wiki note travels with each song. */
  includeNotes: boolean
  /**
   * Sections the caller asked for; `null` keeps every section.
   *
   * `performance` is the 演出 summary, `shows` the 場次 rows. An agent that already knows which
   * 演出 it asked for can leave the summary out and read less.
   */
  include?: string[] | null
}

/** Body returned by `GET /api/v1/setlist`. */
export type ApiSetlistResponse = {
  performanceId: number
  /** The 演出 summary; absent when the `performance` section was left out. */
  performance?: Omit<ApiSetlistPerformance, 'shows' | 'id'>
  /** Number of 場次 of the 演出; absent together with the `shows` section. */
  showsTotal?: number
  itemFields: readonly string[]
  /** The 場次 rows; absent when the `shows` section was left out. */
  shows?: ApiSetlistShowResponse[]
}

/** Returns true when a generated show row looks usable. */
const isShow = (value: unknown): value is ApiSetlistShow => {
  if (value === null || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return typeof row.key === 'string' && typeof row.label === 'string' && Array.isArray(row.items)
}

/** Parses one generated performance row, dropping anything malformed. */
const parsePerformance = (value: unknown): ApiSetlistPerformance | null => {
  if (value === null || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (typeof row.id !== 'number' || typeof row.name !== 'string') return null
  if (!Array.isArray(row.shows)) return null
  const shows: ApiSetlistShow[] = []
  for (const show of row.shows) {
    if (!isShow(show)) continue
    const items: ApiSetlistItemTuple[] = []
    for (const item of show.items) {
      if (!Array.isArray(item) || item.length < 2) continue
      const [position, name, nameZh, notes] = item as unknown[]
      if (typeof position !== 'number' || typeof name !== 'string') continue
      items.push([position, name, typeof nameZh === 'string' ? nameZh : null, typeof notes === 'string' ? notes : null])
    }
    shows.push({
      key: show.key,
      label: show.label,
      date: typeof show.date === 'string' ? show.date : null,
      items,
    })
  }
  return {
    id: row.id,
    name: row.name,
    nameEn: typeof row.nameEn === 'string' ? row.nameEn : null,
    nameZh: typeof row.nameZh === 'string' ? row.nameZh : null,
    venue: typeof row.venue === 'string' ? row.venue : '',
    startDate: typeof row.startDate === 'string' ? row.startDate : null,
    endDate: typeof row.endDate === 'string' ? row.endDate : null,
    url: typeof row.url === 'string' ? row.url : '',
    shows,
  }
}

/** Parses the bundled setlist payload, failing closed when the build output is malformed. */
export const parseSetlistFile = (payload: unknown): ApiSetlistPerformance[] => {
  if (payload === null || typeof payload !== 'object') return []
  const list = (payload as { performances?: unknown }).performances
  if (!Array.isArray(list)) return []
  const rows: ApiSetlistPerformance[] = []
  for (const entry of list) {
    const row = parsePerformance(entry)
    if (row !== null) rows.push(row)
  }
  return rows
}

/** Renders one song row in the requested shape. */
const renderItem = (item: ApiSetlistItemTuple, format: SetlistItemFormat, includeNotes: boolean): unknown => {
  const [position, name, nameZh, notes] = item
  if (format === 'tuple') return includeNotes ? [position, name, nameZh, notes] : [position, name, nameZh]
  return includeNotes
    ? { position, name, nameZh, notes }
    : { position, name, nameZh }
}

/** Returns the show keys a caller asked for; `undefined` means "labels only". */
export const selectedShowKeys = (performance: ApiSetlistPerformance, show: string | undefined): string[] => {
  if (show === undefined) return []
  if (show === 'all') return performance.shows.map((row) => row.key)
  return performance.shows.some((row) => row.key === show) ? [show] : []
}

/**
 * Builds the response body for one performance.
 * Without `show`, the response lists every 場次 but no songs — the cheapest way for a caller
 * to learn how many performances exist before fetching one.
 *
 * `include` names the sections the caller wants. A section left out is absent from the body
 * instead of being emptied, so a caller can tell "not asked for" from "nothing there".
 */
export const trimSetlist = (
  performance: ApiSetlistPerformance,
  query: SetlistQuery,
): ApiSetlistResponse => {
  const wanted = new Set(selectedShowKeys(performance, query.show))
  const sections = query.include ?? null
  const keeps = (section: string): boolean => sections === null || sections.includes(section)
  const body: ApiSetlistResponse = {
    performanceId: performance.id,
    itemFields: query.includeNotes
      ? SETLIST_ITEM_FIELDS
      : SETLIST_ITEM_FIELDS.filter((field) => field !== 'notes'),
  }
  if (keeps('performance')) {
    body.performance = {
      name: performance.name,
      nameEn: performance.nameEn,
      nameZh: performance.nameZh,
      venue: performance.venue,
      startDate: performance.startDate,
      endDate: performance.endDate,
      url: performance.url,
    }
  }
  if (!keeps('shows')) return body
  body.showsTotal = performance.shows.length
  body.shows = performance.shows.map((show) => {
    const itemCount = show.items.length
    if (!wanted.has(show.key)) return { key: show.key, label: show.label, date: show.date, itemCount }
    return {
      key: show.key,
      label: show.label,
      date: show.date,
      itemCount,
      truncated: itemCount > query.limit,
      items: show.items
        .slice(0, query.limit)
        .map((item) => renderItem(item, query.format, query.includeNotes)),
    }
  })
  return body
}
