import { createError, getRequestURL, type H3Event } from 'h3'
import { debutsResponse } from '../api/v1/debuts.get.ts'
import { rankResponse } from '../api/v1/rank.get.ts'
import { searchResponse } from '../api/v1/search.get.ts'
import { setlistResponse } from '../api/v1/setlist.get.ts'
import { timelineResponse } from '../api/v1/timeline.get.ts'

/** Origin of the current request; only the local-dev fallback needs it. */
const apiOriginOf = (event: H3Event): string => {
  try {
    return getRequestURL(event).origin
  } catch {
    return ''
  }
}

/** The part of `event.context.cloudflare.env` that serves `public/` without a network hop. */
type AssetsBinding = { fetch: (request: Request) => Promise<Response> }
/** Reads the Worker's static-asset binding, or `undefined` when this runtime has none. */
const assetsBindingOf = (event: H3Event): AssetsBinding | undefined => {
  const context = event.context as unknown as { cloudflare?: { env?: { ASSETS?: AssetsBinding } } }
  return context.cloudflare?.env?.ASSETS
}

/** Static `/api/v1` files are plain assets under `public/`, never Worker routes. */
const STATIC_API_FILE = /^\/api\/v1\/[a-z0-9][a-z0-9/_-]*\.json$/

/**
 * Reads one static `/api/v1` JSON file.
 *
 * On Workers this goes through the `ASSETS` binding: fetching the site's own hostname from
 * inside a request reaches the same Worker again and fails intermittently (Cloudflare answers
 * 522), which is what made setlist questions fail in production. The `$fetch` branch only runs
 * in local `nuxt dev`, where the origin is a separate Node server.
 */
const readStaticApiFile = async (event: H3Event, path: string): Promise<unknown> => {
  const assets = assetsBindingOf(event)
  if (assets !== undefined) {
    const response = await assets.fetch(new Request(`https://assets.internal${path}`))
    if (!response.ok) {
      throw createError({ statusCode: response.status, statusMessage: 'Asset unavailable' })
    }
    return await response.json()
  }
  const origin = apiOriginOf(event)
  if (origin === '') throw createError({ statusCode: 503, statusMessage: 'API origin unavailable' })
  return await $fetch<unknown>(`${origin}${path}`, { timeout: 8_000 })
}

/** Dynamic `/api/v1` routes, called in-process so one implementation backs both the API and the tool. */
const DYNAMIC_ENDPOINTS: Record<string, (params: Record<string, unknown>) => Promise<unknown>> = {
  '/api/v1/search': searchResponse,
  '/api/v1/rank': rankResponse,
  '/api/v1/debuts': debutsResponse,
  '/api/v1/timeline': timelineResponse,
  '/api/v1/setlist': setlistResponse,
}

/**
 * Resolves one documented API path for chat and MCP.
 *
 * Dynamic routes call the same function the public route calls, and static files read the
 * asset binding, so no tool ever fetches the site's own origin.
 */
export const fetchConcertApi = async (event: H3Event, path: string, query: URLSearchParams): Promise<unknown> => {
  const params: Record<string, unknown> = Object.fromEntries(query.entries())
  const route = DYNAMIC_ENDPOINTS[path]
  if (route !== undefined) return route(params)
  if (STATIC_API_FILE.test(path)) {
    if (query.size > 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid query',
        message: `${path} 是静态文件，不接受查询参数；改用 /api/v1/search、/api/v1/rank 或 /api/v1/setlist`,
      })
    }
    return readStaticApiFile(event, path)
  }
  throw createError({ statusCode: 404, statusMessage: 'Not found', message: `${path} 不是已文档化的接口` })
}
