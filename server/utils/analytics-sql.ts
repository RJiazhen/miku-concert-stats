/**
 * Minimal Analytics Engine SQL client shared by the first-party analytics modules.
 *
 * Both the visitor overview and the anomaly overview run account-scoped SQL against one dataset,
 * so the request, escaping and row coercion live here instead of being duplicated. Upstream error
 * bodies are intentionally dropped: they can quote the token-bearing request.
 */
import type { AnalyticsRange, AnalyticsSettings } from './analytics-settings.ts'

/** One row of an Analytics Engine SQL response; numbers may arrive as strings. */
export type SqlRow = Record<string, unknown>

/** Escapes a string for a single-quoted SQL literal; values come from config or validated input. */
export const sqlString = (value: string): string => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`

/** Restricts both dashboards to exact hostnames, including historical aliases. */
export const hostClause = (column: string, settings: AnalyticsSettings): string =>
  '(' + settings.host.split(',').map(host => `${column} = ${sqlString(host)}`).join(' OR ') + ')'

/** Coerces an untrusted SQL value to a finite non-negative number. */
export const numberValue = (value: unknown): number => {
  const parsed = typeof value === 'string' ? Number(value) : value
  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) return 0
  return Math.max(0, parsed)
}

/**
 * Posts one SQL statement to the Analytics Engine SQL API.
 * Returns the `data` rows, or `null` on a non-2xx response or a malformed body.
 */
export const runSql = async (settings: AnalyticsSettings, sql: string): Promise<SqlRow[] | null> => {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${settings.accountTag}/analytics_engine/sql`
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${settings.apiToken}`,
        'content-type': 'text/plain',
      },
      body: sql,
    })
  } catch {
    return null
  }
  if (!response.ok) return null
  const payload: unknown = await response.json().catch(() => null)
  if (typeof payload !== 'object' || payload === null) return null
  const data = (payload as { data?: unknown }).data
  if (!Array.isArray(data)) return []
  return data.map((row) => (typeof row === 'object' && row !== null ? (row as SqlRow) : {}))
}

/**
 * Builds the timestamp half of a `WHERE` clause for one closed UTC-day window.
 * The end bound is the following midnight, so the whole last day is included.
 */
export const rangeClause = (range: AnalyticsRange): string => {
  const start = `${range.from} 00:00:00`
  const end = new Date(Date.parse(`${range.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  return [
    `timestamp >= toDateTime(${sqlString(start)})`,
    `timestamp < toDateTime(${sqlString(`${end} 00:00:00`)})`,
  ].join(' AND ')
}
