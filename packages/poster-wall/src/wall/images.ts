/**
 * Lazy decode cache for poster artwork.
 *
 * The wall paints the same artwork many times per frame (one row period repeats), so each
 * poster is decoded once and every copy shares the same bitmap. Two encodes exist
 * per poster: a 900 px wall file and, when the original has more pixels, an 1800 px detail
 * file. The wall always draws the sharpest encode that exists, so zoom never swaps files.
 *
 * Lab mid-pull also bakes height-keyed thumbs (LOD 档 1–3) from the decoded encode; the farthest
 * band is solid `poster.fill` (handled by callers via `lodLevelOf`).
 *
 * Node export injects `PosterImagesHost` so decode uses `@napi-rs/canvas` `loadImage` and thumbs
 * use the same offscreen factory as filled-tier-cache.
 */

import { resizeImage } from './resize'
import {
  DEFAULT_LOD_CONFIG,
  lodKindAt,
  lodLevelOf,
  type LodConfig,
  type LodLevel,
} from './lod'
import type { Poster, SourceTier } from './types'
import {
  createOffscreenCanvas,
  type OffscreenSurface,
} from './offscreen'

/**
 * Decoded poster bitmap (browser `HTMLImageElement` or napi `Image`).
 *
 * `naturalWidth` / `naturalHeight` are required; napi images expose `width`/`height` and are
 * normalized by the Node host.
 */
export type DecodedBitmap = CanvasImageSource & {
  naturalWidth: number
  naturalHeight: number
}

/**
 * Platform hooks for decode + thumb bake.
 *
 * Browser default uses `Image` + `createOffscreenCanvas`; Node export swaps both.
 */
export type PosterImagesHost = {
  /**
   * Loads and fully decodes poster art from a URL or file path.
   *
   * @param src `poster.src` / `poster.srcHigh`
   */
  loadImage: (src: string) => Promise<DecodedBitmap>
}

/**
 * Longest edge kept for a decoded wall bitmap.
 *
 * Site posters arrive near 1800 px. Holding every decoded file at that size,
 * then decoding the 4096 px portrait, exhausts the renderer. 1280 px keeps the
 * zoomed wall sharp enough while leaving room for the portrait.
 */
const WALL_BITMAP_MAX_EDGE = 1280

/**
 * Gives an `ImageBitmap` the `naturalWidth` / `naturalHeight` fields the painters read.
 *
 * @param bitmap Decoded poster pixels
 */
const asDecodedBitmap = (bitmap: ImageBitmap): DecodedBitmap => {
  Object.defineProperty(bitmap, 'naturalWidth', { value: bitmap.width })
  Object.defineProperty(bitmap, 'naturalHeight', { value: bitmap.height })
  return bitmap as unknown as DecodedBitmap
}

/**
 * Decodes one poster off the main thread and shrinks oversized artwork before it is cached.
 *
 * `createImageBitmap` keeps the resize away from the scroll frame. A failed fetch falls back
 * to `HTMLImageElement.decode()`, which still produces a drawable bitmap.
 *
 * @param src Poster URL
 */
const loadBrowserImage = async (src: string): Promise<DecodedBitmap> => {
  try {
    return asDecodedBitmap(await resizeImage(src, { maxEdge: WALL_BITMAP_MAX_EDGE }))
  } catch {
    const image = new Image()
    image.decoding = 'async'
    image.src = src
    await image.decode()
    return image
  }
}

/** Browser host: decode off the main thread, then keep a bounded bitmap. */
const browserHost: PosterImagesHost = {
  /** Decodes one poster URL into a bitmap the wall can keep. */
  loadImage: (src: string): Promise<DecodedBitmap> => loadBrowserImage(src),
}

type CachedImage = {
  image: DecodedBitmap | null
  /** Whether the download has been started, so it is not restarted for every copy. */
  started: boolean
  /** Whether the browser has fully decoded the bitmap, so a draw cannot block the frame. */
  ready: boolean
  /** In-flight load; `decodeAll` awaits it. */
  pending: Promise<void> | null
}

/** @deprecated Prefer `LodLevel`; kept for call-site migration. */
export type SourceBand = LodLevel

/** @deprecated Prefer height-keyed `thumbFor(poster, height)`. */
export type ThumbTier = 'mid' | 'far'

/** Default gate for full encode (matches `DEFAULT_LOD_CONFIG.gates[0]`). */
export const THUMB_FULL_MIN_PX = DEFAULT_LOD_CONFIG.gates[0]
/** @deprecated Old 3-band mid gate; new defaults use gates[2]=12. */
export const THUMB_MID_MIN_PX = DEFAULT_LOD_CONFIG.gates[2]
/** Default LOD 档 2 bake height. */
export const THUMB_MID_HEIGHT = DEFAULT_LOD_CONFIG.bakeHeights[1]
/** Default LOD 档 3 bake height. */
export const THUMB_FAR_HEIGHT = DEFAULT_LOD_CONFIG.bakeHeights[2]

