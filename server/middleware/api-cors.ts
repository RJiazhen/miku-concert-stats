import { defineEventHandler, getRequestURL, sendNoContent, setResponseHeaders } from 'h3'

/** Path prefixes that serve public data for external agents. */
const PUBLIC_PREFIXES = ['/api/v1/', '/skill']

/** Whether the path belongs to the public read-only API or to the skill documents. */
const isPublicPath = (pathname: string): boolean =>
  PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))

/**
 * Lets a browser-hosted agent call the public API.
 *
 * The static `/api/v1/*.json` assets are served with `access-control-allow-origin: *`, but the
 * dynamic routes (`/api/v1/rank`, `/api/v1/search`, …) answered a cross-origin preflight with
 * `404`, so a client that preflights a request never reached the endpoint. This middleware
 * answers the preflight itself and turns a `HEAD` probe into the matching `GET` route, so an
 * agent can check a URL before reading it. h3 drops the body of a `HEAD` response.
 */
export default defineEventHandler((event) => {
  const { pathname } = getRequestURL(event)
  if (!isPublicPath(pathname)) return

  if (event.method === 'OPTIONS') {
    setResponseHeaders(event, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, HEAD, OPTIONS',
      'access-control-allow-headers': '*',
      'access-control-max-age': '86400',
      'cache-control': 'public, max-age=300',
    })
    return sendNoContent(event, 204)
  }

  if (event.method === 'HEAD') {
    // The GET route answers the probe; the framework removes the body of a HEAD response.
    event._method = 'GET'
  }
})
