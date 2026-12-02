/**
 * Browser-side anomaly reporter.
 *
 * Cloudflare serves `/public` assets without invoking the Worker, so a visitor whose open page
 * references a JS/CSS chunk from a previous deploy gets a 404 the server never sees. Nuxt's
 * `app:chunkError` hook is the only place that failure surfaces, and `vue:error` covers render
 * errors. Both are reported to `/api/analytics/anomaly`; reports are deduplicated per page load,
 * capped, and skipped on `/admin`, in development, and for Do Not Track visitors.
 *
 * Reporting is best-effort: a failed request is swallowed and never blocks or breaks the page.
 */
import type { ClientAnomalyPayload } from '~~/shared/anomalies.ts'

/** Most reports one page load may send; a broken bundle must not flood the endpoint. */
const MAX_REPORTS = 5

/** Longest path and message kept, matching the server-side validation. */
const MAX_PATH_LENGTH = 200
const MAX_MESSAGE_LENGTH = 200
const MAX_ASSET_LENGTH = 240

/** Matches a chunk URL inside a Vite/Nuxt chunk-load error message. */
const CHUNK_IN_MESSAGE = /(https?:\/\/[^\s)'"]+|\/_nuxt\/[^\s)'"]+)/

/** Extracts a short message from any thrown value without stringifying an object. */
const messageOf = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return ''
}

/** Turns a chunk URL in an error message into a bounded same-origin path. */
const assetOf = (message: string): string => {
  const match = CHUNK_IN_MESSAGE.exec(message)
  if (match === null) return ''
  const value = match[1] ?? ''
  if (/^https?:/i.test(value)) {
    try {
      return new URL(value).pathname.slice(0, MAX_ASSET_LENGTH)
    } catch {
      return ''
    }
  }
  return value.slice(0, MAX_ASSET_LENGTH)
}

/** True when the visitor asked the browser not to be tracked. */
const doNotTrack = (): boolean => {
  const value = String(navigator.doNotTrack ?? '')
  return value === '1' || value === 'yes'
}

export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.dev || doNotTrack()) return

  const router = nuxtApp.$router
  const reported = new Set<string>()

  /** Sends one report unless this page load already covered the same failure. */
  const report = (kind: ClientAnomalyPayload['kind'], message: string): void => {
    if (reported.size >= MAX_REPORTS) return
    const path = router.currentRoute.value.path
    if (path.startsWith('/admin')) return
    const asset = kind === 'asset-missing' ? assetOf(message) : ''
    const key = `${kind}:${asset || message.slice(0, 80)}`
    if (reported.has(key)) return
    reported.add(key)
    const payload: ClientAnomalyPayload = {
      kind,
      path: path.slice(0, MAX_PATH_LENGTH),
      asset,
      message: message.slice(0, MAX_MESSAGE_LENGTH),
    }
    void fetch('/api/analytics/anomaly', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined)
  }

  nuxtApp.hook('app:chunkError', ({ error }) => report('asset-missing', messageOf(error)))
  nuxtApp.hook('vue:error', (error) => report('client-error', messageOf(error)))
})
