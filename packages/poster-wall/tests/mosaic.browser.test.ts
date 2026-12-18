import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { commands, page } from 'vitest/browser'
import { buildMosaic, mosaicFitFor } from '../src/wall/mosaic'
import { PORTRAIT_IMAGE_WIDTH } from '../src/wall/config'
import { mosaic } from 'virtual:mosaic'
import { posters } from 'virtual:posters'
import {
  canvas,
  closeDialog,
  dialog,
  drawnCount,
  mountApp,
  pause,
  settle,
  unmountApp,
  waitForDialogSettled,
  waitForWall,
} from './harness/app'

/**
 * The portrait, exercised as a visitor would: open it, watch the entrance animation hand over to the
 * still image, zoom until blocks take over, identify a poster by clicking, pan freely and
 * reset the camera, save the PNG, and walk back to the wall.
 *
 * The portrait is prerendered, so most of what used to be measurable per block is now a property of
 * the build. What only a browser can answer is the handover, the mode switch, the geometric hit
 * test and the export — those are what these tests assert.
 */
describe('portrait', () => {
  beforeEach(async () => {
    await commands.clearStorage()
    await mountApp()
    await waitForWall()
    await pause()
  })

  afterEach(() => {
    unmountApp()
  })

  const layout = buildMosaic(mosaic, posters)
  const aspect = mosaic.size[0] / mosaic.size[1]

  /** The framing the app should land on. */
  const fitZoom = (): number => mosaicFitFor({ width: canvas().clientWidth, height: canvas().clientHeight }, layout).zoom

  /** Screen position of a world point at a given zoom (the framing keeps pan at 0). */
  const screenAt = (x: number, y: number, zoom: number): { x: number; y: number } => {
    const element = canvas()
    const box = element.getBoundingClientRect()
    return { x: box.left + element.clientWidth / 2 + x * zoom, y: box.top + element.clientHeight / 2 + y * zoom }
  }

  /** Alpha of one screen point in the canvas, in backing pixels. */
  const alphaAt = (point: { x: number; y: number }): number => {
    const element = canvas()
    const box = element.getBoundingClientRect()
    const ratio = element.width / Math.max(1, element.clientWidth)
    const x = Math.round((point.x - box.left) * ratio)
    const y = Math.round((point.y - box.top) * ratio)
    return element.getContext('2d')!.getImageData(x, y, 1, 1).data[3] ?? 0
  }

  /** Waits until the portrait reports one of its two settled modes. */
  const waitForPhase = async (phase: string, timeout = 40_000): Promise<void> => {
    await vi.waitFor(() => {
      const current = canvas().dataset.mosaicPhase
      if (current !== phase) throw new Error(`portrait is ${current ?? 'unknown'}, waiting for ${phase}`)
    }, { timeout, interval: 50 })
  }

  /** The mode the settled portrait is painting in. */
  const mode = (): string => canvas().dataset.mosaicMode ?? ''

  /**
   * Waits until the wall has stopped repainting.
   *
   * A settled portrait is a still image, so the loop should idle completely. Polling the frame
   * counter is the only way to see that from outside, and it is what lets the hover test mean
   * something: counting repaints while the camera is still easing would measure the entrance.
   */
  const waitForIdle = async (): Promise<void> => {
    await vi.waitFor(() => {
      if (canvas().dataset.mosaicIdle !== 'true') throw new Error('the loop is still running')
    }, { timeout: 20_000, interval: 100 })
  }

  /** Presses the mosaic button and waits for the entrance to settle. */
  const enterPortrait = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Build the portrait' }).click()
    await vi.waitFor(() => {
      if (document.querySelector('.mosaic-save') === null) throw new Error('the portrait bar did not appear')
    }, { timeout: 30_000, interval: 50 })
    // Live assembly runs fillSeconds (~11s) before holding.
    await waitForPhase('holding', 120_000)
    // One more frame so the settled image (or the block pass) is on the canvas.
    await settle(250)
    await waitForIdle()
  }

  /** A sizeable block near the middle of the figure, so a synthetic pointer can hit it. */
  const centralBlock = (): { x: number; y: number; width: number } =>
    layout.blocks.reduce((best, block) => {
      const distance = Math.hypot(block.x, block.y)
      return distance < Math.hypot(best.x, best.y) && block.width > 10 ? block : best
    }, layout.blocks[0]!)

  /**
   * Clicks Save and reads the file the page produced.
   *
   * The anchor's click is intercepted rather than downloaded: the test runs inside the page, so it
   * can read the object URL the app created and decode exactly those bytes.
   */
  const savePortrait = async (): Promise<{ name: string; width: number; height: number; bytes: number; coverage: number; pixels: Uint8ClampedArray }> => {
    const captured: { href: string; name: string }[] = []
    const original = HTMLAnchorElement.prototype.click
    // eslint-disable-next-line no-restricted-syntax -- The browser binds this to the clicked anchor.
    HTMLAnchorElement.prototype.click = function capture(this: HTMLAnchorElement): void {
      if (this.download === '') {
        original.call(this)
        return
      }
      captured.push({ href: this.href, name: this.download })
    }
    try {
      await page.getByRole('button', { name: 'Save PNG' }).click()
      await vi.waitFor(() => {
        if (captured.length === 0) throw new Error('the save button produced no file')
      }, { timeout: 120_000, interval: 100 })
    } finally {
      HTMLAnchorElement.prototype.click = original
    }

    const first = captured[0]!
    const blob = await (await fetch(first.href)).blob()
    const bitmap = await createImageBitmap(blob)
    const surface = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = surface.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data
    let opaque = 0
    for (let index = 3; index < pixels.length; index += 4) if ((pixels[index] ?? 0) > 16) opaque += 1
    return {
      name: first.name,
      width: bitmap.width,
      height: bitmap.height,
      bytes: blob.size,
      coverage: opaque / (bitmap.width * bitmap.height),
      pixels,
    }
  }

  test('plays the live assembly, hands over to the still image, and returns to the wall', async () => {
    expect(drawnCount()).toBeGreaterThan(0)

    await page.getByRole('button', { name: 'Build the portrait' }).click()
    // Live canvas assembly: enter then settle into holding (full fill can take ~fillSeconds).
    await waitForPhase('entering', 30_000)
    await waitForPhase('holding', 120_000)
    await settle(250)

    expect(document.querySelector('.controls')).toBeNull()
    expect(document.querySelector('.mosaic-bar')).not.toBeNull()
    expect(mode()).toBe('image')

    // The camera pulled back to the fixed framing: the readout is the fit zoom, not 100 %.
    const readout = Number(document.querySelector('.mosaic-zoom')!.textContent!.replace('%', ''))
    expect(readout).toBe(Math.round(fitZoom() * 100))

    // The portrait is really painted: a block in the middle is opaque and the target's empty top
    // corner stayed empty.
    const block = centralBlock()
    expect(alphaAt(screenAt(block.x + block.width / 2, block.y + block.width / 2, fitZoom()))).toBeGreaterThan(220)
    expect(alphaAt(screenAt(-layout.width / 2 + 2, -layout.height / 2 + 2, fitZoom()))).toBeLessThan(16)

    await page.getByRole('button', { name: 'Back to wall' }).click()
    await waitForPhase('idle')
    await vi.waitFor(() => {
      if (document.querySelector('.controls') === null) throw new Error('the panel did not return')
    }, { timeout: 20_000, interval: 50 })
    expect(document.querySelector('.mosaic-bar')).toBeNull()
    await vi.waitFor(() => expect(drawnCount()).toBeGreaterThan(0), { timeout: 10_000 })
  })

  test('steps through the three painters as the zoom rises', async () => {
    await enterPortrait()
    expect(mode()).toBe('image')

    /**
     * Clicks the zoom control until the painter changes, or the zoom cannot go further.
     *
     * Encoded as "until the mode changes" rather than a step count so the test states the boundary
     * it cares about instead of reproducing the zoom ratio between steps.
     */
    const zoomUntil = async (direction: 'Zoom in' | 'Zoom out'): Promise<number> => {
      const start = mode()
      for (let step = 0; step < 20; step += 1) {
        const before = document.querySelector('.mosaic-zoom')!.textContent
        await page.getByRole('button', { name: direction }).click()
        // Read the settled row height after the eased zoom.
        await waitForIdle()
        if (mode() !== start) return step + 1
        if (document.querySelector('.mosaic-zoom')!.textContent === before) return step + 1
      }
      return 20
    }

    // Past ~0.75 the whole-portrait image would be upscaled, so the detail tiles take over. They
    // are the reason the old stutter at this zoom is gone: the portrait is never redrawn whole.
    await zoomUntil('Zoom in')
    expect(mode()).toBe('tiles')
    expect(Number(document.querySelector('.mosaic-zoom')!.textContent!.replace('%', '')))
      .toBeGreaterThan(Math.round(12 / layout.blocks[0]!.height * 100) - 1)

    // Past ~1.5 the tiles are upscaled too, and the blocks paint — which is what stays sharp at
    // the maximum zoom now that it has been raised.
    await zoomUntil('Zoom in')
    expect(mode()).toBe('blocks')
    expect(Number(document.querySelector('.mosaic-zoom')!.textContent!.replace('%', '')))
      .toBeGreaterThan(Math.round(24 / layout.blocks[0]!.height * 100) - 1)
    // Blocks are painted for real, so the readout counts them.
    expect(drawnCount()).toBeGreaterThan(0)
    expect(drawnCount()).toBeLessThan(layout.blocks.length)

    // Coming all the way back out returns to the single blit.
    await zoomUntil('Zoom out')
    await zoomUntil('Zoom out')
    expect(mode()).toBe('image')
  })

  test('identifies the poster behind a block by clicking it', async () => {
    await enterPortrait()

    const block = centralBlock()
    const point = screenAt(block.x + block.width / 2, block.y + block.width / 2, fitZoom())
    canvas().dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: point.x, clientY: point.y, pointerId: 1, pointerType: 'mouse',
    }))
    // The still image has no draw records, so the cursor comes from a geometric hit test.
    await vi.waitFor(() => expect(document.querySelector<HTMLElement>('.viewport')!.style.cursor).toBe('pointer'), { timeout: 5000 })

    canvas().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: point.x, clientY: point.y }))
    await vi.waitFor(() => {
      if (dialog() === null) throw new Error('the block did not open')
    }, { timeout: 10_000, interval: 50 })
    await waitForDialogSettled()
    // The dialog names a real tour, which is what "identify the block" means.
    expect(dialog()!.getAttribute('aria-label')).toBeTruthy()
    await closeDialog()
  })

  test('keeps the still image steady while the pointer moves across it', async () => {
    await enterPortrait()

    /**
     * Reads the frame counter, which only advances when the canvas is repainted.
     *
     * The portrait has no hover title on purpose: it is a still image, and repainting on every
     * pointer move is exactly the cost the prerendering exists to avoid.
     */
    const frames = (): number => Number(canvas().dataset.performanceFrame ?? 0)
    const before = frames()
    const box = canvas().getBoundingClientRect()
    for (let step = 0; step < 20; step += 1) {
      canvas().dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        clientX: box.left + box.width * 0.3 + step * 8,
        clientY: box.top + box.height * 0.45 + step * 3,
        pointerId: 1,
        pointerType: 'mouse',
      }))
      await settle(20)
    }
    expect(frames() - before).toBe(0)
  })

  test('pans at fit zoom and restores the portrait on reset', async () => {
    await enterPortrait()

    /** Centre of mass of the painted pixels, in CSS pixels. */
    const centroid = (): { x: number; y: number } => {
      const element = canvas()
      const context = element.getContext('2d')!
      const { data } = context.getImageData(0, 0, element.width, element.height)
      const ratio = element.width / Math.max(1, element.clientWidth)
      let sumX = 0
      let sumY = 0
      let count = 0
      for (let y = 0; y < element.height; y += 4) {
        for (let x = 0; x < element.width; x += 4) {
          if ((data[(y * element.width + x) * 4 + 3] ?? 0) <= 32) continue
          sumX += x
          sumY += y
          count += 1
        }
      }
      return { x: sumX / Math.max(1, count) / ratio, y: sumY / Math.max(1, count) / ratio }
    }

    await settle(400)
    const before = centroid()

    canvas().dispatchEvent(new WheelEvent('wheel', { deltaX: -48, deltaY: -36, cancelable: true }))
    await settle(300)
    const moved = centroid()
    expect(moved.x - before.x).toBeGreaterThan(10)
    expect(moved.y - before.y).toBeGreaterThan(10)

    await page.getByRole('button', { name: 'Reset camera' }).click()
    await vi.waitFor(() => expect(canvas().dataset.mosaicIdle).toBe('true'), { timeout: 3000 })
    const after = centroid()
    expect(Math.abs(after.x - before.x)).toBeLessThan(2)
    expect(Math.abs(after.y - before.y)).toBeLessThan(2)
  })

  test('saves a transparent PNG of the whole portrait', async () => {
    await enterPortrait()
    const saved = await savePortrait()

    expect(saved.name).toBe('hatsune-miku-poster-mosaic.png')
    // Full export width, height from the target's own ratio.
    expect(saved.width).toBe(PORTRAIT_IMAGE_WIDTH)
    expect(Math.abs(saved.height / saved.width - 1 / aspect)).toBeLessThan(0.002)
    // The figure covers about half the frame; the rest is transparent, as in the target image.
    expect(saved.coverage).toBeGreaterThan(0.35)
    expect(saved.coverage).toBeLessThan(0.7)
    expect(saved.bytes).toBeGreaterThan(100_000)

    // The file is the portrait, not a portrait-shaped blob: sample blocks and check they are painted
    // where the plan puts them, and that the empty corner stayed empty.
    const pixelsAt = (x: number, y: number): number => saved.pixels[(Math.round(y) * saved.width + Math.round(x)) * 4 + 3] ?? 0
    const missing = layout.blocks.filter((block) =>
      pixelsAt((block.x + block.width / 2 + layout.width / 2) / layout.width * saved.width,
        (block.y + block.height / 2 + layout.height / 2) / layout.width * saved.width) < 32)
    expect(missing.slice(0, 5).map((block) => block.poster.id), `${missing.length} blocks are not painted`).toEqual([])
    expect(pixelsAt(saved.width * 0.06, saved.height * 0.94)).toBeLessThan(48)
  })
})
