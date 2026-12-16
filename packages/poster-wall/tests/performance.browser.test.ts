import { beforeEach, describe, expect, test } from 'vitest'
import { commands } from 'vitest/browser'

/**
 * Frame-rate recording.
 *
 * Every sample drags at the camera state it just set, which is when the wall does the most work:
 * culling runs, images may switch encode, and every visible poster is redrawn. The numbers land in
 * `test-results/performance.json`; the assertions stay loose on purpose, because a hardware-tuned
 * threshold would fail on a slower machine. Set `PERF_MIN_FPS` to enforce one in CI.
 */
describe('performance', () => {
  beforeEach(async () => {
    await commands.clearStorage()
  })

  test('records frame rate across zoom, tilt and drag', async () => {
    const { samples, report, minFps } = await commands.measurePerformance()

    // Sanity: the recording actually sampled something, and the camera reached both ends.
    expect(samples.length).toBeGreaterThan(5)
    for (const sample of samples) {
      expect(sample.fps, `${sample.name} fps`).toBeGreaterThan(0)
      expect(sample.visiblePosters, `${sample.name} posters`).toBeGreaterThan(0)
    }

    // The maximum-zoom samples are the ones that need the sharper encode: a poster cell there
    // covers more device pixels than the wall file has, so the detail file must have been used.
    const zoomed = samples.filter((sample) => sample.name.includes('maximum-zoom'))
    expect(zoomed.length).toBeGreaterThan(0)
    expect(zoomed.every((sample) => sample.encode === 'detail')).toBe(true)

    if (Number.isFinite(minFps) && minFps > 0) {
      for (const sample of samples) expect(sample.fps, `${sample.name} fps`).toBeGreaterThanOrEqual(minFps)
    }

    // The report is the deliverable, so a missing one means the harness broke.
    expect(report).toMatch(/performance\.json$/)
    expect(samples.map((sample) => sample.name)).toContain('drag-at-maximum-zoom-and-tilt')
  })
})
