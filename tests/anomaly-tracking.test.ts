import { describe, expect, it } from 'vitest'
import {
  anomalyKindOfStatus,
  isIgnoredPath,
  normalizeServerAnomaly,
  parseClientAnomaly,
} from '../shared/anomalies.ts'

/** A browser report the chunk-error hook would send. */
const VALID_REPORT = {
  kind: 'asset-missing',
  path: '/series/wall',
  asset: '/_nuxt/entry.DTcIlrpS.css',
  message: 'Failed to fetch dynamically imported module',
}

describe('parseClientAnomaly', () => {
  it('accepts a well-formed report and defaults a missing message', () => {
    expect(parseClientAnomaly(VALID_REPORT)).toEqual(VALID_REPORT)
    expect(parseClientAnomaly({ ...VALID_REPORT, message: undefined })).toMatchObject({ message: '' })
  })

  it('rejects server kinds, relative paths and absolute asset URLs', () => {
    expect(parseClientAnomaly(null)).toBeNull()
    expect(parseClientAnomaly({ ...VALID_REPORT, kind: 'server-error' })).toBeNull()
    expect(parseClientAnomaly({ ...VALID_REPORT, path: 'series/wall' })).toBeNull()
    expect(parseClientAnomaly({ ...VALID_REPORT, asset: 'https://example.com/_nuxt/x.js' })).toBeNull()
  })

  it('truncates oversized text instead of rejecting the report', () => {
    const parsed = parseClientAnomaly({
      ...VALID_REPORT,
      path: `/${'a'.repeat(500)}`,
      asset: `/${'b'.repeat(500)}`,
      message: 'c'.repeat(500),
    })
    expect(parsed?.path).toHaveLength(200)
    expect(parsed?.asset).toHaveLength(240)
    expect(parsed?.message).toHaveLength(200)
  })
})

describe('anomalyKindOfStatus', () => {
  it('classifies failure statuses and ignores successes and redirects', () => {
    expect(anomalyKindOfStatus(404)).toBe('http-4xx')
    expect(anomalyKindOfStatus(403)).toBe('http-4xx')
    expect(anomalyKindOfStatus(500)).toBe('http-5xx')
    expect(anomalyKindOfStatus(503)).toBe('http-5xx')
    expect(anomalyKindOfStatus(200)).toBeNull()
    expect(anomalyKindOfStatus(304)).toBeNull()
    expect(anomalyKindOfStatus(Number.NaN)).toBeNull()
  })
})

describe('isIgnoredPath', () => {
  it('drops scanner probes and analytics endpoints', () => {
    expect(isIgnoredPath('/.env')).toBe(true)
    expect(isIgnoredPath('/wp-config.php')).toBe(true)
    expect(isIgnoredPath('/logs/error.log')).toBe(true)
    expect(isIgnoredPath('/api/analytics/pageview')).toBe(true)
    expect(isIgnoredPath('/cdn-cgi/rum')).toBe(true)
    expect(isIgnoredPath('')).toBe(true)
  })

  it('keeps real site paths, including missing bundles and images', () => {
    expect(isIgnoredPath('/')).toBe(false)
    expect(isIgnoredPath('/shows/2959')).toBe(false)
    expect(isIgnoredPath('/series/wall')).toBe(false)
    expect(isIgnoredPath('/_nuxt/entry.DTcIlrpS.css')).toBe(false)
    expect(isIgnoredPath('/posters/hatsune-miku-x-kodo-2018.webp')).toBe(false)
    expect(isIgnoredPath('/api/v1/songs.json')).toBe(false)
  })
})

describe('normalizeServerAnomaly', () => {
  it('bounds status, method and message', () => {
    expect(
      normalizeServerAnomaly({
        kind: 'server-error',
        status: 999,
        path: '',
        method: 'get',
        message: 'x'.repeat(500),
      }),
    ).toEqual({
      kind: 'server-error',
      status: 500,
      path: '/',
      method: 'GET',
      message: 'x'.repeat(200),
    })
  })

  it('keeps a valid status and collapses whitespace in the message', () => {
    const row = normalizeServerAnomaly({
      kind: 'http-4xx',
      status: 404,
      path: '/missing',
      method: 'HEAD',
      message: 'Not\n  found',
    })
    expect(row.status).toBe(404)
    expect(row.message).toBe('Not found')
  })
})
