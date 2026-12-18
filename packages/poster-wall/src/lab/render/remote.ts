import { CHUNK_SIZE, decodeChunk, type AnimationInfo } from '../shared/animation-data'
import type { FramePosters } from '../data/posters'
import type { RawOptions } from '../shared/normalize'

const endpoint = '/api/lab/animation'
export class PreviewExpired extends Error {}

/** Each request contains final coordinates, including edge overlaps. Keep a bounded scrub cache. */
export const requestAnimation = async (form: RawOptions, signal: AbortSignal) => {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form), signal,
  })
  if (!response.ok) throw new Error(await response.text() || `HTTP ${response.status}`)
  const info: AnimationInfo = await response.json()
  info.setup.scene.travel = new Map()
  const cache = new Map<string, Promise<FramePosters[]>>()
  const camera = { viewAt: (p: number) => info.views[Math.round(p * (info.views.length - 1))]! }
  const keyOf = (first: number, all: boolean) => first + (all ? '?all' : '')
  const read = (first: number, all: boolean, single = false) => {
    const key = keyOf(first, all) + (single ? (all ? '&single' : '?single') : '')
    const cached = cache.get(key)
    if (cached) {
      cache.delete(key)
      cache.set(key, cached)
      return cached
    }
    const pending = fetch(`${endpoint}/${info.id}/${key}`, { signal }).then(async result => {
      if (result.status === 410) throw new PreviewExpired()
      if (!result.ok) throw new Error(`动画帧请求失败 HTTP ${result.status}`)
      return decodeChunk(await result.arrayBuffer())
    }).catch(error => {
      cache.delete(key)
      throw error
    })
    cache.set(key, pending)
    if (cache.size > 6) cache.delete(cache.keys().next().value!)
    return pending
  }
  return {
    info, camera,
    frame: async (index: number, all: boolean, playing: boolean) => {
      const first = Math.floor(index / CHUNK_SIZE) * CHUNK_SIZE
      // A scrub miss only needs one frame. Do not wait for 23 unrelated neighbours.
      if (!playing && !cache.has(keyOf(first, all))) return (await read(index, all, true))[0]!
      const current = read(first, all)
      if (playing) {
        for (let i = 1; i <= 2 && first + i * CHUNK_SIZE < info.views.length; i++) {
          void read(first + i * CHUNK_SIZE, all).catch(() => undefined)
        }
      }
      return (await current)[index - first]!
    },
  }
}
