/**
 * Tour facts for the dialog, joined to the posters by id.
 *
 * The demo ships artwork only, so the series label, tour name, dates, shows, cities and the
 * tour link come from a snapshot exported out of the parent `miku-concert-stats` project
 * (`scripts/export-tour-metadata.mjs`). Every text value stores all five languages, so the
 * dialog can switch language without a request.
 */

import tourMetadata from './data/tour-metadata.json'
import { activeLocale, t, type Locale } from './i18n'
import type { Poster } from './wall/types'

/** One value per supported language. */
type PerLocale<T> = Record<Locale, T>

/** One poster's tour, as exported from the site this wall comes from. */
type TourInfo = {
  tourId: string
  /** Absolute link to the tour page on the site. */
  href: string
  shows: number
  hasSetlist: boolean
  cancelled: boolean
  /** `YYYY-MM-DD` or `start/end`, null when every stop is undated. */
  dates: string | null
  label: PerLocale<string>
  series: PerLocale<string>
  cities: PerLocale<string[]>
}

/** The committed snapshot, keyed by poster id. */
const tours = (tourMetadata as { tours: Record<string, TourInfo> }).tours

/** Returns the tour behind a poster, or null when the snapshot has no record for it. */
const tourInfoFor = (poster: Poster | null): TourInfo | null =>
  poster === null ? null : tours[poster.id] ?? null

/** Returns one localized field, falling back to the catalog text when a language is missing. */
const localized = <T>(values: PerLocale<T> | undefined, fallback: T): T => {
  if (values === undefined) return fallback
  return values[activeLocale.value] ?? values.ja ?? fallback
}

/** Tour name in the active language; the poster file name is the last resort. */
export const tourLabelOf = (poster: Poster): string => {
  const info = tourInfoFor(poster)
  return info === null ? poster.title : localized(info.label, poster.title)
}

/** Series name in the active language, empty when the snapshot has no record. */
export const tourSeriesOf = (poster: Poster | null): string => {
  const info = tourInfoFor(poster)
  return info === null ? '' : localized(info.series, '')
}

/** City labels for the dialog's locations row. */
export const tourCitiesOf = (poster: Poster | null): string[] => {
  const info = tourInfoFor(poster)
  return info === null ? [] : localized(info.cities, [])
}

/** Calendar range as the site prints it, falling back to an undated marker. */
export const tourDatesOf = (poster: Poster | null): string => tourInfoFor(poster)?.dates ?? t('poster.undated')

/** Show count, or null when the snapshot has no record. */
export const tourShowsOf = (poster: Poster | null): number | null => tourInfoFor(poster)?.shows ?? null

/** Tour page the dialog's primary action opens. */
export const tourHrefOf = (poster: Poster | null): string | null => tourInfoFor(poster)?.href ?? null

/** Whether the tour has no setlist anywhere, so the dialog can say so. */
export const tourHasNoSetlist = (poster: Poster | null): boolean => tourInfoFor(poster)?.hasSetlist === false

/** Whether every stop of the tour was cancelled. */
export const tourIsCancelled = (poster: Poster | null): boolean => tourInfoFor(poster)?.cancelled === true

/** The widest encode available, which is what the dialog and the flight show. */
export const displaySourceOf = (poster: Poster): string => poster.srcHigh ?? poster.src
