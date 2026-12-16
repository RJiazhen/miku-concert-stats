import { fetchWallFrames } from './wall-frames'

self.onmessage = async ({ data }: MessageEvent<{ url: string; bytes: number }>) => {
  try {
    const frames = await fetchWallFrames(data.url, data.bytes)
    // Every typed array is a view into the same allocation.
    self.postMessage(frames, { transfer: [frames.arrival.buffer] })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
