/**
 * Request helpers shared by the public first-party analytics endpoints.
 *
 * Both the page-view and anomaly routes accept browser beacons, so they share the same body bound
 * and the same origin check; keeping them here makes it impossible for one route to tighten the
 * rule while the other silently loosens it.
 */
import { createError, getHeader, getRequestURL, type H3Event } from 'h3'

/** Largest accepted body; a valid analytics event is well under 1 KB. */
export const MAX_ANALYTICS_BODY_BYTES = 4096

/** Reads `CF-IPCountry` as a two-letter code; anything else becomes `unknown`. */
export const countryOf = (event: H3Event): string => {
  const raw = (getHeader(event, 'cf-ipcountry') ?? '').trim().toUpperCase()
  return /^[A-Z]{2}$/.test(raw) ? raw : 'unknown'
}

/**
 * Rejects cross-origin posts so another site cannot inflate this site's numbers.
 * Browsers always send `Origin` for `fetch`; a request without one (curl, scripts) is rejected as
 * well, because no visitor path omits it.
 */
export const assertSameOrigin = (event: H3Event): void => {
  const host = getRequestURL(event).host
  const origin = getHeader(event, 'origin')
  let originHost = ''
  try {
    originHost = origin ? new URL(origin).host : ''
  } catch {
    originHost = ''
  }
  if (originHost === host) return
  throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Forbidden', data: null })
}
