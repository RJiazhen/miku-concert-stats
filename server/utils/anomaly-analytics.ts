/**
 * First-party anomaly analytics: writing failed requests / page errors into Analytics Engine and
 * aggregating them for `/admin/anomalies`.
 *
 * Rows are written by the Nitro recorder plugin (server errors and 4xx/5xx responses) and by the
 * public `/api/analytics/anomaly` endpoint (browsers that failed to load a chunk or threw while
 * rendering). Queries run through the same Analytics Engine SQL API as the visitor overview and
 * are always filtered on the recorded host, so a preview deployment cannot pollute the numbers.
 */
import { getRequestURL, type H3Event } from 'h3'
import type {
  AdminAnomaliesConfigured,
  AdminAnomalyDay,
  AdminAnomalyKind,
  AdminAnomalyMessage,
  AdminAnomalyPath,
  AdminAnomalySample,
  AdminAnomalyStatus,
} from '../../shared/admin.ts'
import {
  ANOMALY_KINDS,
  anomalyKindOf,
  normalizeServerAnomaly,
  type AnomalyKind,
  type AnomalySource,
  type ClientAnomalyPayload,
  type ServerAnomaly,
} from '../../shared/anomalies.ts'
import { countryOf } from './analytics-request.ts'
import { numberValue, rangeClause, runSql, sqlString, type SqlRow } from './analytics-sql.ts'
import type { AnalyticsRange, AnalyticsSettings } from './analytics-settings.ts'

/** Dataset name; it must match the `[[analytics_engine_datasets]]` entry in `wrangler.toml`. */
export const ANOMALY_DATASET = 'miku_anomalies'

/** Binding name the Worker writes through; missing in local `nuxt dev`, where writes become no-ops. */
export const ANOMALY_BINDING = 'ANOMALIES'

/** How many paths, messages and samples the overview keeps. */
const TOP_PATH_LIMIT = 20
const TOP_MESSAGE_LIMIT = 10
const RECENT_LIMIT = 20

/**
 * Column layout of one stored anomaly, kept in one place so writes and queries cannot drift.
 * `index1` is the kind, so Cloudflare's sampling stays spread across every kind.
 */
const COLUMNS = {
  host: 'blob1',
  kind: 'blob2',
  path: 'blob3',
  method: 'blob4',
  message: 'blob5',
  source: 'blob6',
  country: 'blob7',
  asset: 'blob8',
  status: 'double1',
  weight: '_sample_interval',
} as const

/** The part of `event.context.cloudflare.env` this module writes through. */
type AnomalyBindings = {
  ANOMALIES?: { writeDataPoint: (point: AnomalyDataPoint) => void }
}

/** Shape accepted by `writeDataPoint`; mirrors the Workers types without importing them. */
type AnomalyDataPoint = {
  indexes: string[]
  blobs: string[]
  doubles: number[]
}

/** Reads the Analytics Engine binding, or `null` when this runtime has none (local dev). */
const anomalyBindingOf = (event: H3Event): AnomalyBindings['ANOMALIES'] => {
  const context = event.context as unknown as { cloudflare?: { env?: AnomalyBindings } }
  return context.cloudflare?.env?.ANOMALIES
}

/**
 * Appends one anomaly row.
 * Returns false when the binding is missing so local development and previews stay quiet; a
 * misconfigured dataset also fails quietly, because recording must never break the response.
 */
const writeAnomaly = (
  event: H3Event,
  row: {
    kind: AnomalyKind
    status: number
    path: string
    method: string
    message: string
    source: AnomalySource
    country: string
    asset: string
  },
): boolean => {
  const dataset = anomalyBindingOf(event)
  if (!dataset) return false
  try {
    dataset.writeDataPoint({
      indexes: [row.kind],
      blobs: [
        getRequestURL(event).host,
        row.kind,
        row.path,
        row.method,
        row.message,
        row.source,
        row.country,
        row.asset,
      ],
      doubles: [row.status],
    })
    return true
  } catch {
    return false
  }
}

/**
 * Records one server-side anomaly and marks the event so the response hook does not store the
 * same failure twice. Used by the Nitro plugin for exceptions and 4xx/5xx responses.
 */
