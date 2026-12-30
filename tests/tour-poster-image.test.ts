// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import SeriesPosterList from '../app/components/SeriesPosterList.vue'
import TourPosterImage from '../app/components/TourPosterImage.vue'
import type { SeriesPosterCard } from '../shared/series-poster-rows.ts'

/** One series row without a poster, so the list has to fall back. */
const card = (id: string, posterSrc: string | null): SeriesPosterCard => ({
  id,
  label: id,
  seriesId: 1,
  seriesLabel: 'Series',
  dates: '2026',
  year: 2026,
  venues: [],
  locations: '—',
  locationList: [],
  shows: 1,
  hasSetlist: false,
  cancelled: false,
  performanceIds: [],
  posterSrc,
  posterOriginalSrc: null,
  posterAlt: id,
  posterKey: id,
  posterAspect: 0.72,
  href: `/tours/${id}`,
})

/** Mounts the poster component with the given source. */
const renderPoster = (src: string | null): VueWrapper =>
  mount(TourPosterImage, {
    props: { src, alt: 'Poster', name: 'MIKU WITH YOU 2026', subtitle: 'MIKU WITH YOU' },
  })

/** Mounts the series list with stubbed translations and badges. */
const renderList = (posterSrc: string | null): VueWrapper =>
  mount(SeriesPosterList, {
    props: { tours: [card('tour-a', posterSrc)] },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { UBadge: true },
      // Nuxt auto-imports are not available in the test runner.
      components: { TourPosterImage },
    },
  })

describe('poster placeholder fallback', () => {
  it('shows the placeholder with the tour name when no poster is configured', () => {
    const wrapper = renderPoster(null)
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.get('.poster-placeholder__name').text()).toBe('MIKU WITH YOU 2026')
    expect(wrapper.get('.poster-placeholder__subtitle').text()).toBe('MIKU WITH YOU')
    wrapper.unmount()
  })

  it('replaces a poster that fails to load with the same placeholder', async () => {
    const wrapper = renderPoster('/posters/missing.webp')
    expect(wrapper.find('img').exists()).toBe(true)
    await wrapper.get('img').trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.get('.poster-placeholder__name').text()).toBe('MIKU WITH YOU 2026')
    expect(wrapper.emitted('failed')).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps the series row usable when its poster is missing or fails to load', async () => {
    const missing = renderList(null)
    expect(missing.find('img').exists()).toBe(false)
    expect(missing.get('.poster-placeholder__name').text()).toBe('tour-a')
    missing.unmount()

    const broken = renderList('/posters/missing.webp')
    await broken.get('img').trigger('error')
    expect(broken.find('img').exists()).toBe(false)
    expect(broken.get('.poster-placeholder__name').text()).toBe('tour-a')
    broken.unmount()
  })
})
