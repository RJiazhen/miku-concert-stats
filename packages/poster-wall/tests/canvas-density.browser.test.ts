import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { fullCanvasPixelRatio, MIN_ZOOM } from '../src/wall/config'
import { commands } from 'vitest/browser'
import { canvas, drawnCount, mountApp, pause, settle, unmountApp, waitForWall } from './harness/app'

/**
 * Drags the zoom slider and waits for the eased camera and the canvas resize to settle.
 *
 * The slider is the fourth in the panel (rows, speed, tilt, zoom); selecting by position keeps
 * this working whatever language the labels print in.
 */
const setZoom = async (zoom: number): Promise<void> => {
  const slider = document.querySelectorAll<HTMLInputElement>('.controls label input')[3]
  if (slider === undefined) throw new Error('the zoom slider is missing')
  slider.value = String(zoom)
  slider.dispatchEvent(new Event('input', { bubbles: true }))
  await settle(1500)
}

describe('canvas backing store', () => {
  beforeEach(async () => {
    await commands.clearStorage()
    await mountApp()
    await waitForWall()
    await pause()
  })

  afterEach(() => {
    unmountApp()
  })

  test('keeps the same backing density down to the wall zoom floor', async () => {
    const expected = fullCanvasPixelRatio(window.devicePixelRatio)
    for (const zoom of [MIN_ZOOM, 1, 1.6, 2.6]) {
      await setZoom(zoom)
      const ratio = canvas().width / canvas().clientWidth
      expect(drawnCount(), `zoom ${zoom}`).toBeGreaterThan(0)
      expect(ratio, `zoom ${zoom}`).toBeCloseTo(expected, 1)
    }
  })
})
