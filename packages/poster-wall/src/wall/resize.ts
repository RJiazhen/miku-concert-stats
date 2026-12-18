export type ResizeJob = { blob: Blob } & ({ width: number } | { maxEdge: number })

let worker: Worker | undefined
let idleTimer: ReturnType<typeof setTimeout> | undefined
let tail = Promise.resolve()

const releaseWorker = () => {
  worker?.terminate()
  worker = undefined
}

/** Keep downloads parallel but only hold one full-size source bitmap at a time. */
export const resizeImage = async (src: string, size: { width: number } | { maxEdge: number }) => {
  if (typeof Worker === 'undefined') throw new Error('Image worker unavailable')
  const response = await fetch(src)
  if (!response.ok) throw new Error(`Image HTTP ${response.status}`)
  const blob = await response.blob()
  const result = tail.then(() => new Promise<ImageBitmap>((resolve, reject) => {
    clearTimeout(idleTimer)
    worker ??= new Worker(new URL('./resize-worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<ImageBitmap | null>) => {
      if (data) resolve(data)
      else reject(new Error('Bitmap decode failed'))
    }
    worker.onerror = worker.onmessageerror = () => {
      releaseWorker()
      reject(new Error('Image worker failed'))
    }
    worker.postMessage({ blob, ...size } satisfies ResizeJob)
  }))
  tail = result.then(() => {}, () => {}).finally(() => {
    idleTimer = setTimeout(releaseWorker, 2000)
  })
  return result
}
