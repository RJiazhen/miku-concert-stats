import { createError } from 'h3'
import { useStorage } from 'nitropack/runtime'
import { parseSetlistFile, type ApiSetlistPerformance } from '../../shared/setlist-api.ts'

/** Cached copy of the bundled index, so one request does not re-read the asset per call. */
let setlistsPromise: Promise<ApiSetlistPerformance[]> | null = null

/**
 * Loads and validates `server/assets/api/setlists.json`.
 *
 * Shared by `GET /api/v1/setlist` and the chat tools, so both read one bundled copy and no
 * request ever has to fetch the site's own origin (a Worker fetching its own hostname fails).
 */
export const loadSetlistIndex = async (): Promise<ApiSetlistPerformance[]> => {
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
