// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SeriesPosterWall from '../app/components/SeriesPosterWall.vue'
import type { SeriesPosterCard } from '../shared/series-poster-rows.ts'

/** One wall card; the reveal only reads its poster fields. */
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

/** Flushes pending timers and the microtasks a resolved `decode()` queues. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Mounts the wall with one poster and waits for its images to be rendered. */
const render = async () => {
  const wrapper = mount(SeriesPosterWall, {
    props: { tours: [card('a')] },
    global: { mocks: { $t: (key: string) => key } },
  })
  await flush()
  return wrapper
}

/** Stands in for a presented image: complete, with a pixel size and a decode. */
const stubImageElement = (decode: () => Promise<void>): void => {
  Object.defineProperty(window.HTMLImageElement.prototype, 'decode', {
    configurable: true,
    value: decode,
  })
  Object.defineProperty(window.HTMLImageElement.prototype, 'complete', {
    configurable: true,
    get: () => true,
  })
  Object.defineProperty(window.HTMLImageElement.prototype, 'naturalWidth', {
    configurable: true,
    get: () => 400,
  })
}

/** Visibility inline style of one rendered flat slot. */
const slotVisibility = (wrapper: Awaited<ReturnType<typeof render>>): string =>
  (wrapper.get('.poster-wall__skeleton').element as HTMLElement).style.visibility

describe('SeriesPosterWall poster reveal', () => {
  beforeEach(() => {
    // happy-dom reports an empty box; the wall needs a real viewport before it
    // releases the sources it can see and so renders their images.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 1200,
      height: 800,
      right: 1200,
      bottom: 800,
      toJSON: () => ({}),
    } as DOMRect)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps the flat slot until the downloaded poster is decoded', async () => {
    /** Resolvers of every decode the render pass queued, one per rendered copy. */
    const pendingDecodes: (() => void)[] = []
    const decode = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          pendingDecodes.push(resolve)
        }),
    )
    stubImageElement(decode)

    const wrapper = await render()
    const image = wrapper.get('.poster-wall__img')
    expect(decode).toHaveBeenCalled()

    // Downloaded but not decoded yet: the slot must still be painted, because
    // revealing now would cache a blank raster in the poster's layer.
    image.element.dispatchEvent(new Event('load'))
    await flush()
    expect(slotVisibility(wrapper)).toBe('')

    // Once the pixels are ready, the reveal hides the flat slot over it.
    for (const resolveDecode of pendingDecodes) resolveDecode()
    await flush()
    expect(slotVisibility(wrapper)).toBe('hidden')

    wrapper.unmount()
  })

  it('reveals a poster whose load event was missed once it is decoded', async () => {
    // A cache hit can decode before the element's `load` listener is attached;
    // the render pass itself must still reveal that poster.
    stubImageElement(() => Promise.resolve())
    const wrapper = await render()
    await flush()
    expect(slotVisibility(wrapper)).toBe('hidden')
    wrapper.unmount()
  })
})
