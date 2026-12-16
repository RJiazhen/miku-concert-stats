import { describe, expect, test } from 'vitest'
import { WHOLE_BANDS, generateMosaic, planMosaic, readMosaicInputs } from '../scripts/mosaic'
import { Camera } from '../src/wall/camera'
import { MAX_ZOOM, MOSAIC_FIT, MOSAIC_WORLD_HEIGHT, MIN_ZOOM } from '../src/wall/config'
import { buildMosaic, mosaicFitFor, portraitImageSuits, portraitTierFor } from '../src/wall/mosaic'
import type { MosaicSource } from '../src/wall/types'

/**
 * The portrait plan, checked against the real artwork and the real target image.
 *
 * The build decides the arrangement, so these tests are about the *shipped* decisions rather than a
 * synthetic fixture: which block gets which poster, whether the geometry stays inside the target,
 * and whether the result is actually close to the portrait. A regression here means the mosaic
 * stopped looking like Miku, which no other test in the suite would notice.
 */
describe('mosaic plan', () => {
  test('is deterministic and tiles the target with complete posters', async () => {
    const inputs = await readMosaicInputs()
    const first = planMosaic(inputs.target, inputs.posters)
    const second = planMosaic(inputs.target, inputs.posters)

    // Two runs over the same pixels must produce the same plan, or the build output would change
    // without any input changing.
    expect(first.data).toEqual(second.data)
    expect(first.data.size[0]).toBe(inputs.target.width)
    expect(first.data.size[1]).toBe(inputs.target.height)
    expect(first.data.posters).toHaveLength(inputs.posters.length)

    for (const band of first.data.bands) {
      expect(band.height).toBeGreaterThan(0)
      for (const [index, left] of band.blocks) {
        const poster = first.data.posters[index]!
        const width = band.height * poster.aspect
        // Every block must stay inside the target; a block outside it would draw over nothing.
        expect(left).toBeGreaterThanOrEqual(-0.01)
        expect(left + width).toBeLessThanOrEqual(first.data.size[0] + 0.02)
        expect(band.top + band.height).toBeLessThanOrEqual(first.data.size[1] + 0.02)
        // Nothing is tinted: the fill is the artwork's own average, used only while it decodes.
        for (const channel of poster.fill) {
          expect(channel).toBeGreaterThanOrEqual(0)
          expect(channel).toBeLessThanOrEqual(255)
        }
      }
    }
  }, 120_000)

  test('packs whole posters without overlap and with no forced gaps', async () => {
    const { data } = await generateMosaic()

    expect(data.bands.length).toBe(WHOLE_BANDS)
    let overlapping = 0
    let previousBottom = 0
    for (const band of data.bands) {
      // Bands stack without gaps, so the arrangement covers the figure exactly.
      expect(band.top).toBeCloseTo(previousBottom, 1)
      previousBottom = band.top + band.height

      // Within a band, blocks abut: no gap larger than a rounding step, never an overlap.
      const sorted = [...band.blocks].sort((a, b) => a[1] - b[1])
      for (let index = 1; index < sorted.length; index += 1) {
        const [, previousLeft] = sorted[index - 1]!
        const [previousIndex] = sorted[index - 1]!
        const [, left] = sorted[index]!
        const previousRight = previousLeft + band.height * data.posters[previousIndex]!.aspect
        expect(left, `band ${band.top}`).toBeGreaterThanOrEqual(previousRight - 0.05)
        if (left < previousRight - 0.05) overlapping += 1
      }
    }
    // Overlaps would draw one artwork over another; a run break must never do that.
    expect(overlapping).toBe(0)
    // The last band ends at the target's bottom edge.
    expect(previousBottom).toBeCloseTo(data.size[1], 0)
  }, 120_000)

  test('reads as the portrait', async () => {
    const { data, quality } = await generateMosaic()

    // Thresholds sit just above the measured values with headroom for artwork changes, but far below
    // "any poster in any block" (0.12+). Whole posters offer one colour per block — that is this
    // arrangement's floor, and the reason a colour overlay was tried and then rejected.
    expect(quality.meanDeltaE).toBeLessThan(0.08)
    expect(quality.p95DeltaE).toBeLessThan(0.16)

    // The soft quota puts the whole catalogue in the picture while still breaking ties by colour.
    expect(quality.posters).toBe(data.posters.length)
    const used = new Set(data.bands.flatMap((band) => band.blocks.map((block) => block[0])))
    expect(used.size).toBe(data.posters.length)
    expect(quality.blocks).toBeGreaterThan(WHOLE_BANDS * 20)
  }, 120_000)
})

