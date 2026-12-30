/**
 * Homepage tours sorted by eligible stop date. Include started stops with setlists
 * from the past year and upcoming stops within one calendar month.
 *
 * Poster art is resolved tour → `data/tour-posters.json` (via 演出 → tour when
 * looking up from a performance id). Packaged previews live under
 * `public/posters/`; retained originals under `public/posters/originals/`
 * (fullscreen). This module also owns the poster provenance helpers: the source
 * link printed next to a poster and the absolute image URL used for the social
 * preview.
 */
import tourPostersFile from '../data/tour-posters.json'
import toursFile from '../data/tours.json'
import { performanceHeaderFacts } from './performance-header.ts'
import { derivedItemsByShow } from './performance-setlist-query.ts'
import { buildRecentConcerts, buildUpcomingConcerts } from './homepage.ts'
import { SITE_URL } from './site.ts'
import { parseTours, tourForPerformance, tourPath, type Tour, type TourIndex } from './tours.ts'
import type { Catalog, PerformanceRow, PerformanceShowSetlistItemRow } from './types.ts'

/** Default number of tour slides the homepage banner can show. */
export const SETLIST_CAROUSEL_LIMIT = 5

/** Idle interval before the homepage banner advances one slide, including after the last interaction. */
export const SETLIST_BANNER_AUTOPLAY_MS = 5000

/** Duration of the horizontal slide motion when reduced motion is not requested. */
export const SETLIST_BANNER_SLIDE_MS = 500

/** Positions used to stack the current, outgoing, and parked slides. */
export type BannerSlidePositionState = {
  current: number
  previous: number | null
  direction: 1 | -1
  /**
   * How many slide widths this transition travels. `1` is a normal adjacent
   * move; indicator jumps use the linear index distance (2+ when skipping).
   */
  steps?: number
  /** Total slide count; required when `steps` is greater than 1. */
  count?: number
}

/**
 * Signed step count from `from` to `to` in slide-index order (no ring wrap).
 * Indicator jumps stay inside the deck: 0→4 scrolls through 1,2,3 — never 0→4
 * the short way around the ends. `count` is accepted for call-site symmetry.
 */
export const bannerSlideStepDelta = (from: number, to: number, _count?: number): number =>
  to - from

/** Horizontal offset, in percentages of slide width, for one stacked slide. */
export const bannerSlideOffsetPercent = (
  index: number,
  state: BannerSlidePositionState,
): number => {
  const steps = state.steps ?? 1
  if (steps <= 1 || state.previous === null || state.count === undefined || state.count < 2) {
    if (index === state.current) return 0
    if (state.previous !== null && index === state.previous) {
      return state.direction === 1 ? -100 : 100
    }
    return state.direction === 1 ? 100 : -100
  }

  const count = state.count
  if (index === state.current) return 0

  // Distance behind `current` along the travel path (toward `previous`).
  const behind =
    state.direction === 1
      ? (state.current - index + count) % count
      : (index - state.current + count) % count
  // Distance ahead of `previous` along the travel path (toward `current`).
  const fromPrevious =
    state.direction === 1
      ? (index - state.previous + count) % count
      : (state.previous - index + count) % count

  if (fromPrevious <= steps) {
    return state.direction === 1 ? -behind * 100 : behind * 100
  }
  // Off the travel path: park on the incoming side past the jump.
  return state.direction === 1 ? steps * 100 : -steps * 100
}

/**
 * Off-screen start side the incoming slide must travel from.
 * Multi-slide jumps park farther out by `steps` widths.
 */
export const bannerIncomingStartPercent = (direction: 1 | -1, steps = 1): number =>
  direction === 1 ? 100 * steps : -100 * steps

/**
 * Park offsets before a multi-slide animation: each slide on the path sits at
 * its strip position relative to `from`, so the settle shift paints intermediates.
 */
export const bannerSlideParkOffsetPercent = (
  index: number,
  from: number,
  direction: 1 | -1,
  steps: number,
  count: number,
): number => {
  if (index === from) return 0
  if (steps <= 1 || count < 2) {
    return bannerIncomingStartPercent(direction, steps)
  }
  const ahead =
    direction === 1 ? (index - from + count) % count : (from - index + count) % count
  if (ahead > 0 && ahead <= steps) {
    return direction === 1 ? ahead * 100 : -ahead * 100
  }
  return bannerIncomingStartPercent(direction, steps)
}

