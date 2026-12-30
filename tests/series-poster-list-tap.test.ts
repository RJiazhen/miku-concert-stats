// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import SeriesPosterList from '../app/components/SeriesPosterList.vue'
import TourPosterImage from '../app/components/TourPosterImage.vue'
import type { SeriesPosterCard } from '../shared/series-poster-rows.ts'

/** One list row; the tap handlers only read the id and the poster fields. */
const card = (id: string): SeriesPosterCard => ({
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
  posterSrc: `/posters/${id}.webp`,
  posterOriginalSrc: null,
  posterAlt: id,
  posterKey: id,
  posterAspect: 0.72,
  href: `/tours/${id}`,
})

const CARDS = [card('row-a'), card('row-b'), card('row-c')]

/** Whether the pointer emulation reports a coarse (touch) pointer. */
let coarse = false

/**
 * Stands in for `window.matchMedia`, answering the coarse-pointer query from
 * `coarse` and accepting (then ignoring) the change listener.
 */
const stubMatchMedia = (): void => {
  window.matchMedia = ((query: string) => ({
    matches: coarse,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

/** Mounts the list with stubbed translations and badges. */
const render = (): VueWrapper =>
  mount(SeriesPosterList, {
    props: { tours: CARDS },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { UBadge: true },
      // Nuxt auto-imports are not available in the test runner.
      components: { TourPosterImage },
    },
  })

/** Whether the row with `id` currently shows its enlarged state. */
const expandedOf = (wrapper: VueWrapper, id: string): string | null => {
  const row = wrapper.find(`[data-tour-id="${id}"]`)
  return row.find('button').attributes('aria-expanded') ?? null
}

/** Ids of every row that is currently enlarged. */
const expandedIds = (wrapper: VueWrapper): string[] =>
  wrapper
    .findAll('.poster-list__row')
    .filter((row) => row.classes().includes('poster-list__row--expanded'))
    .map((row) => row.attributes('data-tour-id') ?? '')

/** Taps the text side of the row with `id`. */
const tapText = (wrapper: VueWrapper, id: string): Promise<void> =>
  wrapper.find(`[data-tour-id="${id}"] .poster-list__body`).trigger('click')

/** Taps the poster of the row with `id`. */
const tapPoster = (wrapper: VueWrapper, id: string): Promise<void> =>
  wrapper.find(`[data-tour-id="${id}"] .poster-list__thumb img`).trigger('click')

beforeEach(() => {
  coarse = true
  stubMatchMedia()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('series poster list on a touch screen', () => {
  it('starts with every row closed, because a tap chooses the row', () => {
    const wrapper = render()
    expect(expandedIds(wrapper)).toEqual([])
    for (const id of ['row-a', 'row-b', 'row-c']) expect(expandedOf(wrapper, id)).toBe('false')
  })

  it('grows the row from its text without opening the tour', async () => {
    const wrapper = render()
    await tapText(wrapper, 'row-b')
    expect(expandedIds(wrapper)).toEqual(['row-b'])
    expect(expandedOf(wrapper, 'row-b')).toBe('true')
    expect(wrapper.emitted('open')).toBeUndefined()
  })

  it('opens the tour when the poster of a closed row is tapped', async () => {
    const wrapper = render()
    await tapPoster(wrapper, 'row-b')
    expect(wrapper.emitted('open')).toEqual([['row-b']])
    expect(expandedIds(wrapper)).toEqual([])
  })

  it('opens the tour on any tap once the row is grown', async () => {
    const wrapper = render()
    await tapText(wrapper, 'row-b')
    await tapText(wrapper, 'row-b')
    expect(wrapper.emitted('open')).toEqual([['row-b']])

    const second = render()
    await tapText(second, 'row-b')
    await tapPoster(second, 'row-b')
    expect(second.emitted('open')).toEqual([['row-b']])
  })

  it('keeps only the tapped row grown when another row is tapped', async () => {
    const wrapper = render()
    await tapText(wrapper, 'row-a')
    await tapText(wrapper, 'row-c')
    expect(expandedIds(wrapper)).toEqual(['row-c'])
    expect(wrapper.emitted('open')).toBeUndefined()
  })

  it('leaves a collapsed row collapsed when another row is grown and its poster is tapped', async () => {
    const wrapper = render()
    await tapText(wrapper, 'row-a')
    await tapPoster(wrapper, 'row-c')
    expect(wrapper.emitted('open')).toEqual([['row-c']])
    expect(expandedIds(wrapper)).toEqual(['row-a'])
  })
})

describe('series poster list on a fine pointer', () => {
  it('keeps the hover expansion and opens the tour from any click', async () => {
    coarse = false
    const wrapper = render()
    const row = wrapper.find('[data-tour-id="row-b"]')
    await row.trigger('mouseenter')
    expect(expandedIds(wrapper)).toEqual(['row-b'])

    await tapText(wrapper, 'row-b')
    expect(wrapper.emitted('open')).toEqual([['row-b']])
  })

  it('never grows a row from a click alone', async () => {
    coarse = false
    const wrapper = render()
    await tapText(wrapper, 'row-a')
    expect(wrapper.emitted('open')).toEqual([['row-a']])
    expect(expandedIds(wrapper)).toEqual([])
  })
})
