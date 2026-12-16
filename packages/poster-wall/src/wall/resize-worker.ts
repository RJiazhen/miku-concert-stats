import type { ResizeJob } from './resize'

self.onmessage = async ({ data }: MessageEvent<ResizeJob>) => {
  try {
    let bitmap = await createImageBitmap(data.blob)
    if ('width' in data || Math.max(bitmap.width, bitmap.height) > data.maxEdge) {
      const scale = 'width' in data
        ? data.width / bitmap.width
        : data.maxEdge / Math.max(bitmap.width, bitmap.height)
      const source = bitmap
      try {
        bitmap = await createImageBitmap(source, {
          resizeWidth: Math.max(1, Math.round(source.width * scale)),
          resizeHeight: Math.max(1, Math.round(source.height * scale)),
          resizeQuality: 'high',
        })
      } finally {
        source.close()
      }
    }
    self.postMessage(bitmap, { transfer: [bitmap] })
  } catch {
    self.postMessage(null)
  }
}