/** How far back a concert date may fall and still count as recently held. */
export const RECENT_SETLIST_BANNER_LOOKBACK_MONTHS = 12

/** Page body column width in rem (`--container-body` / `max-w-body`). */
export const BODY_COLUMN_REM = 72

/** Homepage banner stage min-height below `sm` (`min-h-[24rem]`). */
export const SETLIST_BANNER_STAGE_HEIGHT_REM = 24

/** Homepage banner stage min-height from `sm` (`sm:min-h-[28rem]`). */
export const SETLIST_BANNER_STAGE_HEIGHT_SM_REM = 28

/**
 * Homepage banner stage aspect ratio (width ÷ height) for a viewport width.
 * Mirrors `.banner-root` (`max-w-body` + `px-4` / `sm:px-6`) over the stage
 * min-heights so the Y-offset tuner crops like the live carousel.
 */
export const homepageBannerStageAspectRatio = (
  viewportWidthPx: number,
  remPx = 16,
): number => {
  const sm = viewportWidthPx >= 640
  const padXRem = sm ? 1.5 : 1
  const heightRem = sm ? SETLIST_BANNER_STAGE_HEIGHT_SM_REM : SETLIST_BANNER_STAGE_HEIGHT_REM
  const rootWidth = Math.min(viewportWidthPx, BODY_COLUMN_REM * remPx)
  const stageWidth = Math.max(1, rootWidth - padXRem * 2 * remPx)
  return stageWidth / (heightRem * remPx)
}

/**
 * One poster asset for a tour: compressed preview (`src`) plus retained original
 * (`originalSrc`) for fullscreen. Provenance stays on the record.
 */
export type HomepagePosterRecord = {
  /** Packaged WebP (or other) preview under `public/posters/`. */
  src: string
  /** Uncompressed original under `public/posters/originals/`. */
  originalSrc: string
  sourceUrl: string
  sourcePage: string
  sourceLabel: string
  accessedAt: string
  artistCredit: string | null
  rightsNote: string
  /**
   * Vertical focal point for homepage carousel `object-fit: cover`, as a CSS
   * `object-position` Y percent (0 = top, 50 = center, 100 = bottom). Omitted
   * or null means the default top crop.
   */
  carouselYPercent?: number | null
}

/** Default carousel cover Y percent — matches the former Tailwind `object-top`. */
export const DEFAULT_CAROUSEL_Y_PERCENT = 0

/**
 * Clamps a poster’s carousel Y percent into `[0, 100]`, falling back to the
 * default top focal point when missing or non-finite.
 */
export const carouselYPercentOf = (
  poster: Pick<HomepagePosterRecord, 'carouselYPercent'> | null | undefined,
): number => {
  const raw = poster?.carouselYPercent
  if (raw == null || !Number.isFinite(raw)) return DEFAULT_CAROUSEL_Y_PERCENT
  return Math.min(100, Math.max(0, raw))
}

/**
 * CSS `object-position` for a carousel poster cover (`50% <y>%`).
 */
export const carouselPosterObjectPosition = (
  poster: Pick<HomepagePosterRecord, 'carouselYPercent'> | null | undefined,
): string => `50% ${carouselYPercentOf(poster)}%`

/** Tour poster registry entry; may list several assets (page shows the first). */
export type TourPosterEntry = {
  posters: HomepagePosterRecord[]
}

/** Legacy single-poster mapping (pre multi-poster registry). */
type LegacyHomepagePosterRecord = Omit<HomepagePosterRecord, 'originalSrc'> & {
  originalSrc?: string
}

/** Shape of `data/tour-posters.json`. */
export type TourPostersFile = {
  version: number
  tours: Record<string, TourPosterEntry | LegacyHomepagePosterRecord>
}

