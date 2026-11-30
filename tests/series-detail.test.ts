import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../shared/i18n/locale.ts'
import { catalogForLocale } from '../shared/i18n/split-modules.ts'

describe('series detail tours list', () => {
  it('lists tours for the series and keeps the wall link off this page', () => {
    const page = readFileSync(new URL('../app/pages/series/[id].vue', import.meta.url), 'utf8')
    const rows = readFileSync(new URL('../shared/series-poster-rows.ts', import.meta.url), 'utf8')
    expect(page).toContain('buildSeriesPosterRows')
    expect(page).toContain('seriesPosterCards')
    expect(page).toContain('parseTours')
    expect(page).toContain("t('series.toursTitle')")
    expect(page).toContain("t('series.pageSummary'")
    expect(page).toContain("t('series.noTours')")
    expect(page).toContain('SeriesPosterList')
    // The wall button moved to the top of the homepage, so this page no longer links to it.
    expect(page).not.toContain('SERIES_WALL_PATH')
    expect(page).not.toContain('wallHref')
    expect(page).not.toContain('showPath')
    // Tour deep links keep series-scoped prev/next navigation.
    expect(rows).toContain("nav: 'series'")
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
