/**
 * Exporting the portrait as a PNG.
 *
 * The portrait is prerendered at export resolution (`scripts/portrait-assets.ts`), so the download
 * is a re-encode of that same image rather than a second per-block render. That has two benefits:
 * the file cannot disagree with what is on screen, and exporting costs a decode plus one
 * `drawImage` instead of ~11 000 draws.
 *
 * The background stays transparent: the target portrait's transparent areas are empty blocks, and a
 * downloaded file should keep them empty rather than pick up the page's dark gradient.
 */

import { PORTRAIT_IMAGE_WIDTH } from './config'

/**
 * Re-encodes the prerendered portrait as a PNG blob.
 *
 * @param image The decoded portrait, or null when its file failed to load.
 * @param width Output width in pixels; the height follows the image's own ratio.
 * @returns The blob ready for a download link, or null when there is nothing to export.
 */
export const portraitToBlob = async (
  image: HTMLImageElement | null,
  width = PORTRAIT_IMAGE_WIDTH,
): Promise<Blob | null> => {
  if (image === null) return null
  const canvas = document.createElement('canvas')
  const scale = width / Math.max(1, image.naturalWidth)
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (context === null) return null
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'))
}