/** One homepage carousel slide, ready for the Vue view. */
export type HomepageSetlistSlide = {
  /** Tour registry id (slug). */
  id: string
  href: string
  /** Registry tour name; the carousel localizes it with `seriesName` for the active language. */
  name: string
  seriesId: number
  /** Catalog series name, used as the label to translate inside `name`. */
  seriesName: string
  /** Tour calendar span across catalog stops; null when undated. */
  dates: string | null
  /** Catalog stop count for this tour (present in the catalog). */
  stopCount: number
  /**
   * Local start time when the tour has exactly one catalog stop that records
   * one; otherwise null (multi-stop tours omit a single showtime).
   */
  showtime: string | null
  /**
   * Venue when the tour has exactly one catalog stop; otherwise null so a
   * multi-city tour does not pretend to have one venue.
   */
  venue: string | null
  /** Song count from the newest eligible stop, if known. */
  songCount: number | null
  /** Estimated duration from the newest eligible stop, if known. */
  estimatedSongDurationSeconds: number | null
  poster: HomepagePosterRecord | null
}

const defaultPosters = tourPostersFile as TourPostersFile
const defaultTours = parseTours(toursFile)

/**
 * UTC calendar date `months` before `now`, in `YYYY-MM-DD`, matching the
 * day-precision fallback already used when a concert has no timezone.
 */
export const utcCalendarDateMonthsAgo = (now: Date, months: number): string => {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, now.getUTCDate()))
  return date.toISOString().slice(0, 10)
}

/** Inclusive UTC horizon, clamping dates such as January 31 to February's last day. */
const nextMonthCutoff = (now: Date): string => {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0))
  end.setUTCDate(Math.min(now.getUTCDate(), end.getUTCDate()))
  return end.toISOString().slice(0, 10)
}

/** True when the concert's last recorded night is on or after the cutoff date. */
export const isWithinRecentLookback = (
  performance: Pick<PerformanceRow, 'start_date' | 'end_date'>,
  cutoff: string,
): boolean => {
  const last = performance.end_date?.trim() || performance.start_date
  return last !== null && last !== '' && last >= cutoff
}

/**
 * Normalizes a tour poster registry value to an ordered poster list.
 * Legacy single-object rows become a one-element list; `originalSrc` falls
 * back to `src` when missing.
 */
export const postersForTourEntry = (
  entry: TourPosterEntry | LegacyHomepagePosterRecord | null | undefined,
): HomepagePosterRecord[] => {
  if (entry == null) return []
  if ('posters' in entry && Array.isArray(entry.posters)) {
    return entry.posters.map((poster) => ({
      ...poster,
      originalSrc: poster.originalSrc || poster.src,
    }))
  }
  const legacy = entry as LegacyHomepagePosterRecord
  return [
    {
      src: legacy.src,
      originalSrc: legacy.originalSrc || legacy.src,
      sourceUrl: legacy.sourceUrl,
      sourcePage: legacy.sourcePage,
      sourceLabel: legacy.sourceLabel,
      accessedAt: legacy.accessedAt,
      artistCredit: legacy.artistCredit,
      rightsNote: legacy.rightsNote,
      carouselYPercent: legacy.carouselYPercent,
    },
  ]
}

/** All poster assets for a tour id (empty when unmapped). */
export const postersForTour = (
  tourId: string,
  posters: TourPostersFile = defaultPosters,
): HomepagePosterRecord[] => postersForTourEntry(posters.tours[tourId])

/** Primary poster for single-image surfaces such as the carousel. */
export const posterForTour = (
  tourId: string,
  posters: TourPostersFile = defaultPosters,
): HomepagePosterRecord | null => postersForTour(tourId, posters)[0] ?? null

/**
 * Looks up a poster by 演出 → tour → tour poster. Never guesses a filename
 * from the performance id alone.
 */
export const posterForPerformance = (
  performanceId: number,
  posters: TourPostersFile = defaultPosters,
  tours: TourIndex = defaultTours,
): HomepagePosterRecord | null => {
  const tour = tourForPerformance(tours, performanceId)
  if (tour === null) return null
  return posterForTour(tour.id, posters)
}

/**
 * Link target of a poster's source: the recorded source page first, then the
 * direct image URL. `null` when the record carries neither, so the UI can hide
 * the source link instead of pointing nowhere.
 */