/**
 * Maps row height in device pixels to LOD level (0 full … 4 mono).
 *
 * @param posterPx `rowHeight * zoom`
 * @param config LOD gates / bake (defaults match LIMITS fallbacks)
 */
export const sourceBandOf = (
  posterPx: number,
  config: LodConfig = DEFAULT_LOD_CONFIG,
): LodLevel => lodLevelOf(posterPx, config)

export class PosterImages {
  private readonly cache = new Map<string, CachedImage>()
  /** `${heightPx}:${poster.id}` → baked canvas (null = bake failed). */
  private readonly thumbs = new Map<string, OffscreenSurface | null>()
  /** Average colour sampled from a decoded poster, keyed by poster id. */
  private readonly averageFills = new Map<string, [number, number, number] | null>()
  private activeTier: SourceTier = 'detail'
  /** Increments whenever a decode finishes, so callers can tell that pixels were added. */
  private loaded = 0
  private readonly host: PosterImagesHost

  /**
   * @param onLoad Called when a decode finishes or fails, so the wall can repaint.
   * @param host Optional Node/browser image loader (defaults to browser `Image`)
   */
  constructor(
    private readonly onLoad: () => void,
    host: PosterImagesHost = browserHost,
  ) {
    this.host = host
  }

  /** The encode the wall currently draws from. */
  get tier(): SourceTier {
    return this.activeTier
  }

  /**
   * Whether any poster decode is still in flight.
   *
   * Assembly prewarm waits for this to clear, so plan building does not freeze
   * the wall while artwork is still arriving.
   */
  get hasPendingLoads(): boolean {
    for (const cached of this.cache.values()) {
      if (cached.pending !== null) return true
    }
    return false
  }

  /**
   * Whether any poster download has started.
   *
   * Placeholder cells have an empty source, so this stays false until the real
   * posters are on the wall.
   */
  get hasStartedLoads(): boolean {
    for (const cached of this.cache.values()) {
      if (cached.started) return true
    }
    return false
  }

  /**
   * How many decodes have completed.
   *
   * A caller that bakes artwork into an offscreen canvas (the mosaic) needs to know that a cell
   * it had to skip now has pixels; the tier alone does not change in that case.
   */
  get version(): number {
    return this.loaded
  }

  /** Reports whether one cached decoder has pixels ready to draw. */
  private static isDecoded(cached: CachedImage | undefined): boolean {
    return cached !== undefined && cached.ready && cached.image !== null
  }

  /**
   * Returns the cache entry for a poster at one tier, creating it and starting its download
   * the first time that tier is needed. A source without a detail encode simply never starts
   * one, and the caller falls back.
   */
  private entry(poster: Poster, tier: SourceTier): CachedImage {
    const key = `${tier}:${poster.id}`
    let cached = this.cache.get(key)
    if (!cached) {
      cached = { image: null, started: false, ready: false, pending: null }
      this.cache.set(key, cached)
    }
    const src = tier === 'detail' ? poster.srcHigh : poster.src
    if (!cached.started && src) {
      const target = cached
      target.started = true
      target.pending = this.host.loadImage(src)
        .then((image) => {
          target.image = image
          target.ready = true
        })
        .catch(() => { /* A broken file simply never becomes ready; the cell keeps its fallback. */ })
        .finally(() => {
          target.pending = null
          this.loaded += 1
          this.onLoad()
        })
    }
    return cached
  }

