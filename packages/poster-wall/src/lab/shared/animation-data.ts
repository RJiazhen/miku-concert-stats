import type { PosterPlan } from '../data/plan/types'
import type { FramePosters } from '../data/posters'
import type { FrameSetup } from '../render/frame'
import type { View } from './camera'

export const CHUNK_SIZE = 24
export type AnimationInfo = {
  id: string
  setup: Omit<FrameSetup, 'camera'>
  views: View[]
  plan: Pick<PosterPlan, 'slots' | 'extraPosterIds' | 'report' | 'opening'> & {
    compiled?: { flights: number; reserved: number; count: number }
  }
  fps: number
}

/** Three counts, then the renderer's parallel arrays. Pad byte arrays to a word boundary. */
export const encodeFrame = (frame: FramePosters) => {
  const n = frame.count
  const maskSize = frame.slotFilled.length
  const bytes = new Uint8Array(12 + 24 * n + Math.ceil(n / 4) * 4 + Math.ceil(maskSize / 4) * 4)
  new Uint32Array(bytes.buffer, 0, 3).set([n, frame.filledCount, maskSize])
  let offset = 12
  for (const values of [frame.poster, frame.x, frame.y, frame.width, frame.height, frame.alpha, frame.layer]) {
    const size = n * values.BYTES_PER_ELEMENT
    bytes.set(new Uint8Array(values.buffer, values.byteOffset, size), offset)
    offset += Math.ceil(size / 4) * 4
  }
  // 0 empty, 1 filled off screen, 2 filled on screen. Repeated indices compress poorly.
  bytes.set(frame.slotFilled, offset)
  for (const id of frame.visibleFilled) bytes[offset + id] = 2
  return bytes
}

export const decodeChunk = (buffer: ArrayBuffer) => {
  const frames: FramePosters[] = []
  let offset = 0
  while (offset < buffer.byteLength) {
    const header = new Uint32Array(buffer, offset, 3)
    const n = header[0]!, filledCount = header[1]!, maskSize = header[2]!
    offset += 12
    const poster = new Int32Array(buffer, offset, n)
    offset += n * 4
    const floats = () => {
      const values = new Float32Array(buffer, offset, n)
      offset += n * 4
      return values
    }
    const x = floats(), y = floats(), width = floats(), height = floats(), alpha = floats()
    const layer = new Uint8Array(buffer, offset, n)
    offset += Math.ceil(n / 4) * 4
    const slotFilled = new Uint8Array(buffer, offset, maskSize)
    offset += Math.ceil(maskSize / 4) * 4
    const visibleFilled: number[] = []
    for (let i = 0; i < maskSize; i++) {
      if (slotFilled[i] === 2) {
        visibleFilled.push(i)
        slotFilled[i] = 1
      }
    }
    frames.push({ count: n, filledCount, visibleFilled, poster, x, y, width, height, alpha, layer, slotFilled })
  }
  return frames
}
