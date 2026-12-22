import { expect, test } from 'vitest'
import { playbackFrameAt } from '../src/wall/wall-frames'
import { decodeChunk, encodeFrame } from '../src/lab/shared/animation-data'

test('frame transport preserves geometry, partial layers and invisible filled slots', () => {
  const sample = {
    count: 3, poster: Int32Array.of(3, 7, 5), width: Float32Array.of(12, 11, 40),
    height: Float32Array.of(20, 20, 20), x: Float32Array.of(0, -17.5, 31000),
    y: Float32Array.of(-91000, 0.5, 0), alpha: Float32Array.of(1, 1, 0.75),
    layer: Uint8Array.of(1, 0, 1), filledCount: 3,
    slotFilled: Uint8Array.of(1, 0, 0, 1, 1), visibleFilled: [0, 4],
  }
  const encoded = encodeFrame(sample)
  const empty = encodeFrame({ ...sample, count: 0 })
  const buffer = new Uint8Array(encoded.length + empty.length)
  buffer.set(empty)
  buffer.set(encoded, empty.length)
  const frames = decodeChunk(buffer.buffer)
  expect(frames[0]?.count).toBe(0)
  expect(frames[1]).toEqual(sample)
})

test('rounded display timestamps advance each 60 fps flight frame exactly once', () => {
  for (const hz of [60, 120]) {
    let previous = 0
    for (let tick = 1; tick <= hz * 6; tick++) {
      const elapsed = Math.round(tick * 10000 / hz) / 10
      const frame = playbackFrameAt(elapsed, 60)
      if (frame === previous) continue
      expect(frame).toBe(previous + 1)
      previous = frame
    }
    expect(previous).toBe(360)
  }
})
