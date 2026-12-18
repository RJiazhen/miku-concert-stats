import { fetchWallFrames, type WallFrames } from './wall-frames'

let pending: Promise<WallFrames | undefined> | undefined

const loadInBackground = async (url: string, bytes: number): Promise<WallFrames> => {
  let worker: Worker
  try {
    worker = new Worker(new URL('./frame-worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return fetchWallFrames(url, bytes)
  }
  try {
    return await new Promise<WallFrames>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<WallFrames | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error))
        else resolve(data)
      }
      worker.onerror = worker.onmessageerror = () => reject(new Error('Frame worker failed'))
      worker.postMessage({ url: new URL(url, document.baseURI).href, bytes })
    })
  } finally {
    worker.terminate()
  }
}

/** Share one decoded buffer per page. Keep live planning available on older browsers. */
export const loadWallFrames = () => {
  if (typeof DecompressionStream === 'undefined') return Promise.resolve(undefined)
  pending ??= import('virtual:wall-frames')
    .then(({ url, bytes }) => loadInBackground(url, bytes))
    .catch((error) => {
      console.warn('Using live poster trajectories', error)
      return undefined
    })
  return pending
}
