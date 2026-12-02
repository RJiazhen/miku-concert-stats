/**
 * Anomaly taxonomy shared by the Worker recorder, the browser reporter, and the admin dashboard.
 *
 * An anomaly is one request or page that did not work: a Worker exception, a 4xx/5xx response the
 * app produced, or a browser that failed to load a script/style chunk or threw while rendering.
 * The kinds are a closed set so every stored row can be counted per kind without free-text parsing.
 * Nothing in this module may depend on Node or DOM APIs.
 */

/** Every kind the anomaly dataset stores. */
export const ANOMALY_KINDS = [
  'server-error',
  'http-5xx',
  'http-4xx',
  'asset-missing',
  'client-error',
] as const

/** One stored anomaly kind. */
export type AnomalyKind = (typeof ANOMALY_KINDS)[number]

/** Kinds a browser may report through the public endpoint. */
export const CLIENT_ANOMALY_KINDS = ['asset-missing', 'client-error'] as const

/** One anomaly kind reported by the browser. */
export type ClientAnomalyKind = (typeof CLIENT_ANOMALY_KINDS)[number]

/** Where an anomaly was observed; the admin page shows it next to each sample. */
export type AnomalySource = 'server' | 'client'

/** Longest path kept; anything longer is truncated instead of rejected. */
const MAX_PATH_LENGTH = 200

/** Longest failing asset path kept. */
const MAX_ASSET_LENGTH = 240

/** Longest error message kept; keeps a single row small and avoids leaking a full stack. */
const MAX_MESSAGE_LENGTH = 200

/** Longest HTTP method kept. */
const MAX_METHOD_LENGTH = 8

/** Validated body of `POST /api/analytics/anomaly`. */
export type ClientAnomalyPayload = {
  /** One of `CLIENT_ANOMALY_KINDS`. */
  kind: ClientAnomalyKind
  /** Route path the visitor was on, e.g. `/series/wall`. */
  path: string
  /** Failed script/style path, or an empty string when the error names none. */
  asset: string
  /** Short error message, truncated; no stack trace. */
  message: string
}

/**
 * Collapses text to a bounded single-line value.
 * Returns an empty string for anything that is not a string.
 */
const textOf = (value: unknown, limit: number): string => {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, limit)
}

/** Narrows an unknown value to a stored anomaly kind. */
export const anomalyKindOf = (value: unknown): AnomalyKind | null => {
  return ANOMALY_KINDS.includes(value as AnomalyKind) ? (value as AnomalyKind) : null
}

/** Narrows an unknown value to a browser-reportable kind. */
const clientKindOf = (value: unknown): ClientAnomalyKind | null => {
  return CLIENT_ANOMALY_KINDS.includes(value as ClientAnomalyKind) ? (value as ClientAnomalyKind) : null
}

/**
 * Maps an HTTP response status to the anomaly kind a server response belongs to.
 * Returns `null` for statuses below 400 so successful and redirect responses are never stored.
 * A thrown exception is recorded as `server-error` by the Nitro error hook instead.
 */
export const anomalyKindOfStatus = (status: number): AnomalyKind | null => {
  if (!Number.isFinite(status) || status < 400) return null
  return status >= 500 ? 'http-5xx' : 'http-4xx'
}

/**
 * Paths that are never stored as anomalies.
 *
 * Two groups: first-party analytics endpoints (a rejected page view or a second anomaly report
 * would feed back into the dataset) and Cloudflare's own `/cdn-cgi/*` endpoints. Automated probes
 * are filtered by `isProbePath` instead, because they are real requests but pure noise.
 */
const IGNORED_PATH = /^\/(?:api\/analytics\/|cdn-cgi\/)/i

/**
 * Signatures of vulnerability scanners that hit this site every day (`.env`, `.git`, WordPress,
 * PHP tooling, cloud credential files). Storing them would drown real failures in the dashboard
 * and cost Analytics Engine writes, so they are dropped at the recorder.
 */
const PROBE_PATH = new RegExp(
  [
    '^\\/\\.',
    'wp-',
    'wp\\/',
    'wordpress',
    'xmlrpc',
    'phpinfo',
    'php_?myadmin',
    'cgi-bin',
    'actuator',
    'server-status',
    'nginx_status',
    '_darcs',
    '_src',
    'telescope',
    'horizon',
    'vendor\\/',
    'storage\\/logs\\/',
    'roundcube',
    'webmail',
    '\\.php',
    '\\.asp',
    '\\.aspx',
    '\\.jsp',
    '\\.env',
    '\\.sql$',
    '\\.zip$',
    '\\.bak$',
    '\\.old$',
    '\\.swp$',
    '\\.log$',
    '\\.pem$',
    '\\.key$',
    '\\.ppk$',
    'credentials?',
    'secret',
    'authorized_keys',
    '\\/\\.git',
    '\\/\\.svn',
    '\\/\\.ssh',
    '\\/\\.aws',
    '\\/\\.azure',
    '\\/\\.kube',
    '\\/\\.docker',
  ].join('|'),
  'i',
)

/** True when a path belongs to a scanner probe or an analytics endpoint that must not be stored. */
export const isIgnoredPath = (path: string): boolean => {
  if (path === '') return true
  if (IGNORED_PATH.test(path)) return true
  return PROBE_PATH.test(path)
}

/**
 * Validates the request body of the public anomaly endpoint.
 * Returns `null` for anything that is not a well-formed report, so the route can answer 400
 * without writing a partial row. `path` must be an absolute in-site path; `asset` may be empty but
 * must also be an absolute path when present.
 */
export const parseClientAnomaly = (body: unknown): ClientAnomalyPayload | null => {
  if (typeof body !== 'object' || body === null) return null
  const input = body as Record<string, unknown>
  const kind = clientKindOf(input.kind)
  if (kind === null) return null
  const path = textOf(input.path, MAX_PATH_LENGTH)
  if (!path.startsWith('/')) return null
  const asset = textOf(input.asset, MAX_ASSET_LENGTH)
  if (asset !== '' && !asset.startsWith('/')) return null
  return {
    kind,
    path,
    asset,
    message: textOf(input.message, MAX_MESSAGE_LENGTH),
  }
}

/** Server-side anomaly before it is written; `source` is always `server` for these. */
export type ServerAnomaly = {
  /** Stored kind; `server-error` for a captured exception. */
  kind: AnomalyKind
  /** HTTP status the request ended with, or 500 for an uncaught exception. */
  status: number
  /** Request path without the query string. */
  path: string
  /** HTTP method, uppercased and bounded. */
  method: string
  /** Short message; empty when the row is only a status. */
  message: string
}

/** Normalizes a server anomaly so no caller can store an over-long or empty field. */
export const normalizeServerAnomaly = (input: ServerAnomaly): ServerAnomaly => {
  const status = Number.isFinite(input.status) ? Math.trunc(input.status) : 0
  return {
    kind: anomalyKindOf(input.kind) ?? 'server-error',
    status: status >= 100 && status <= 599 ? status : 500,
    path: textOf(input.path, MAX_PATH_LENGTH) || '/',
    method: textOf(input.method, MAX_METHOD_LENGTH).toUpperCase() || 'GET',
    message: textOf(input.message, MAX_MESSAGE_LENGTH),
  }
}