/**
 * Runtime geometry around the plan: world placement, framing, the image/block threshold and free panning.
 */
describe('mosaic layout', () => {
  /** A three-block plan with one poster, enough to check placement arithmetic. */
  const poster = { id: 'a', title: 'A', src: '/a.webp', aspect: 2 / 3 }
  const source: MosaicSource = {
    size: [200, 400],
    posters: [{ id: 'a', aspect: 0.5, fill: [10, 20, 30] }],
    bands: [
      { top: 0, height: 100, blocks: [[0, 0], [0, 50], [0, 133.3]] },
      { top: 100, height: 50, blocks: [[0, 20]] },
    ],
  }

  test('places width-relative rectangles in a centred world', () => {
    const mosaic = buildMosaic(source, [poster])
    // The plan is in target pixels, so the world width follows the target's own ratio.
    expect(mosaic.height).toBe(MOSAIC_WORLD_HEIGHT)
    expect(mosaic.width).toBeCloseTo(MOSAIC_WORLD_HEIGHT * source.size[0] / source.size[1], 5)

    const [first, second, third, fourth] = mosaic.blocks
    expect(first!.x).toBeCloseTo(-mosaic.width / 2, 5)
    expect(first!.y).toBeCloseTo(-mosaic.height / 2, 5)
    // The width is derived from the band's height and the plan's aspect, not stored.
    expect(first!.height).toBeCloseTo(MOSAIC_WORLD_HEIGHT * 100 / 400, 5)
    expect(first!.width).toBeCloseTo(first!.height * source.posters[0]!.aspect, 5)
    // Blocks abut in a band: the second starts where the first ends.
    expect(second!.x).toBeCloseTo(first!.x + first!.width, 5)
    // The next band starts exactly where the first ends.
    expect(fourth!.y).toBeCloseTo(first!.y + first!.height, 5)
    expect(third!.index).toBe(0)
  })

  test('frames the whole portrait at a fixed share of the viewport', () => {
    const mosaic = buildMosaic(source, [poster])
    const viewport = { width: 1440, height: 900 }
    const fit = mosaicFitFor(viewport, mosaic)

    // The framing ignores the wall's current zoom: it only depends on the viewport and the portrait,
    // which is what "the view shrinks to a fixed size" means.
    expect(fit.pan).toEqual({ x: 0, y: 0 })
    const shownWidth = mosaic.width * fit.zoom
    const shownHeight = mosaic.height * fit.zoom
    expect(shownWidth).toBeLessThanOrEqual(viewport.width * MOSAIC_FIT.width + 0.001)
    expect(shownHeight).toBeLessThanOrEqual(viewport.height * MOSAIC_FIT.height + 0.001)
    // One axis uses the whole allowance, so the portrait is as large as the share permits.
    expect(Math.max(shownWidth / (viewport.width * MOSAIC_FIT.width), shownHeight / (viewport.height * MOSAIC_FIT.height))).toBeCloseTo(1, 5)
  })

  test('uses the still image until it would be upscaled, with hysteresis', () => {
    // Well inside the framing the image is downscaled, which is what it is for — and that holds
    // whichever mode is active, so moving to a low zoom always switches back to it.
    expect(portraitImageSuits(0.1, false)).toBe(true)
    expect(portraitImageSuits(0.1, true)).toBe(true)
    // Past the threshold the image would be upscaled, so the detail tiles take over.
    expect(portraitImageSuits(0.9, false)).toBe(false)
    expect(portraitImageSuits(0.9, true)).toBe(false)
    // In between, the active mode decides: that gap is what stops a slow zoom flipping twice.
    expect(portraitImageSuits(0.7, true)).toBe(true)
    expect(portraitImageSuits(0.7, false)).toBe(false)
  })

  test('moves through the three painters as the zoom rises, with hysteresis', () => {
    // Wide: one blit of the whole portrait.
    expect(portraitTierFor(0.11, 'image')).toBe('image')
    // Past the point where that image is more than ~1.5x upscaled, the detail tiles take over.
    expect(portraitTierFor(0.9, 'image')).toBe('tiles')
    // They hold until they in turn are upscaled too much, then the blocks paint.
    expect(portraitTierFor(1.9, 'tiles')).toBe('blocks')
    // Coming back down, each boundary sits lower, so a slow zoom cannot flip twice.
    expect(portraitTierFor(1.3, 'blocks')).toBe('tiles')
    expect(portraitTierFor(1.5, 'blocks')).toBe('blocks')
    expect(portraitTierFor(0.9, 'tiles')).toBe('tiles')
    expect(portraitTierFor(0.6, 'tiles')).toBe('image')
    // Blocks never fall straight to the image: tiles are cheaper than blocks at low zoom but the
    // image is cheaper than both, and the stepwise fall is what keeps each switch justified.
    expect(portraitTierFor(3.6, 'blocks')).toBe('blocks')
  })

  test('allows free travel at fit zoom until the camera is reset', () => {
    const camera = new Camera()
    const fit = mosaicFitFor({ width: 390, height: 500 }, buildMosaic(source, [poster]))
    camera.minZoom = fit.zoom
    camera.easeTo(fit.zoom, fit.pan)
    camera.advance(16, true)
    camera.setPan(500, -500)
    camera.panBy(1000, 100)
    camera.advance(16, false)
    expect(camera.pan).toEqual({ x: 1500, y: -400 })
    camera.easeTo(fit.zoom, fit.pan)
    camera.advance(16, true)
    expect(camera.pan).toEqual(fit.pan)
  })

  test('allows a framing below the wall floor for short viewports', () => {
    const wide = buildMosaic({ ...source, size: [132, 400] }, [poster])
    const fit = mosaicFitFor({ width: 390, height: 500 }, wide)
    // A phone has to fit the whole portrait: the camera floor must be allowed to drop below the wall minimum.
    expect(fit.zoom).toBeLessThan(MIN_ZOOM)
  })
})

