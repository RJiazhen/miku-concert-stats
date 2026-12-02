/**
 * Public endpoint that records one anomaly reported by the browser.
 *
 * Only two kinds are accepted (`asset-missing`, `client-error`), the payload is bounded, and the
 * route answers 204 whether or not the dataset binding exists, so a report can never surface an
 * error to the visitor or trigger a retry. Cross-origin posts are rejected like page views.
 */
import { createError, defineEventHandler, getHeader, readBody, setResponseStatus, type H3Event } from 'h3'
import { parseClientAnomaly } from '../../../shared/anomalies.ts'
import { assertSameOrigin, MAX_ANALYTICS_BODY_BYTES } from '../../utils/analytics-request.ts'
import { recordClientAnomaly } from '../../utils/anomaly-analytics.ts'

/**
 * `POST /api/analytics/anomaly` — stores one browser-reported anomaly.
 * Answers 204 for every stored report and for a runtime without the binding; a body that fails
 * validation gets 400 and a foreign origin gets 403.
 */
const postAnomaly = async (event: H3Event): Promise<null> => {
  const declaredLength = Number(getHeader(event, 'content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_ANALYTICS_BODY_BYTES) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Payload Too Large',
      message: 'Payload Too Large',
      data: null,
    })
  }
  assertSameOrigin(event)
  const payload = parseClientAnomaly(await readBody(event).catch(() => null))
  if (payload === null) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Bad Request', data: null })
  }
  recordClientAnomaly(event, payload)
  setResponseStatus(event, 204)
  return null
}

export default defineEventHandler(postAnomaly)
