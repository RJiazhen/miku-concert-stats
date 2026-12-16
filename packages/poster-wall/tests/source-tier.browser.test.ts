import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { commands } from 'vitest/browser'
import { mountApp, pause, settle, unmountApp, waitForWall } from './harness/app'

/** File suffixes the build writes: one wall encode per poster, plus a detail one when useful. */
const WALL_SUFFIX = '-wall.webp'
const DETAIL_SUFFIX = '-detail.webp'

/**
 * Drags the zoom slider and waits for the eased camera and any image download to settle.
 *
 * The slider is the fourth in the panel (rows, speed, tilt, zoom); selecting by position keeps
 * this working whatever language the labels print in.
 */
const setZoom = async (zoom: number): Promise<void> => {
  const slider = document.querySelectorAll<HTMLInputElement>('.controls label input')[3]
  if (slider === undefined) throw new Error('the zoom slider is missing')
  slider.value = String(zoom)
  slider.dispatchEvent(new Event('input', { bubbles: true }))
  await settle(1800)
}

/**
 * Poster files the page actually *decoded* since the last drain.
 *
 * Only image requests count: the assets are imported by the virtual module, so each one is also
 * fetched as a JS module (`?import`) at startup regardless of whether its bytes are used. That
 * module request is not a download of the artwork.
 */
const posterRequests = async (): Promise<{ wall: string[]; detail: string[] }> => {
  const drained = await commands.drainRequests()
  const images = drained.filter((request) => request.type === 'image')
  return {
    wall: images.filter((request) => request.pathname.endsWith(WALL_SUFFIX)).map((request) => request.pathname),
    detail: images.filter((request) => request.pathname.endsWith(DETAIL_SUFFIX)).map((request) => request.pathname),
  }
}

describe('poster source tier', () => {
  beforeEach(async () => {
    await commands.clearStorage()
    // Tracking starts before the mount: "which encode normal zoom pulls" is a property of the
    // first paint, and a later zoom step back to the same level would be a cache hit.
    await commands.trackRequests()
    await mountApp()
    await waitForWall()
    await pause()
  })

  afterEach(() => {
    unmountApp()
  })

  test('fetches the detail encode only once the zoom needs more pixels than the wall has', async () => {
    // Normal zoom: the wall file already covers a 2× screen at this cell size.
    const normal = await posterRequests()
    expect(normal.wall.length).toBeGreaterThan(0)
    expect(normal.detail).toHaveLength(0)

    // Maximum zoom: a cell now needs more device pixels than the wall encode has, so the sharper
    // file is fetched. Asserting on the request proves real bytes were downloaded, not just that
    // an internal flag flipped.
    await setZoom(2.6)
    const zoomed = await posterRequests()
    expect(zoomed.detail.length).toBeGreaterThan(0)
  })
})
