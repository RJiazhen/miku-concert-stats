import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../shared/i18n/locale.ts'
import { catalogForLocale } from '../shared/i18n/split-modules.ts'

describe('series detail tours list', () => {
  it('lists tours for the series via tourPath, not a flat showPath performance list', () => {
    const page = readFileSync(new URL('../app/pages/series/[id].vue', import.meta.url), 'utf8')
    expect(page).toContain('buildTourOverview')
    expect(page).toContain('parseTours')
    expect(page).toContain('tourPath')
    expect(page).toContain("nav: 'series'")
    expect(page).toContain("t('series.toursTitle')")
    expect(page).toContain("t('series.pageSummary'")
    expect(page).toContain("t('series.noTours')")
    expect(page).not.toContain('showPath')
    expect(page).not.toContain("t('series.performancesHeading')")
    expect(page).not.toContain("t('series.noPerformances')")
    for (const locale of LOCALES) {
      const messages = catalogForLocale(locale)
      expect(messages['series.toursTitle'].length).toBeGreaterThan(0)
      expect(messages['series.pageSummary']).toContain('{tours}')
      expect(messages['series.pageSummary']).toContain('{shows}')
      expect(messages['series.noTours'].length).toBeGreaterThan(0)
    }
    expect(catalogForLocale('en')['series.toursTitle']).toBe('Tours')
    expect(catalogForLocale('en')['series.pageSummary']).toBe(
      'Series page · {tours} tours · {shows} shows',
    )
    expect(catalogForLocale('zh')['series.toursTitle']).toBe('巡演')
    expect(catalogForLocale('zh')['series.pageSummary']).toBe(
      '系列主页 · {tours} 个巡演 · {shows} 个场次',
    )
  })
})
