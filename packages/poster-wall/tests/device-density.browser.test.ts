import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import { commands } from 'vitest/browser'

/**
 * The wall must render at the screen's own pixel density.
 *
 * A backing store below the device density is upscaled by the browser, which is what made every
 * poster look soft on a 3× phone. The ratio may step down only when the wall is zoomed far out,
 * where a poster is a few pixels tall.
 *
 * Measured in a context of its own: `deviceScaleFactor` belongs to the browser context, so a real
 * 3× screen cannot be faked by overriding `window.devicePixelRatio`.
 */
describe('device density', () => {
  beforeEach(async () => {
    await commands.clearStorage()
  })

  afterAll(async () => {
    await commands.drainRequests()
  })

  test('paints at the device density on a 3x screen', async () => {
    const state = await commands.measureAtDensity(3)
    expect(state.density).toBe(3)
    expect(state.posters).toBeGreaterThan(0)
    expect(state.backing).toBeGreaterThan(2.95)
    expect(state.backing).toBeLessThanOrEqual(3.05)
  })
})