  /**
   * Average colour of a decoded poster, or null when its pixels are not ready.
   *
   * Samples a small canvas so stand-in matching can compare posters that have no mosaic fill.
   *
   * @param poster Artwork to sample
   */
  averageFill(poster: Poster): [number, number, number] | null {
    if (this.averageFills.has(poster.id)) return this.averageFills.get(poster.id) ?? null
    const detail = this.cache.get(`detail:${poster.id}`)
    const standard = this.cache.get(`standard:${poster.id}`)
    const image = PosterImages.isDecoded(detail)
      ? detail!.image
      : PosterImages.isDecoded(standard)
        ? standard!.image
        : null
    if (image === null) return null
    try {
      const height = 16
      const width = Math.max(1, Math.round(height * (image.naturalWidth / Math.max(1, image.naturalHeight))))
      const canvas = createOffscreenCanvas(width, height)
      const context = canvas?.getContext('2d') ?? null
      if (canvas === null || context === null) {
        this.averageFills.set(poster.id, null)
        return null
      }
      context.drawImage(image, 0, 0, width, height)
      const pixels = context.getImageData(0, 0, width, height).data
      let r = 0
      let g = 0
      let b = 0
      let count = 0
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index + 3]! < 8) continue
        r += pixels[index]!
        g += pixels[index + 1]!
        b += pixels[index + 2]!
        count += 1
      }
      const fill: [number, number, number] | null = count === 0
        ? null
        : [Math.round(r / count), Math.round(g / count), Math.round(b / count)]
      this.averageFills.set(poster.id, fill)
      return fill
    } catch {
      this.averageFills.set(poster.id, null)
      return null
    }
  }

  /**
   * Bakes one thumb at a CSS-pixel height (no-op if already present).
   *
   * @param poster Artwork identity
   * @param image Decoded source
   * @param heightPx Target canvas height
   */
  private bakeAtHeight(
    poster: Poster,
    image: DecodedBitmap,
    heightPx: number,
  ): void {
    const height = Math.max(1, Math.round(heightPx))
    const key = `${height}:${poster.id}`
    if (this.thumbs.has(key)) return
    const naturalH = Math.max(1, image.naturalHeight)
    const naturalW = Math.max(1, image.naturalWidth)
    const width = Math.max(1, Math.round(height * (naturalW / naturalH)))
    try {
      const canvas = createOffscreenCanvas(width, height)
      if (canvas === null) {
        this.thumbs.set(key, null)
        return
      }
      const context = canvas.getContext('2d')
      if (context === null) {
        this.thumbs.set(key, null)
        return
      }
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'low'
      context.drawImage(image, 0, 0, width, height)
      this.thumbs.set(key, canvas)
    } catch {
      this.thumbs.set(key, null)
    }
  }

  /**
   * Eagerly bakes the three default LOD thumb heights after decode.
   *
   * @param poster Artwork
   * @param image Decoded source
   */
  private bakeDefaultThumbs(poster: Poster, image: DecodedBitmap): void {
    const heights = new Set(DEFAULT_LOD_CONFIG.bakeHeights)
    for (const height of heights) this.bakeAtHeight(poster, image, height)
  }

  /**
   * Returns a height-keyed thumb, baking now if the full image is already decoded.
   *
   * @param poster Artwork
   * @param heightPx Bake height (CSS px); legacy `'mid'|'far'` maps to default bake heights
   */
  thumbFor(
    poster: Poster,
    heightPx: number | ThumbTier,
  ): OffscreenSurface | null {
    const height = typeof heightPx === 'number'
      ? heightPx
      : heightPx === 'mid'
        ? THUMB_MID_HEIGHT
        : THUMB_FAR_HEIGHT
    const key = `${Math.max(1, Math.round(height))}:${poster.id}`
    if (this.thumbs.has(key)) return this.thumbs.get(key) ?? null
    const image = this.imageFor(poster)
    if (image === null) return null
    this.bakeAtHeight(poster, image, height)
    return this.thumbs.get(key) ?? null
  }

  /**
   * Picks artwork for a given row height per LOD tier kind.
   *
   * `solid` → `null`（调用方用 `poster.fill`）；`full` → 原图；`thumb` → 本档烘焙高。
   *
   * @param poster Artwork
   * @param posterPx `rowHeight * zoom`
   * @param lod LOD gates / kinds / bake heights
   * @param levelOverride 混合带内强制取更清晰档（跳过单色）
   */
  sourceFor(
    poster: Poster,
    posterPx: number,
    lod: LodConfig = DEFAULT_LOD_CONFIG,
    levelOverride?: LodLevel | null,
  ): CanvasImageSource | null {
    const level = levelOverride ?? lodLevelOf(posterPx, lod)
    const kind = lodKindAt(level, lod)
    if (kind === 'solid') return null
    if (kind === 'full') return this.imageFor(poster)
    for (let step = level; step >= 0; step -= 1) {
      if (lodKindAt(step as LodLevel, lod) !== 'thumb') continue
      const thumb = this.thumbFor(poster, lod.bakeHeights[step]!)
      if (thumb !== null) return thumb as CanvasImageSource
    }
    return this.imageFor(poster)
  }

  /**
   * Returns the sharpest decoded image for a poster.
   *
   * A poster with a detail encode waits for that file and never draws the wall encode, so a
   * zoom cannot swap one bitmap for another. Posters without a detail file use the wall encode.
   */
  imageFor(poster: Poster): DecodedBitmap | null {
    if (poster.srcHigh) {
      const detail = this.entry(poster, 'detail')
      if (!PosterImages.isDecoded(detail)) return null
      return detail.image
    }
    const wall = this.entry(poster, 'standard')
    if (!PosterImages.isDecoded(wall)) return null
    return wall.image
  }

  /**
   * Keeps the reported tier. Drawing no longer follows this flag; the sharpest encode is
   * always used. Returns whether the stored flag changed.
   */
  setTier(next: SourceTier): boolean {
    if (next === this.activeTier) return false
    this.activeTier = next
    return true
  }

  /**
   * Starts and awaits the decode of every listed poster at the active tier.
   *
   * The export needs finished pixels: `imageFor` deliberately returns null until a decode has
   * completed, so drawing straight away would leave holes in the PNG. Failures are swallowed —
   * a broken file simply stays a placeholder.
   */
  async decodeAll(posters: readonly Poster[], bakeThumbs = true): Promise<void> {
    await Promise.all(posters.map(async (poster) => {
      const cached = this.entry(poster, poster.srcHigh ? 'detail' : 'standard')
      if (cached.pending !== null) {
        await cached.pending
        return
      }
      if (bakeThumbs && cached.ready && cached.image !== null) {
        this.bakeDefaultThumbs(poster, cached.image)
      }
    }))
  }
}
