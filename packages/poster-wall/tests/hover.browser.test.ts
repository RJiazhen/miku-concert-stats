import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { commands } from 'vitest/browser'
import {
  canvas as canvasElement,
  isMoving,
  mountApp,
  moveTo,
  pause,
  pointOnPoster,
  settle,
  unmountApp,
  viewport,
  waitForWall,
} from './harness/app'

/**
 * Hover behaviour.
 *
 * The wall paints the hovered poster's title into the canvas rather than a DOM tooltip, so the
 * cursor it sets on the viewport is the visible form of that state: `pointer` means a poster is
 * under the pointer, `grab` means nothing is.
 */
describe('hover', () => {
  beforeEach(async () => {
    await commands.clearStorage()
    await mountApp()
    await waitForWall()
    await pause()
  })

  afterEach(() => {
    unmountApp()
  })

  test('clears when the pointer leaves the wall', async () => {
    // Hover artwork: the cursor becomes a pointer, telling the visitor it is clickable.
    const point = await pointOnPoster()
    expect(viewport().style.cursor).toBe('pointer')
    expect(isMoving()).toBe(false)

    // Leaving the wall must drop the hover. If it did not, the title would stay pinned to the
    // last position and every poster scrolled under it would keep revealing its name.
    canvasElement().dispatchEvent(new PointerEvent('pointerleave'))
    await vi.waitFor(() => expect(viewport().style.cursor).toBe('grab'), { timeout: 5000 })

    // The same applies when the window loses focus with the pointer still parked on a poster.
    moveTo(point)
    await vi.waitFor(() => expect(viewport().style.cursor).toBe('pointer'), { timeout: 5000 })
    window.dispatchEvent(new Event('blur'))
    await vi.waitFor(() => expect(viewport().style.cursor).toBe('grab'), { timeout: 5000 })
    await settle(0)
  })
})
