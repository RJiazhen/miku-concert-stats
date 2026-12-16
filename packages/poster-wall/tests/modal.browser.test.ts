import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { commands, page } from 'vitest/browser'
import {
  canvas,
  closeDialog,
  dialog,
  drawnCount,
  mountApp,
  openWithKeyboard,
  pause,
  settle,
  unmountApp,
  waitForDialogSettled,
  waitForWall,
} from './harness/app'

/**
 * The poster dialog: its size, the shared-element flight, and the return trip.
 *
 * Each test mounts a fresh app, so the wall starts from the same state the visitor sees.
 */
describe('dialog', () => {
  beforeEach(async () => {
    await commands.clearStorage()
    await mountApp()
    await waitForWall()
    await pause()
  })

  afterEach(() => {
    unmountApp()
  })

  test('sizes itself from its artwork instead of the viewport', async () => {
    await openWithKeyboard()
    const card = dialog()!
    const bounds = card.getBoundingClientRect()

    expect(bounds.width).toBeGreaterThanOrEqual(window.innerWidth * 0.7)
    // The card hugs its content: the height is the poster plus the card's own padding, not a
    // fixed share of the viewport (which used to leave empty bands above and below).
    const poster = document.querySelector<HTMLElement>('.dialog-poster-wrap')!.getBoundingClientRect()
    const padding = Number.parseFloat(getComputedStyle(card).paddingTop)
    expect(bounds.height - poster.height).toBeLessThan(padding * 2 + 90)
    expect(bounds.height).toBeLessThanOrEqual(window.innerHeight * 0.9 + 1)

    // Trackpad pinch over the dialog must not zoom the browser behind it.
    const scrim = document.querySelector('.scrim')!
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120 })
    scrim.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)

    await waitForDialogSettled()
    await closeDialog()
  })

  test('lands the flight on the dialog box without a size change', async () => {
    await openWithKeyboard()
    await waitForDialogSettled()

    const flight = document.querySelector<HTMLElement>('.flight-image')!
    const poster = document.querySelector<HTMLImageElement>('.dialog-poster')!
    const flightBox = flight.getBoundingClientRect()
    const posterBox = poster.getBoundingClientRect()

    // The resting flight is laid out at dialog size and carries no residual transform, so the
    // handoff to the dialog image cannot rescale, shift, or re-rasterize the artwork.
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(getComputedStyle(flight).transform)
    for (const delta of [
      Math.abs(flightBox.width - posterBox.width),
      Math.abs(flightBox.height - posterBox.height),
      Math.abs(flightBox.left - posterBox.left),
      Math.abs(flightBox.top - posterBox.top),
    ]) {
      expect(delta).toBeLessThan(0.5)
    }
    // The dialog box uses the served image's own ratio, so `object-fit: contain` never letterboxes.
    const natural = poster.naturalWidth / poster.naturalHeight
    expect(Math.abs(posterBox.width / posterBox.height - natural)).toBeLessThan(0.0002)
  })

  test('returns the poster to its wall cell after the dialog closes', async () => {
    const before = drawnCount()
    await openWithKeyboard()
    await waitForDialogSettled()
    // The lifted cell is deliberately skipped while its dialog is open.
    expect(drawnCount()).toBe(before - 1)

    await closeDialog()
    // The returning poster must be painted again from its row tile, not left as a hole.
    await vi.waitFor(() => expect(drawnCount()).toBe(before), { timeout: 5000, interval: 50 })
    expect(document.querySelector('.flight-image')).toBeNull()
  })

  test('gives landscape artwork a wider share of the dialog than portrait', async () => {
    await openWithKeyboard()
    await waitForDialogSettled()

    const card = dialog()!
    const wrap = document.querySelector<HTMLElement>('.dialog-poster-wrap')!
    const copy = document.querySelector<HTMLElement>('.dialog-copy')!
    const measure = (aspect: number) => {
      card.style.setProperty('--poster-aspect', String(aspect))
      return { poster: wrap.getBoundingClientRect().width, copy: copy.getBoundingClientRect().width }
    }
    const landscape = measure(1.78)
    const portrait = measure(0.7)

    // Landscape art out-grows the copy column instead of sitting in the narrow portrait column.
    expect(landscape.poster).toBeGreaterThan(landscape.copy)
    expect(landscape.poster).toBeGreaterThan(portrait.poster * 1.4)
    // Portrait keeps the original narrow column.
    expect(portrait.poster).toBeLessThan(portrait.copy)
    await settle(0)
  })

  test('a narrow screen keeps the card inside the viewport', async () => {
    // `page.viewport` is the per-test form of Playwright's `setViewportSize`.
    await page.viewport(390, 844)
    await settle(300)
    await openWithKeyboard()
    const bounds = dialog()!.getBoundingClientRect()
    expect(bounds.width).toBeGreaterThanOrEqual(390 * 0.9)
    expect(bounds.height).toBeLessThanOrEqual(844 * 0.94 + 1)
    // The card is a single column here, so the artwork stays inside the width too.
    expect(canvas().clientWidth).toBeLessThanOrEqual(390)
  })
})