export const posterSourceHref = (
  poster: Pick<HomepagePosterRecord, 'sourceUrl' | 'sourcePage'> | null | undefined,
): string | null => {
  const page = poster?.sourcePage?.trim() ?? ''
  if (page !== '') return page
  const url = poster?.sourceUrl?.trim() ?? ''
  return url === '' ? null : url
}

/**
 * Absolute public URL of a poster image, used by the social preview
 * (`og:image` / `twitter:image`). `null` when the tour has no poster, so the
 * page never emits an image tag with an empty or relative URL.
 */
export const posterSocialImageUrl = (
  poster: Pick<HomepagePosterRecord, 'src'> | null | undefined,
  siteUrl: string = SITE_URL,
): string | null => {
  const src = poster?.src?.trim() ?? ''
  if (src === '') return null
  if (/^https?:\/\//i.test(src)) return src
  return `${siteUrl.replace(/\/+$/, '')}/${src.replace(/^\/+/, '')}`
}

/** Whether a poster source link points at another site. */
export const isExternalPosterSource = (href: string): boolean => /^https?:\/\//i.test(href)

/** Curated source row count when present, otherwise the first 场次 item count. */
const songCountOf = (catalog: Catalog, performanceId: number): number | null => {
  const row = catalog.performanceSetlists.find((entry) => entry.performance_id === performanceId)
  if (row !== undefined && row.source_row_count > 0) return row.source_row_count
  const shows = derivedItemsByShow(catalog, performanceId)
  const first = firstShowItems(shows)
  return first.length > 0 ? first.length : null
}

/** Stable first 场次: sorted by show_key so two-night runs do not swap. */
const firstShowItems = (
  shows: ReturnType<typeof derivedItemsByShow>,
): PerformanceShowSetlistItemRow[] => {
  const keys = [...shows.keys()].sort()
  const firstKey = keys[0]
  return firstKey === undefined ? [] : (shows.get(firstKey) ?? [])
}

/**
 * Sums recording lengths of the first 场次 programme. Medley rows use their
 * component songs. Returns null when any listed song lacks `length_seconds`,
 * so a partial sum is never shown as a complete estimate.
 */
export const estimatedSongDurationSeconds = (catalog: Catalog, performanceId: number): number | null => {
  const items = firstShowItems(derivedItemsByShow(catalog, performanceId))
  if (items.length === 0) return null
  const songsById = new Map(catalog.songs.map((song) => [song.id, song]))
  const medleySongs = new Map<number, number[]>()
  for (const row of catalog.medleySongs) {
    const ids = medleySongs.get(row.medley_id) ?? []
    ids.push(row.song_id)
    medleySongs.set(row.medley_id, ids)
  }
  const songLength = (songId: number): number | null => {
    const length = songsById.get(songId)?.length_seconds
    return length === undefined || length === null || length <= 0 ? null : length
  }
  let total = 0
  for (const item of items) {
    if (item.song_id !== null) {
      const length = songLength(item.song_id)
      if (length === null) return null
      total += length
      continue
    }
    if (item.medley_id !== null) {
      const members = medleySongs.get(item.medley_id)
      if (members === undefined || members.length === 0) return null
      for (const songId of members) {
        const length = songLength(songId)
        if (length === null) return null
        total += length
      }
      continue
    }
    return null
  }
  return total
}

/** Splits a duration into hours and leftover minutes, rounding to the nearest minute. */
export const splitDuration = (seconds: number): { hours: number; minutes: number } => {
  const minutes = Math.round(seconds / 60)
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 }
}

/** Formats a tour’s date span from the earliest and latest stop starts. */
const tourDateLabel = (firstDate: string | null, lastDate: string | null): string | null => {
  if (firstDate === null) return null
  if (lastDate === null || lastDate === firstDate) return firstDate
  return `${firstDate} – ${lastDate}`
}

/**
 * Calendar span across a tour’s catalog stops, falling back to registry
 * original dates when every stop is undated (cancelled tours).
 */
