import { createError, defineEventHandler, getQuery, type H3Event } from 'h3'
import { useStorage } from 'nitropack/runtime'
import {
  parseSetlistFile,
  trimSetlist,
  type ApiSetlistPerformance,
  type ApiSetlistResponse,
  type SetlistItemFormat,
} from '../../../shared/setlist-api.ts'

/** Song rows kept per show when the caller does not pass `limit`. */
const DEFAULT_LIMIT = 100

/** Largest song list one show may return. */
const MAX_LIMIT = 200

/** Parses the required performance id. */
const requiredId = (raw: unknown): number => {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id', message: 'id 必须是演出 id' })
  }
  return Number(raw)
}

/** Reads `show`: a 1-based index, a show key, or `all`. */
const showParameter = (raw: unknown, performance: ApiSetlistPerformance): string | undefined => {
  if (raw === undefined) return undefined
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid show', message: 'show 必须是场次序号、场次 key 或 all' })
  }
  const value = raw.trim()
  if (value === 'all') return 'all'
  if (/^\d+$/.test(value)) {
    const row = performance.shows[Number(value) - 1]
    if (row === undefined) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid show',
        message: `show 超出范围：该演出有 ${performance.shows.length} 个场次`,
      })
    }
    return row.key
  }
  if (!performance.shows.some((row) => row.key === value)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid show', message: 'show 不是该演出的场次 key' })
  }
  return value
}

/** Reads `limit`, bounded to a page a caller can actually consume. */
const limitParameter = (raw: unknown): number => {
  if (raw === undefined) return DEFAULT_LIMIT
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid limit', message: 'limit 必须是正整数' })
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid limit', message: 'limit 必须是正整数' })
  }
  return Math.min(value, MAX_LIMIT)
}

/** Reads `format`; tuples are the compact default. */
const formatParameter = (raw: unknown): SetlistItemFormat => {
  if (raw === undefined) return 'tuple'
  if (raw === 'tuple' || raw === 'object') return raw
  throw createError({ statusCode: 400, statusMessage: 'Invalid format', message: 'format 只能是 tuple 或 object' })
}

/** Reads `notes`; `0` or `false` drops the wiki note from every song row. */
const notesParameter = (raw: unknown): boolean => {
  if (raw === undefined) return true
  const value = String(raw).trim().toLowerCase()
  return value !== '0' && value !== 'false'
}

/** Cached copy of the bundled index, so one request does not re-read the asset per call. */
let setlistsPromise: Promise<ApiSetlistPerformance[]> | null = null

/** Loads and validates `server/assets/api/setlists.json`. */
const loadSetlists = async (): Promise<ApiSetlistPerformance[]> => {
  if (setlistsPromise !== null) return setlistsPromise
  setlistsPromise = (async () => {
    const raw = await useStorage('assets:api').getItem<unknown>('setlists.json')
    if (raw === null || raw === undefined) {
      throw createError({ statusCode: 503, statusMessage: 'API data unavailable', message: 'API 数据不可用' })
    }
    // Nitro may hand back parsed JSON or the raw text depending on the driver.
    return parseSetlistFile(typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw)
  })()
  setlistsPromise = setlistsPromise.catch((error: unknown) => {
    setlistsPromise = null
    throw error
  })
  return setlistsPromise
}

/**
 * `GET /api/v1/setlist?id=&show=&limit=&format=&notes=` — one performance's setlist, trimmed.
 *
 * Parameters:
 * - `id` (required): performance id, from `/api/v1/performances.json` or a performance URL.
 * - `show` (optional): 1-based 場次 index, a show key, or `all`. Omitted returns the show list
 *   without songs, which is the cheapest way to discover how many 場次 exist.
 * - `limit` (optional): songs kept per returned show, default 100, maximum 200.
 * - `format` (optional): `tuple` (default, `[position, name, nameZh, notes]`) or `object`.
 * - `notes` (optional): `0` / `false` drops the wiki note from each song row.
 *
 * The static `/api/v1/performances/{id}.json` file still returns everything; this endpoint
 * exists so callers (and the site's own assistant) can ask for just one show.
 */
const performanceSetlist = async (event: H3Event): Promise<ApiSetlistResponse> => {
  const params = getQuery(event)
  const id = requiredId(params.id)
  const performances = await loadSetlists()
  const performance = performances.find((row) => row.id === id)
  if (performance === undefined) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: '找不到该演出' })
  }
  return trimSetlist(performance, {
    show: showParameter(params.show, performance),
    limit: limitParameter(params.limit),
    format: formatParameter(params.format),
    includeNotes: notesParameter(params.notes),
  })
}

export default defineEventHandler(performanceSetlist)
