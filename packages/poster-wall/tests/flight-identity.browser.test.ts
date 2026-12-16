import { afterEach, expect, test, vi } from 'vitest'
import { commands, userEvent } from 'vitest/browser'
import {
  mountApp,
  pause,
  pointOnPoster,
  settle,
  unmountApp,
  waitForWall,
} from './harness/app'

/** Poster files currently used by the flight copy or the dialog image. */
const shownSources = (): string[] =>
  [...document.querySelectorAll<HTMLImageElement>('.flight-image, .dialog-poster')]
    .map((image) => new URL(image.src, location.href).pathname)

/**
 * The clicked poster must stay the same artwork for the whole flight.
 *
 * The renderer reuses its painted records every frame, so a record kept by reference used to be
 * rewritten into whatever poster landed on that slot next: the image swapped to different
 * artwork before the animation even started.
 */
test('keeps the clicked poster for the whole flight', async () => {
  await commands.clearStorage()
  await mountApp()
  await waitForWall()
  // Motion paused so the same poster stays under the point for the whole test.
  await pause()

  const point = await pointOnPoster()
  // A real pointer click, so the wall's own hit-test and drag threshold are exercised.
  const box = document.querySelector('.wall-canvas')!.getBoundingClientRect()
  await userEvent.click(document.querySelector('.wall-canvas')!, {
    position: { x: point.x - box.left, y: point.y - box.top },
  })
  await vi.waitFor(() => {
    if (document.querySelector('[role=dialog]') === null) throw new Error('the dialog did not open')
  }, { timeout: 10_000, interval: 50 })

  // Sample the artwork through the flight: one source per frame is the whole assertion.
  const sampled: string[] = []
  for (let attempt = 0; attempt < 24; attempt += 1) {
    sampled.push(...shownSources())
    await settle(25)
  }
  await settle(600)
  sampled.push(...shownSources())

  unmountApp()
  expect(sampled.length).toBeGreaterThan(0)
  expect(new Set(sampled).size, `sources seen: ${[...new Set(sampled)].join(', ')}`).toBe(1)
}, 60_000)

afterEach(() => {
  unmountApp()
})
