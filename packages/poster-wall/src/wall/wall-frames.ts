/** Allow half a 0.1 ms timestamp tick so rounded frame boundaries stay on time. */
export const playbackFrameAt = (elapsedMs: number, fps: number): number =>
  Math.floor((elapsedMs + 0.05) * fps / 1000)

/** A fixed flight's position is relative to the picture centre, in row heights. */
export type WallFrames = {
  /** Server-only row velocities for previewing adjustments to the baked drift. */
  rowSpeeds?: Float32Array
  fps: number
  count: number
  scale: number
  arrival: Uint16Array
  reserved: number[]
  /** Longest flights first, so every frame is a prefix with no per-frame ids. */
  order: Uint32Array
  positions: Int16Array[]
}

/** Binary header followed by slot timings, reserved ids, flight ids and packed XY frames. */
export const WALL_FRAME_MAGIC = 0x57414c31
export const HEADER_WORDS = 7

/** Decode the second differences once, in place. Playback then supports random frame access. */
export const decodeWallFrames = (buffer: ArrayBuffer): WallFrames => {
  const [magic, fps, count, slotCount, reservedCount, scale, words] = new Uint32Array(buffer, 0, HEADER_WORDS)
  if (magic !== WALL_FRAME_MAGIC || !fps || !count || !slotCount || !reservedCount || !scale
    || buffer.byteLength !== words! * 2 || reservedCount > slotCount) throw new Error('Invalid wall frames')
  const sizes = new Uint32Array(buffer, HEADER_WORDS * 4, count)
  const ids = new Uint32Array(buffer, sizes.byteOffset + sizes.byteLength, slotCount)
  const reserved = Array.from(ids.subarray(0, reservedCount))
  const order = ids.subarray(reservedCount)
  const arrival = new Uint16Array(buffer, ids.byteOffset + ids.byteLength, slotCount)
  let offset = arrival.byteOffset + arrival.byteLength
  const positions: Int16Array[] = []
  for (const size of sizes) {
    if (size > order.length) throw new Error('Invalid flight count')
    const xy = new Int16Array(buffer, offset, size * 2)
    const prev = positions.at(-1)
    const older = positions.at(-2)
    if (prev && older) {
      for (let i = 0; i < xy.length; i++) xy[i] = xy[i]! + 2 * prev[i]! - older[i]!
    }
    positions.push(xy)
    offset += xy.byteLength
  }
  if (offset !== buffer.byteLength) throw new Error('Truncated wall frames')
  return { fps, count, scale, arrival, reserved, order, positions }
}

/** Stream the compressed asset into a single allocation, avoiding a second decoded copy. */
export const fetchWallFrames = async (url: string, bytes: number): Promise<WallFrames> => {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`Wall frames: HTTP ${response.status}`)
  const reader = response.body.pipeThrough(new DecompressionStream('gzip')).getReader()
  const raw = new Uint8Array(bytes)
  let offset = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    raw.set(value, offset)
    offset += value.length
  }
  if (offset !== bytes) throw new Error('Incomplete wall frame download')
  return decodeWallFrames(raw.buffer)
}
