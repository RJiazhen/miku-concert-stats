/**
 * `GET /api/admin/anomalies?days=7|30` — first-party anomaly counts from Analytics Engine.
 *
 * Rows come from the Nitro recorder plugin (Worker exceptions and 4xx/5xx responses) and from the
 * browser reporter (failed chunk loads and rendering errors). The route reuses the same Cloudflare
 * Access guard and analytics settings as the visitor overview; when any setting is blank it answers
 * `{ configured: false }` and never calls Cloudflare.
 */
import { createError, defineEventHandler, getQuery, type H3Event } from 'h3'
import type { AdminAnomalies } from '../../../shared/admin.ts'
import { requireAdminIdentity } from '../../utils/admin.ts'
import { fetchAnomalyOverview } from '../../utils/anomaly-analytics.ts'
import { analyticsRangeOf, analyticsSettingsOf } from '../../utils/analytics-settings.ts'

/** Coerces the `days` query string into one of the two supported windows. */
const rangeDaysOf = (value: unknown): 7 | 30 => {
  const raw = Array.isArray(value) ? value[0] : value
  return Number(raw) === 30 ? 30 : 7
}

/** Loads the overview, mapping any upstream failure to a generic 502 without leaking details. */
const getAdminAnomalies = async (event: H3Event): Promise<AdminAnomalies> => {
  await requireAdminIdentity(event)

  const settings = analyticsSettingsOf(event)
  if (settings === null) return { configured: false }

  const overview = await fetchAnomalyOverview(settings, analyticsRangeOf(rangeDaysOf(getQuery(event).days)))
  if (overview === null) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Analytics Unavailable',
      message: 'Analytics Unavailable',
      data: null,
    })
  }
  return overview
}

export default defineEventHandler(getAdminAnomalies)