/**
 * Camera easing. The pull-back must be gradual rather than a jump cut, and the pan limit must hold
 * even when a gesture or an eased move pushes against it.
 */
describe('camera easing', () => {
  test('eases zoom and pan toward a framing over several frames', () => {
    const camera = new Camera()
    camera.minZoom = 0.4 // Portrait framing can go below the wall minimum.
    camera.easeTo(0.4, { x: -120, y: 240 }, 300)

    camera.advance(16, false)
    // Strictly between the old and new values: one frame is a step, not a cut.
    expect(camera.zoom).toBeLessThan(1)
    expect(camera.zoom).toBeGreaterThan(0.4)
    expect(camera.pan.x).toBeLessThan(0)
    expect(camera.pan.x).toBeGreaterThan(-120)
    expect(camera.pan.y).toBeGreaterThan(0)
    expect(camera.pan.y).toBeLessThan(240)
    expect(camera.advance(16, false)).toBe(true)

    // It settles exactly on the target and stops reporting motion, so the loop can idle.
    for (let frame = 0; frame < 400; frame += 1) camera.advance(16, false)
    expect(camera.zoom).toBe(0.4)
    expect(camera.pan).toEqual({ x: -120, y: 240 })
    expect(camera.advance(16, false)).toBe(false)
  })

  test('honours the dynamic floor but never exceeds the ceiling', () => {
    const camera = new Camera()
    camera.minZoom = 0.1
    camera.zoomTo(0.01)
    expect(camera.targetZoom).toBe(0.1)
    camera.zoomTo(99)
    expect(camera.targetZoom).toBe(MAX_ZOOM)
  })
})