export const tourSlideDates = (
  catalog: Catalog,
  tour: Tour,
): string | null => {
  const byId = new Map(catalog.performances.map((row) => [row.id, row]))
  let firstDate: string | null = null
  let lastDate: string | null = null
  for (const performanceId of tour.performanceIds) {
    const performance = byId.get(performanceId)
    const date = performance?.start_date?.trim() || null
    if (date === null || date === '') continue
    if (firstDate === null || date.localeCompare(firstDate) < 0) firstDate = date
    if (lastDate === null || date.localeCompare(lastDate) > 0) lastDate = date
  }
  if (firstDate === null && tour.originalFirstDate !== undefined) {
    firstDate = tour.originalFirstDate
    lastDate = tour.originalLastDate ?? tour.originalFirstDate
  }
  return tourDateLabel(firstDate, lastDate)
}

/** Builds one slide from a tour, using the newest eligible stop for setlist facts. */
const slideFromTour = (
  catalog: Catalog,
  tour: Tour,
  representative: PerformanceRow,
  posters: TourPostersFile,
): HomepageSetlistSlide => {
  const byId = new Map(catalog.performances.map((row) => [row.id, row]))
  const stops = tour.performanceIds
    .map((id) => byId.get(id))
    .filter((row): row is PerformanceRow => row !== undefined)
  const single = stops.length === 1 ? stops[0]! : null
  const facts = single !== null ? performanceHeaderFacts(single) : null
  const seriesName = catalog.series.find((row) => row.id === tour.seriesId)?.name ?? ''
  return {
    id: tour.id,
    href: tourPath(tour.id),
    name: tour.name,
    seriesId: tour.seriesId,
    seriesName,
    // Single-stop tours keep the performance date range (including end_date);
    // multi-stop tours use the first–last stop start span.
    dates: facts?.dates ?? tourSlideDates(catalog, tour),
    stopCount: stops.length,
    showtime: facts?.showtime ?? null,
    venue: facts?.venue ?? null,
    songCount: songCountOf(catalog, representative.id),
    estimatedSongDurationSeconds: estimatedSongDurationSeconds(catalog, representative.id),
    poster: posterForTour(tour.id, posters),
  }
}

/** Merge both windows before deduplicating tours and applying the slide limit. */
export const buildRecentSetlistBannerSlides = (
  catalog: Catalog,
  options: {
    posters?: TourPostersFile
    tours?: TourIndex
    limit?: number
    lookbackMonths?: number
    now?: Date
  } = {},
): HomepageSetlistSlide[] => {
  const posters = options.posters ?? defaultPosters
  const tours = options.tours ?? defaultTours
  const limit = options.limit ?? SETLIST_CAROUSEL_LIMIT
  const lookbackMonths = options.lookbackMonths ?? RECENT_SETLIST_BANNER_LOOKBACK_MONTHS
  const now = options.now ?? new Date()
  const cutoff = utcCalendarDateMonthsAgo(now, lookbackMonths)
  const performances = new Map(catalog.performances.map((row) => [row.id, row]))
  const recent = buildRecentConcerts(catalog, catalog.performances.length, now)
  const horizon = nextMonthCutoff(now)
  const upcoming = buildUpcomingConcerts(catalog, now).filter((row) => row.startDate <= horizon)
  const candidates = [...recent, ...upcoming].sort(
    (a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id,
  )
  const seenTours = new Set<string>()
  const slides: HomepageSetlistSlide[] = []
  for (const row of candidates) {
    const performance = performances.get(row.id)
    if (performance === undefined || !isWithinRecentLookback(performance, cutoff)) continue
    const tour = tourForPerformance(tours, performance.id)
    if (tour === null || seenTours.has(tour.id)) continue
    seenTours.add(tour.id)
    slides.push(slideFromTour(catalog, tour, performance, posters))
    if (slides.length >= limit) break
  }
  return slides
}

/** Inputs that decide whether the homepage banner may auto-advance. */
export type BannerAutoplayState = {
  mounted: boolean
  slideCount: number
  reducedMotion: boolean
  pointerHeld: boolean
  keyHeld: boolean
  pageHidden: boolean
}

/**
 * Autoplay runs only after client mount, with at least two slides, when the
 * user has not requested reduced motion, no pointer/touch or key is held, and
 * the page is visible. Hover and lingering focus do not block it.
 */
export const bannerAutoplayEnabled = (state: BannerAutoplayState): boolean =>
  state.mounted &&
  state.slideCount > 1 &&
  !state.reducedMotion &&
  !state.pointerHeld &&
  !state.keyHeld &&
  !state.pageHidden

