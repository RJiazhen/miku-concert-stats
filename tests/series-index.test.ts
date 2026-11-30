import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../shared/i18n/locale.ts'
import { catalogForLocale } from '../shared/i18n/split-modules.ts'
import {
  HOMEPAGE_STAT_TILE_HREFS,
  SERIES_INDEX_PATH,
  SERIES_PAGE_HEADING_IDS,
  SERIES_WALL_PATH,
} from '../shared/homepage.ts'

describe('series index headings', () => {
  it('keeps the series table and links tours to the immersive wall tab', () => {
    const page = readFileSync(new URL('../app/pages/series/index.vue', import.meta.url), 'utf8')
    const table = readFileSync(new URL('../app/components/TableSection.vue', import.meta.url), 'utf8')
    expect(page).toContain('SERIES_PAGE_HEADING_IDS')
    expect(page).toContain(':heading-id="SERIES_PAGE_HEADING_IDS.series"')
    expect(page).toContain(":title=\"t('series.tableTitle')\"")
    expect(page).toContain('SERIES_PAGE_HEADING_IDS.tours')
    expect(page).toContain("t('series.toursTitle')")
    // The wall button lives at the top of the homepage now, not in this page.
    expect(page).not.toContain('SERIES_WALL_PATH')
    expect(page).not.toContain('wallHref')
    expect(page).toContain('SeriesPosterList')
    expect(page).not.toContain('SeriesPosterWall')
    const seriesHeading = page.indexOf(':heading-id="SERIES_PAGE_HEADING_IDS.series"')
    const toursHeading = page.indexOf('SERIES_PAGE_HEADING_IDS.tours')
    expect(seriesHeading).toBeGreaterThan(-1)
    expect(toursHeading).toBeGreaterThan(seriesHeading)
    expect(table).toContain('headingId?: string')
    expect(table).toContain(':id="headingId || undefined"')
    expect(SERIES_PAGE_HEADING_IDS.series).toBe('series')
    expect(SERIES_PAGE_HEADING_IDS.tours).toBe('tours')
    expect(SERIES_WALL_PATH).toBe('/series/wall')
    expect(HOMEPAGE_STAT_TILE_HREFS.series).toBe(`${SERIES_INDEX_PATH}#${SERIES_PAGE_HEADING_IDS.series}`)
    expect(HOMEPAGE_STAT_TILE_HREFS.performances).toBe(
      `${SERIES_INDEX_PATH}#${SERIES_PAGE_HEADING_IDS.tours}`,
    )
    for (const locale of LOCALES) {
      const messages = catalogForLocale(locale)
      expect(messages['series.tableTitle'].length).toBeGreaterThan(0)
      expect(messages['series.toursTitle'].length).toBeGreaterThan(0)
      expect(messages['series.wallPageTitle'].length).toBeGreaterThan(0)
      expect(messages['series.openWallTab'].length).toBeGreaterThan(0)
    }
    expect(catalogForLocale('en')['series.tableTitle']).toBe('Series')
    expect(catalogForLocale('en')['series.toursTitle']).toBe('Tours')
    expect(catalogForLocale('zh')['series.tableTitle']).toBe('系列')
    expect(catalogForLocale('zh')['series.toursTitle']).toBe('巡演')
  })
})
