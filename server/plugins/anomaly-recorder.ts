/**
 * Records every failed request this Worker serves into the anomaly dataset.
 *
 * Two hooks cover the two ways a request can fail: the Nitro `error` hook sees uncaught
 * exceptions (and `createError` throws), while `afterResponse` sees the final status of every
 * request, including pages and API routes that answered 4xx/5xx without throwing. The event flag
 * prevents one failure from being stored twice.
 *
 * Static assets served by Cloudflare's asset binding never reach this Worker, so a missing
 * `_nuxt/*.js` chunk is caught by the browser reporter instead (`app/plugins/anomaly-reporter`).
 */
import { getRequestURL, getResponseStatus } from 'h3'
import { anomalyKindOfStatus, isIgnoredPath } from '../../shared/anomalies.ts'
import { recordServerAnomaly } from '../utils/anomaly-analytics.ts'

/** HTTP status an uncaught exception is reported with. */
const SERVER_ERROR_STATUS = 500

/** True when the event was already stored by one of the two hooks. */
const alreadyRecorded = (event: Parameters<typeof recordServerAnomaly>[0]): boolean => {
  return event.context.anomalyRecorded === true
}

/** Stores one row, dropping scanner probes and analytics endpoints; never throws. */
const recordForEvent = (
  event: Parameters<typeof recordServerAnomaly>[0],
  kind: Parameters<typeof recordServerAnomaly>[1]['kind'],
  status: number,
  message: string,
): void => {
  try {
    const path = getRequestURL(event).pathname
    if (isIgnoredPath(path)) return
    recordServerAnomaly(event, {
      kind,
      status,
      path,
      method: String(event.method ?? 'GET'),
      message,
    })
  } catch {
    // Recording is best-effort: a write failure must never change the response.
  }
}

/** Status a thrown error should be recorded with, preferring its own `statusCode`. */
const statusOfError = (error: Error): number => {
  const status = (error as { statusCode?: unknown }).statusCode
  return typeof status === 'number' && status >= 400 && status <= 599 ? status : SERVER_ERROR_STATUS
}

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('error', (error, context) => {
    const event = context.event
    if (event === undefined) return
    if (alreadyRecorded(event)) return
    const status = statusOfError(error)
    const kind = status >= 500 ? 'server-error' : 'http-4xx'
    recordForEvent(event, kind, status, String(error?.message ?? ''))
  })

  nitroApp.hooks.hook('afterResponse', (event) => {
    if (alreadyRecorded(event)) return
    const status = getResponseStatus(event)
    const kind = anomalyKindOfStatus(status)
    if (kind === null) return
    recordForEvent(event, kind, status, '')
  })
})