export const recordServerAnomaly = (event: H3Event, input: ServerAnomaly): boolean => {
  const row = normalizeServerAnomaly(input)
  event.context.anomalyRecorded = true
  return writeAnomaly(event, {
    ...row,
    source: 'server',
    country: countryOf(event),
    asset: '',
  })
}

/** Records one anomaly reported by the browser through the public endpoint. */
export const recordClientAnomaly = (event: H3Event, payload: ClientAnomalyPayload): boolean => {
  return writeAnomaly(event, {
    kind: payload.kind,
    status: 0,
    path: payload.path,
    method: 'GET',
    message: payload.message,
    source: 'client',
    country: countryOf(event),
    asset: payload.asset,
  })
}

/** Shared `WHERE` clause: the window plus this site's host. */
const whereClause = (settings: AnalyticsSettings, range: AnalyticsRange): string => {
  return [rangeClause(range), `${COLUMNS.host} = ${sqlString(settings.host)}`].join(' AND ')
}

/** Counts a grouped row by its sampling weight. */
const countOf = (row: SqlRow): number => Math.round(numberValue(row.weight))

/** Counts rows of one grouped query into labelled buckets. */
const totalsBy = (
  rows: SqlRow[],
  labelOf: (row: SqlRow) => string,
): Map<string, number> => {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const label = labelOf(row).trim()
    if (label === '') continue
    totals.set(label, (totals.get(label) ?? 0) + countOf(row))
  }
  return totals
}

/** Reads a kind cell, falling back to `http-4xx` so a corrupt row cannot drop a count. */
const kindOfRow = (row: SqlRow): AnomalyKind => anomalyKindOf(row.kind) ?? 'http-4xx'

/** Builds the per-day series with every kind present and every day zero-filled. */
const dailyOf = (rows: SqlRow[], range: AnalyticsRange): AdminAnomalyDay[] => {
  const byDay = new Map<string, Record<AnomalyKind, number>>()
  for (const row of rows) {
    const date = typeof row.day === 'string' ? row.day.slice(0, 10) : ''
    if (date === '') continue
    const counts = byDay.get(date) ?? zeroCounts()
    counts[kindOfRow(row)] += countOf(row)
    byDay.set(date, counts)
  }
  const daily: AdminAnomalyDay[] = []
  const end = Date.parse(`${range.to}T00:00:00Z`)
  for (let cursor = Date.parse(`${range.from}T00:00:00Z`); cursor <= end; cursor += 86_400_000) {
    const date = new Date(cursor).toISOString().slice(0, 10)
    const counts = byDay.get(date) ?? zeroCounts()
    daily.push({
      date,
      total: ANOMALY_KINDS.reduce((sum, kind) => sum + counts[kind], 0),
      counts,
    })
  }
  return daily
}

/** A fresh all-zero kind record. */
const zeroCounts = (): Record<AnomalyKind, number> => {
  return {
    'server-error': 0,
    'http-5xx': 0,
    'http-4xx': 0,
    'asset-missing': 0,
    'client-error': 0,
  }
}

/**
 * Fetches the anomaly overview for one window.
 * Returns `null` when any statement fails, so the route can answer 502 instead of zeros.
 */
