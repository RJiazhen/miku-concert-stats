// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AdminAnomalyStats from '../app/components/AdminAnomalyStats.vue'
import type { AdminAnomaliesConfigured } from '../shared/admin.ts'
import { ANOMALY_KINDS, type AnomalyKind } from '../shared/anomalies.ts'

/** All-zero per-kind counts, the shape the API always returns. */
const zeroCounts = (): Record<AnomalyKind, number> => {
  return {
    'server-error': 0,
    'http-5xx': 0,
    'http-4xx': 0,
    'asset-missing': 0,
    'client-error': 0,
  }
}

/** Builds a small overview with one row in every section. */
const overviewOf = (overrides: Partial<AdminAnomaliesConfigured> = {}): AdminAnomaliesConfigured => {
  const kinds = ANOMALY_KINDS.map((kind) => ({
    kind,
    count: kind === 'http-4xx' ? 5 : kind === 'asset-missing' ? 2 : 0,
  }))
  return {
    configured: true,
    days: 7,
    from: '2026-11-26',
    to: '2026-12-02',
    host: 'miku-concert-stats.rjiazhen.top',
    total: 7,
    kinds,
    statuses: [
      { status: 404, count: 4 },
      { status: 500, count: 1 },
    ],
    daily: [
      {
        date: '2026-12-02',
        total: 7,
        counts: { ...zeroCounts(), 'http-4xx': 5, 'asset-missing': 2 },
      },
    ],
    topPaths: [{ path: '/posters/missing.webp', kind: 'http-4xx', count: 3 }],
    topMessages: [{ message: 'Failed to fetch', kind: 'asset-missing', count: 2 }],
    recent: [
      {
        time: '2026-12-02 10:00:00',
        kind: 'asset-missing',
        status: 0,
        path: '/series/wall',
        method: 'GET',
        message: 'Failed to fetch dynamically imported module',
        source: 'client',
        country: 'CN',
        asset: '/_nuxt/old.js',
      },
    ],
    ...overrides,
  }
}

/** Nuxt UI components the block uses, stubbed so the markup renders without the Nuxt runtime. */
const globalStubs = {
  UCard: { template: '<div><slot /></div>' },
  UBadge: { template: '<span><slot /></span>' },
  UIcon: true,
  UChart: true,
}

describe('AdminAnomalyStats', () => {
  it('renders kind counts, paths, messages and the newest sample', () => {
    const wrapper = mount(AdminAnomalyStats, { props: { overview: overviewOf() }, global: { stubs: globalStubs } })
    const text = wrapper.text()

    expect(text).toContain('异常总数')
    expect(text).toContain('资源加载失败')
    expect(text).toContain('/posters/missing.webp')
    expect(text).toContain('Failed to fetch')
    expect(text).toContain('/series/wall')
    expect(text).toContain('/_nuxt/old.js')
    expect(text).toContain('浏览器上报')
    expect(text).toContain('CN')
  })

  it('shows the empty state instead of a chart when nothing was recorded', () => {
    const empty = overviewOf({
      total: 0,
      kinds: ANOMALY_KINDS.map((kind) => ({ kind, count: 0 })),
      statuses: [],
      daily: [],
      topPaths: [],
      topMessages: [],
      recent: [],
    })
    const wrapper = mount(AdminAnomalyStats, { props: { overview: empty }, global: { stubs: globalStubs } })
    const text = wrapper.text()

    expect(text).toContain('区间内没有记录到异常')
    expect(text).not.toContain('Failed to fetch')
  })
})
