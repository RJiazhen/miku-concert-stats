import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  entranceCoverFromSlides,
  hasHomepageEntrancePlayed,
  homepageRevealDelayMs,
  homepageRevealTotalMs,
  markHomepageEntrancePlayed,
  HOMEPAGE_ENTRANCE_SESSION_KEY,
  HOMEPAGE_REVEAL_FADE_MS,
  HOMEPAGE_REVEAL_STAGGER_MS,
} from '../shared/entrance.ts'
import type { HomepageSetlistSlide } from '../shared/homepage-carousel.ts'

/** Builds a minimal banner slide for cover-selection tests. */
const slide = (
  id: number,
  posterSrc: string | null,
): HomepageSetlistSlide => ({
  id,
  href: `/shows/${id}`,
  name: `Concert ${id}`,
  seriesId: 82,
  seriesName: 'MIKU EXPO',
  seriesNumber: 2026,
  dates: '2026-11-27',
  showtime: null,
  venue: null,
  songCount: 20,
  estimatedSongDurationSeconds: null,
  poster:
    posterSrc === null
      ? null
      : {
          src: posterSrc,
          sourceUrl: 'https://example.test/poster',
          sourcePage: 'https://example.test/',
          sourceLabel: 'test',
          accessedAt: '2026-11-28',
          artistCredit: null,
          rightsNote: 'test',
        },
})

describe('entranceCoverFromSlides', () => {
  it('uses the first banner slide that already has a mapped poster', () => {
    const cover = entranceCoverFromSlides([
      slide(1, null),
      slide(12449, '/posters/miku-expo-2026-europe.webp'),
      slide(3, '/posters/other.webp'),
    ])
    expect(cover).toEqual({
      poster: expect.objectContaining({ src: '/posters/miku-expo-2026-europe.webp' }),
      performanceId: 12449,
      name: 'Concert 12449',
    })
  })

  it('returns null when no slide has a poster', () => {
    expect(entranceCoverFromSlides([slide(1, null), slide(2, null)])).toBeNull()
    expect(entranceCoverFromSlides([])).toBeNull()
  })
})

describe('homepage entrance session flag', () => {
  it('reads and writes the sessionStorage flag without throwing', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
    }
    expect(hasHomepageEntrancePlayed(storage)).toBe(false)
    markHomepageEntrancePlayed(storage)
    expect(store.get(HOMEPAGE_ENTRANCE_SESSION_KEY)).toBe('1')
    expect(hasHomepageEntrancePlayed(storage)).toBe(true)
    expect(hasHomepageEntrancePlayed(null)).toBe(false)
  })
})

describe('homepage reveal timing', () => {
  it('staggers regions and keeps reduced-motion callers able to skip via zero total when unused', () => {
    expect(homepageRevealDelayMs('header')).toBe(0)
    expect(homepageRevealDelayMs('banner')).toBe(HOMEPAGE_REVEAL_STAGGER_MS)
    expect(homepageRevealDelayMs('features')).toBe(4 * HOMEPAGE_REVEAL_STAGGER_MS)
    expect(homepageRevealTotalMs()).toBe(4 * HOMEPAGE_REVEAL_STAGGER_MS + HOMEPAGE_REVEAL_FADE_MS)
  })
})

describe('homepage entrance reduced motion wiring', () => {
  it('gates overlay and region CSS on prefers-reduced-motion and skips replay via sessionStorage', () => {
    const overlay = readFileSync(
      join(process.cwd(), 'app/components/HomepageLoadingOverlay.vue'),
      'utf8',
    )
    const composable = readFileSync(
      join(process.cwd(), 'app/composables/useHomepageEntrance.ts'),
      'utf8',
    )
    const css = readFileSync(join(process.cwd(), 'app/assets/css/main.css'), 'utf8')
    expect(overlay).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(composable).toContain('prefers-reduced-motion: reduce')
    expect(composable).toContain('hasHomepageEntrancePlayed')
    expect(composable).toContain('markHomepageEntrancePlayed')
  })
})
