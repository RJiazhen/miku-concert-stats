import { localizePlaceNames } from '~~/shared/place-names.ts'
import { localizeSeriesInName } from '~~/shared/series-titles.ts'
import { placeNames } from './usePlaceNames.ts'
import { seriesTitles } from './useSeriesTitles.ts'
import { useLocale } from './useLocale.ts'

/** A four-digit year inside a tour name, which the series label also carries. */
const SERIES_YEAR = /(?:19|20)\d{2}/

/** Series year printed in a tour name, used to match the label with its year attached. */
const seriesYearOf = (name: string): number | null => {
  const match = name.match(SERIES_YEAR)
  if (match === null) return null
  const year = Number(match[0])
  return Number.isFinite(year) ? year : null
}

/**
 * Localizes tour names for the wall and the series pages.
 *
 * A tour name is the series label plus its year and stops (`初音ミク「マジカルミライ 2024」`,
 * `HATSUNE MIKU EXPO 2024 North America`), so the same rules that translate a performance name
 * apply: the series label first, then the place names. Japanese keeps the registry text, and a
 * language without a checked translation keeps it too.
 */
export const useTourTitles = () => {
  const { locale } = useLocale()

  /** Registry tour name in the active language; the caller supplies the series name for it. */
  const localizeTourName = (name: string, seriesName: string): string => {
    if (locale.value === 'ja' || locale.value === 'ko') return name
    const withSeries = localizeSeriesInName(
      name,
      seriesName,
      seriesYearOf(name),
      seriesTitles,
      locale.value,
    )
    return localizePlaceNames(withSeries, placeNames, locale.value)
  }

  return { localizeTourName }
}
