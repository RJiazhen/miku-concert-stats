import { beforeEach, describe, expect, test } from 'vitest'
import { commands } from 'vitest/browser'

/**
 * Does the wall's frame rate depend on how many pixels each artwork carries?
 *
 * Answered by holding every other variable fixed — viewport, zoom, tilt, drag path, draw count —
 * and swapping only the decoded images for 72 px blurred copies. The copies are test-only; they
 * are generated into `test-results/` and never enter the app build.
 *
 * The conclusion this pins down: at the minimum zoom the wall is fill-rate bound, not
 * decode-bound, so a sharper source is free there — which is what makes the 900 px wall encode a
 * safe default instead of a compromise.
 */
describe('source resolution impact', () => {
  beforeEach(async () => {
    await commands.clearStorage()
  })

  test('cheap artwork does not buy frame rate at minimum zoom', async () => {
    const { low, full, report } = await commands.measureResolutionImpact()

    expect(low.length).toBe(3)
    expect(full.length).toBe(3)
    // Same camera and same amount of artwork on screen, or the comparison means nothing.
    expect(low[0]!.visiblePosters).toBeGreaterThan(1000)
    expect(Math.abs(low[0]!.visiblePosters - full[0]!.visiblePosters)).toBeLessThan(60)

    /** Mean frame rate of one variant. */
    const mean = (trials: readonly { fps: number }[]): number =>
      trials.reduce((sum, trial) => sum + trial.fps, 0) / trials.length

    // A generous band: this asserts "no meaningful difference", not a benchmark. A regression that
    // made sharper artwork cost real frames would move this far outside it.
    expect(Math.abs(mean(full) - mean(low))).toBeLessThan(8)
    // Both variants must actually run fast enough to be comparable.
    expect(mean(low)).toBeGreaterThan(30)
    expect(mean(full)).toBeGreaterThan(30)

    expect(report).toMatch(/resolution-impact\.json$/)
  })
})
