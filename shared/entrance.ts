/**
 * Homepage session entrance: cover selection and timing for the loading
 * overlay and sequential page-element reveal.
 *
 * Cover art comes from the same tour-poster mapping as the homepage banner
 * (`buildRecentSetlistBannerSlides` → first slide with a poster). The sequence
 * runs once per browser session on `/` and is skipped when the user requests
 * reduced motion.
 */
import type { HomepagePosterRecord, HomepageSetlistSlide } from './homepage-carousel.ts'

/** sessionStorage key: set after the entrance has played (or been skipped as already done). */
export const HOMEPAGE_ENTRANCE_SESSION_KEY = 'miku-concert-stats-homepage-entrance'

/** How long the full-page loading overlay runs before sequential reveal begins. */
export const HOMEPAGE_LOADING_MS = 1600

/** Stagger between sequential homepage region fades after loading completes. */
export const HOMEPAGE_REVEAL_STAGGER_MS = 140

/** Duration of one region fade-in. */
export const HOMEPAGE_REVEAL_FADE_MS = 420

/** Ordered homepage regions revealed after the loading overlay. */
export const HOMEPAGE_ENTRANCE_REGIONS = [
  'header',
  'banner',
  'stats',
  'upcoming',
  'features',
] as const

/** One region id in the sequential reveal. */
export type HomepageEntranceRegion = (typeof HOMEPAGE_ENTRANCE_REGIONS)[number]

/** Cover chosen for the loading overlay, with the slide it came from. */
export type EntranceCover = {
  poster: HomepagePosterRecord
  performanceId: number
  name: string
}

/**
 * Picks the official poster for the loading overlay: the first banner slide
 * that already has a mapped tour poster. Returns null when no slide has art.
 */
export const entranceCoverFromSlides = (
  slides: readonly HomepageSetlistSlide[],
): EntranceCover | null => {
  for (const slide of slides) {
    if (slide.poster === null) continue
    return {
      poster: slide.poster,
      performanceId: slide.id,
      name: slide.name,
    }
  }
  return null
}

/**
 * True when this browser session should skip the entrance (already played).
 * Safe to call when `sessionStorage` is unavailable (SSR / private mode).
 */
export const hasHomepageEntrancePlayed = (
  storage: Pick<Storage, 'getItem'> | null | undefined,
): boolean => {
  if (storage === null || storage === undefined) return false
  try {
    return storage.getItem(HOMEPAGE_ENTRANCE_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Records that the homepage entrance finished for this session so in-app
 * navigations back to `/` do not replay it.
 */
export const markHomepageEntrancePlayed = (
  storage: Pick<Storage, 'setItem'> | null | undefined,
): void => {
  if (storage === null || storage === undefined) return
  try {
    storage.setItem(HOMEPAGE_ENTRANCE_SESSION_KEY, '1')
  } catch {
    // Ignore quota / private-mode failures; the worst case is a replay.
  }
}

/**
 * Delay in ms before a region starts fading in during the reveal phase.
 * Header is index 0.
 */
export const homepageRevealDelayMs = (region: HomepageEntranceRegion): number => {
  const index = HOMEPAGE_ENTRANCE_REGIONS.indexOf(region)
  return index <= 0 ? 0 : index * HOMEPAGE_REVEAL_STAGGER_MS
}

/**
 * Total time from reveal start until the last region fade has finished.
 */
export const homepageRevealTotalMs = (): number => {
  const lastIndex = HOMEPAGE_ENTRANCE_REGIONS.length - 1
  return lastIndex * HOMEPAGE_REVEAL_STAGGER_MS + HOMEPAGE_REVEAL_FADE_MS
}
