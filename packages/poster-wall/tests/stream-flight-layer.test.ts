import { describe, expect, test } from 'vitest'
import { createStreamFlightLayer } from '../src/lab/render/stream-flight-layer'
import type { OffscreenSurface } from '../src/wall/offscreen'

/** Minimal surface for unit tests. */
const fakeSurface = (width: number, height: number): OffscreenSurface => ({
  width,
  height,
  getContext: () => null,
})

describe('stream-flight-layer', () => {
  test('quantizes progress and serves committed world mips', () => {
    const layer = createStreamFlightLayer({
      bounds: { left: 0, right: 10, top: 0, bottom: 5 },
      frameCount: 11,
      mips: [
        { zoom: 4, scale: 2 },
        { zoom: 1, scale: 0.5 },
      ],
      createSurface: fakeSurface,
    })
    expect(layer.surfaceSizeOf(0)).toEqual({ width: 20, height: 10 })
    expect(layer.frameIndexOf(0.5)).toBe(5)
    const surface = layer.beginProduce(5, 0)
    expect(surface).not.toBeNull()
    expect(layer.getFrameMip(5, 0)).toBeNull()
    layer.commitFrame(5, 0)
    expect(layer.getFrameMip(5, 0)).toBe(surface)
    expect(layer.getFrame(5, 3)).toBe(surface)
  })

  test('late progress only plans the lowest mip; releaseThrough frees the playhead', () => {
    const layer = createStreamFlightLayer({
      bounds: { left: 0, right: 4, top: 0, bottom: 4 },
      frameCount: 20,
      mips: [
        { zoom: 4, scale: 1 },
        { zoom: 1, scale: 0.5 },
      ],
      lateProgress: 0.5,
      createSurface: fakeSurface,
    })
    expect(layer.mipsForProgress(0.1)).toEqual([0, 1])
    expect(layer.mipsForProgress(0.9)).toEqual([1])
    layer.beginProduce(1, 1)
    layer.commitFrame(1, 1)
    const plan = layer.producePlan(0, 3, 16)
    expect(plan.some((item) => item.frameIndex === 1 && item.mipIndex === 1)).toBe(false)
    expect(plan[0]?.frameIndex).toBeGreaterThanOrEqual(0)
    layer.beginProduce(2, 0)
    layer.commitFrame(2, 0)
    layer.releaseThrough(1)
    expect(layer.getFrameMip(1, 1)).toBeNull()
    expect(layer.getFrameMip(2, 0)).not.toBeNull()
  })
})
