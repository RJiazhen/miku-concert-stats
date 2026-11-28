import { computed, inject, onBeforeUnmount, provide, ref, type InjectionKey, type Ref } from 'vue'
import {
  HOMEPAGE_LOADING_MS,
  entranceCoverFromSlides,
  hasHomepageEntrancePlayed,
  homepageRevealDelayMs,
  homepageRevealTotalMs,
  markHomepageEntrancePlayed,
  type EntranceCover,
  type HomepageEntranceRegion,
} from '~~/shared/entrance.ts'
import type { HomepageSetlistSlide } from '~~/shared/homepage-carousel.ts'

/** Phases of the homepage session entrance. */
export type HomepageEntrancePhase = 'idle' | 'loading' | 'revealing' | 'done'

/** Shared entrance state provided by the home layout. */
export type HomepageEntranceApi = {
  phase: Ref<HomepageEntrancePhase>
  cover: Ref<EntranceCover | null>
  reducedMotion: Ref<boolean>
  /** True while content should stay invisible under the overlay / before reveal. */
  contentHidden: Ref<boolean>
  /** Starts the loading→reveal sequence once banner slides are known. */
  beginWithSlides: (slides: readonly HomepageSetlistSlide[]) => void
  /** CSS delay string for one homepage region during reveal. */
  revealDelay: (region: HomepageEntranceRegion) => string
  /** Whether a region should use the entrance fade class. */
  regionActive: (region: HomepageEntranceRegion) => boolean
}

const homepageEntranceKey: InjectionKey<HomepageEntranceApi> = Symbol('homepageEntrance')

/**
 * Creates and provides homepage entrance state for the home layout and page.
 * Call once from `layouts/home.vue`.
 */
export const provideHomepageEntrance = (): HomepageEntranceApi => {
  const phase = ref<HomepageEntrancePhase>('idle')
  const cover = ref<EntranceCover | null>(null)
  const reducedMotion = ref(false)
  const contentHidden = ref(false)
  let loadingTimer: ReturnType<typeof setTimeout> | undefined
  let revealTimer: ReturnType<typeof setTimeout> | undefined
  let started = false

  /** Reads prefers-reduced-motion and session skip flag on the client. */
  const readClientGates = (): { skip: boolean; reduce: boolean } => {
    if (!import.meta.client) return { skip: true, reduce: true }
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const skip = hasHomepageEntrancePlayed(window.sessionStorage) || reduce
    return { skip, reduce }
  }

  /** Clears pending timers when the layout unmounts. */
  const clearTimers = (): void => {
    if (loadingTimer !== undefined) {
      clearTimeout(loadingTimer)
      loadingTimer = undefined
    }
    if (revealTimer !== undefined) {
      clearTimeout(revealTimer)
      revealTimer = undefined
    }
  }

  /** Finishes the sequence and records the session flag. */
  const finish = (): void => {
    clearTimers()
    phase.value = 'done'
    contentHidden.value = false
    if (import.meta.client) markHomepageEntrancePlayed(window.sessionStorage)
  }

  /**
   * Begins loading→reveal when slides are ready. No-ops on SSR, reduced
   * motion, a prior session play, or a second call in the same mount.
   */
  const beginWithSlides = (slides: readonly HomepageSetlistSlide[]): void => {
    if (!import.meta.client) return
    if (started) return
    started = true
    const { skip, reduce } = readClientGates()
    reducedMotion.value = reduce
    if (skip) {
      cover.value = entranceCoverFromSlides(slides)
      finish()
      return
    }
    cover.value = entranceCoverFromSlides(slides)
    contentHidden.value = true
    phase.value = 'loading'
    loadingTimer = setTimeout(() => {
      phase.value = 'revealing'
      contentHidden.value = false
      revealTimer = setTimeout(() => {
        finish()
      }, homepageRevealTotalMs())
    }, HOMEPAGE_LOADING_MS)
  }

  /** Delay CSS value for a region; zero when not in the reveal phase. */
  const revealDelay = (region: HomepageEntranceRegion): string => {
    if (phase.value !== 'revealing' && phase.value !== 'done') return '0ms'
    if (reducedMotion.value || phase.value === 'done') return '0ms'
    return `${homepageRevealDelayMs(region)}ms`
  }

  /** Whether the region should animate its entrance this session. */
  const regionActive = (region: HomepageEntranceRegion): boolean => {
    void region
    return phase.value === 'revealing' && !reducedMotion.value
  }

  onBeforeUnmount(clearTimers)

  const api: HomepageEntranceApi = {
    phase,
    cover,
    reducedMotion,
    contentHidden,
    beginWithSlides,
    revealDelay,
    regionActive,
  }
  provide(homepageEntranceKey, api)
  return api
}

/**
 * Reads homepage entrance state from the home layout. Returns null outside
 * that layout (other pages must not depend on it).
 */
export const useHomepageEntrance = (): HomepageEntranceApi | null =>
  inject(homepageEntranceKey, null)

/**
 * Convenience: opacity/visibility helpers for a named region.
 */
export const useEntranceRegion = (region: HomepageEntranceRegion) => {
  const entrance = useHomepageEntrance()
  const hidden = computed(() => entrance?.contentHidden.value === true)
  const revealing = computed(() => entrance?.regionActive(region) === true)
  const delay = computed(() => entrance?.revealDelay(region) ?? '0ms')
  return { hidden, revealing, delay }
}
