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

/** EXPO regions and editions outside the shared city list, in Simplified and Traditional Chinese. */
const expoLabels: Record<string, [string, string]> = {
  Indonesia: ['印度尼西亚', '印尼'],
  Japan: ['日本', '日本'],
  'North America': ['北美', '北美'],
  China: ['中国', '中國'],
  Malaysia: ['马来西亚', '馬來西亞'],
  USA: ['美国', '美國'],
  Mexico: ['墨西哥', '墨西哥'],
  EUROPE: ['欧洲', '歐洲'],
  Canada: ['加拿大', '加拿大'],
  Online: ['线上', '線上'],
  'New Zealand': ['新西兰', '紐西蘭'],
  Australia: ['澳大利亚', '澳洲'],
  ASIA: ['亚洲', '亞洲'],
}

/** Keeps edition names distinct and formats multiple destinations as a Chinese list. */
const chineseExpoTitle = (name: string, locale: 'zh' | 'zh-Hant'): string => {
  const title = name.replace(/^HATSUNE /, '').replace(/^MIKU EXPO Rewind/, 'MIKU EXPO 2022 Rewind')
  return title.replace(/^(MIKU EXPO \d{4}) (?:in )?(.+?)(?: Tour)?$/, (_, prefix, suffix: string) => {
    const labels = suffix.split(' & ').map((part) =>
      expoLabels[part]?.[locale === 'zh' ? 0 : 1] ?? localizePlaceNames(part, placeNames, locale),
    )
    return prefix + ' ' + labels.join('、')
  })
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
    if ((locale.value === 'zh' || locale.value === 'zh-Hant') && name.startsWith('HATSUNE MIKU EXPO ')) {
      return chineseExpoTitle(name, locale.value)
    }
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
