import { describe, expect, test } from 'vitest'
import {
  createFrameLookaheadCache,
  DEFAULT_HOT_BANDS,
} from '../src/lab/render/frame-lookahead-cache'
import type { OffscreenSurface } from '../src/wall/offscreen'

/** Minimal surface so unit tests need no real canvas. */
const fakeSurface = (width: number, height: number): OffscreenSurface => ({
  width,
  height,
  getContext: () => null,
})

describe('frame-lookahead-cache', () => {
  test('quantizes progress to stable frame indices', () => {
    const cache = createFrameLookaheadCache({
      width: 8,
      height: 8,
      ringSize: 4,
      frameCount: 11,
      createSurface: fakeSurface,
    })
    expect(cache.frameIndexOf(0)).toBe(0)
    expect(cache.frameIndexOf(1)).toBe(10)
    expect(cache.frameIndexOf(0.5)).toBe(5)
    expect(cache.progressOf(5)).toBeCloseTo(0.5, 10)
  })

  test('beginProduce + commitFrame makes get hit', () => {
    const cache = createFrameLookaheadCache({
      width: 16,
      height: 9,
      ringSize: 2,
      frameCount: 20,
      createSurface: fakeSurface,
    })
    expect(cache.getFrame(3)).toBeNull()
    const surface = cache.beginProduce(3)
    expect(surface).not.toBeNull()
    expect(cache.getFrame(3)).toBeNull()
    cache.commitFrame(3)
    expect(cache.getFrame(3)).toBe(surface)
    expect(cache.get(cache.progressOf(3))).toBe(surface)
    expect(cache.readyCount()).toBe(1)
  })

  test('evicts oldest when ring is full', () => {
    const cache = createFrameLookaheadCache({
      width: 4,
      height: 4,
      ringSize: 2,
      frameCount: 10,
      createSurface: fakeSurface,
    })
    cache.beginProduce(0)
    cache.commitFrame(0)
    cache.beginProduce(1)
    cache.commitFrame(1)
    expect(cache.readyFrames()).toEqual([0, 1])
    cache.beginProduce(2)
    cache.commitFrame(2)
    expect(cache.getFrame(0)).toBeNull()
    expect(cache.readyFrames()).toEqual([1, 2])
  })

  test('invalidateFrame and clear drop ready entries', () => {
    const cache = createFrameLookaheadCache({
      width: 4,
      height: 4,
      ringSize: 3,
      frameCount: 10,
      createSurface: fakeSurface,
    })
    cache.beginProduce(1)
    cache.commitFrame(1)
    cache.beginProduce(2)
    cache.commitFrame(2)
    cache.invalidateFrame(1)
    expect(cache.getFrame(1)).toBeNull()
    expect(cache.readyCount()).toBe(1)
    cache.clear()
    expect(cache.readyCount()).toBe(0)
    expect(cache.bytesEstimate()).toBe(3 * 4 * 4 * 4)
  })

  test('releaseThrough drops frames at or behind the playhead', () => {
    const cache = createFrameLookaheadCache({
      width: 4,
      height: 4,
      ringSize: 4,
      frameCount: 20,
      createSurface: fakeSurface,
    })
    for (const frame of [0, 1, 2, 5]) {
      cache.beginProduce(frame)
      cache.commitFrame(frame)
    }
    cache.releaseThrough(1)
    expect(cache.getFrame(0)).toBeNull()
    expect(cache.getFrame(1)).toBeNull()
    expect(cache.readyFrames()).toEqual([2, 5])
  })

  test('producePlan prefers ahead of playhead then hot bands', () => {
    const cache = createFrameLookaheadCache({
      width: 4,
      height: 4,
      ringSize: 8,
      frameCount: 101,
      createSurface: fakeSurface,
    })
    // Fill frame 1 so ahead plan skips it.
    cache.beginProduce(1)
    cache.commitFrame(1)
    const plan = cache.producePlan(0, 3, DEFAULT_HOT_BANDS, 6)
    expect(plan[0]).toBe(2)
    expect(plan[1]).toBe(3)
    expect(plan.includes(1)).toBe(false)
    // After ahead window, hot-band frames appear (0.35 → index 35).
    expect(plan.some((frame) => frame >= 35 && frame <= 52)).toBe(true)
  })
})