export const fetchAnomalyOverview = async (
  settings: AnalyticsSettings,
  range: AnalyticsRange,
): Promise<AdminAnomaliesConfigured | null> => {
  const where = whereClause(settings, range)
  const dataset = ANOMALY_DATASET

  const totalsSql = `SELECT SUM(${COLUMNS.weight}) AS weight FROM ${dataset} WHERE ${where}`
  const kindsSql = `SELECT ${COLUMNS.kind} AS kind, SUM(${COLUMNS.weight}) AS weight FROM ${dataset} WHERE ${where} GROUP BY kind`
  const statusesSql = `SELECT ${COLUMNS.status} AS status, SUM(${COLUMNS.weight}) AS weight FROM ${dataset} WHERE ${where} GROUP BY status ORDER BY weight DESC`
  const dailySql = `SELECT formatDateTime(toStartOfDay(timestamp), '%Y-%m-%d') AS day, ${COLUMNS.kind} AS kind, SUM(${COLUMNS.weight}) AS weight FROM ${dataset} WHERE ${where} GROUP BY day, kind ORDER BY day ASC`
  const pathsSql = `SELECT ${COLUMNS.path} AS path, ${COLUMNS.kind} AS kind, SUM(${COLUMNS.weight}) AS weight FROM ${dataset} WHERE ${where} GROUP BY path, kind ORDER BY weight DESC LIMIT ${TOP_PATH_LIMIT}`
  const messagesSql = `SELECT ${COLUMNS.message} AS message, ${COLUMNS.kind} AS kind, SUM(${COLUMNS.weight}) AS weight FROM ${dataset} WHERE ${where} AND ${COLUMNS.message} != '' GROUP BY message, kind ORDER BY weight DESC LIMIT ${TOP_MESSAGE_LIMIT}`
  const recentSql = `SELECT formatDateTime(timestamp, '%Y-%m-%d %H:%i:%s') AS time, ${COLUMNS.kind} AS kind, ${COLUMNS.status} AS status, ${COLUMNS.path} AS path, ${COLUMNS.method} AS method, ${COLUMNS.message} AS message, ${COLUMNS.source} AS source, ${COLUMNS.country} AS country, ${COLUMNS.asset} AS asset FROM ${dataset} WHERE ${where} ORDER BY timestamp DESC LIMIT ${RECENT_LIMIT}`

  const [totalsRows, kindRows, statusRows, dayRows, pathRows, messageRows, recentRows] =
    await Promise.all([
      runSql(settings, totalsSql),
      runSql(settings, kindsSql),
      runSql(settings, statusesSql),
      runSql(settings, dailySql),
      runSql(settings, pathsSql),
      runSql(settings, messagesSql),
      runSql(settings, recentSql),
    ])
  if (
    totalsRows === null ||
    kindRows === null ||
    statusRows === null ||
    dayRows === null ||
    pathRows === null ||
    messageRows === null ||
    recentRows === null
  ) {
    return null
  }

  const kindTotals = totalsBy(kindRows, (row) => kindOfRow(row))
  const kinds: AdminAnomalyKind[] = ANOMALY_KINDS.map((kind) => ({
    kind,
    count: kindTotals.get(kind) ?? 0,
  }))

  const statuses: AdminAnomalyStatus[] = []
  for (const row of statusRows) {
    const status = Math.round(numberValue(row.status))
    if (status <= 0) continue
    statuses.push({ status, count: countOf(row) })
  }

  const topPaths: AdminAnomalyPath[] = []
  for (const row of pathRows) {
    const path = typeof row.path === 'string' ? row.path.trim() : ''
    if (path === '') continue
    topPaths.push({ path, kind: kindOfRow(row), count: countOf(row) })
  }

  const topMessages: AdminAnomalyMessage[] = []
  for (const row of messageRows) {
    const message = typeof row.message === 'string' ? row.message.trim() : ''
    if (message === '') continue
    topMessages.push({ message, kind: kindOfRow(row), count: countOf(row) })
  }

  const recent: AdminAnomalySample[] = []
  for (const row of recentRows) {
    const time = typeof row.time === 'string' ? row.time.trim() : ''
    if (time === '') continue
    recent.push({
      time,
      kind: kindOfRow(row),
      status: Math.round(numberValue(row.status)),
      path: typeof row.path === 'string' ? row.path : '',
      method: typeof row.method === 'string' ? row.method : '',
      message: typeof row.message === 'string' ? row.message : '',
      source: row.source === 'client' ? 'client' : 'server',
      country: typeof row.country === 'string' ? row.country : 'unknown',
      asset: typeof row.asset === 'string' ? row.asset : '',
    })
  }

  return {
    configured: true,
    host: settings.host,
    ...range,
    total: Math.round(numberValue(totalsRows[0]?.weight)),
    kinds,
    statuses,
    daily: dailyOf(dayRows, range),
    topPaths,
    topMessages,
    recent,
  }
}
