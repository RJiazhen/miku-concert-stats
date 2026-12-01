// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SeriesPosterWall from '../app/components/SeriesPosterWall.vue'
import { POSTER_WALL_CONFIG } from '../shared/poster-wall.ts'
import type { SeriesPosterCard } from '../shared/series-poster-rows.ts'

/** One wall card; the gesture never reads more than its id and poster. */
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

/** Dispatches a real `PointerEvent`, so the handlers' `instanceof` check matches. */
const pointer = (target: EventTarget, type: string, init: PointerEventInit): void => {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...init }))
}

/** Mounts the wall with a few posters, wiring the `$t` the template reads. */
const render = () =>
  mount(SeriesPosterWall, {
    props: { tours: [card('a'), card('b'), card('c')] },
    global: { mocks: { $t: (key: string) => key } },
  })

describe('SeriesPosterWall gestures', () => {
  it('zooms from a two-finger spread and never opens the pressed poster', () => {
    const wrapper = render()
    const wall = wrapper.get('.poster-wall')
    const poster = wrapper.get('.poster-wall__poster')

    // The first finger lands on a poster; the second turns that press into a pinch.
    pointer(poster.element, 'pointerdown', { pointerId: 11, pointerType: 'touch', clientX: 300, clientY: 300 })
    pointer(wall.element, 'pointerdown', { pointerId: 12, pointerType: 'touch', clientX: 400, clientY: 300 })
    // 100 px → 300 px is a 3× spread, clamped to the wall's maximum zoom.
    pointer(window, 'pointermove', { pointerId: 12, pointerType: 'touch', clientX: 600, clientY: 300 })

    const deltas = (wrapper.emitted('zoom') ?? []).map((event) => event[0] as number)
    expect(deltas).toHaveLength(1)
    expect(deltas[0]).toBeCloseTo(POSTER_WALL_CONFIG.zoomMax - 1, 6)

    // Lifting the fingers ends the pinch: the press must not become a click.
    pointer(window, 'pointerup', { pointerId: 12, pointerType: 'touch', clientX: 600, clientY: 300 })
    pointer(window, 'pointerup', { pointerId: 11, pointerType: 'touch', clientX: 300, clientY: 300 })
    poster.element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('select')).toBeUndefined()
    wrapper.unmount()
  })

  it('still opens a poster from a single tap', () => {
    const wrapper = render()
    const poster = wrapper.get('.poster-wall__poster')

    pointer(poster.element, 'pointerdown', { pointerId: 21, pointerType: 'touch', clientX: 320, clientY: 320 })
    pointer(window, 'pointerup', { pointerId: 21, pointerType: 'touch', clientX: 320, clientY: 320 })
    poster.element.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    const picks = wrapper.emitted('select') ?? []
    expect(picks).toHaveLength(1)
    const pick = picks[0]?.[0] as { tourId: string } | undefined
    expect(pick?.tourId).toBe('a')
    wrapper.unmount()
  })
})
