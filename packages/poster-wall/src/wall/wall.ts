/**
 * `PosterWall` owns the canvas, the animation loop and all wall state.
 *
 * It is the only module that knows about *both* the renderer and the browser: it keeps the
 * camera, recomputes rows when a setting changes, sizes the canvas, decides which source tier
 * to draw from, and runs the single `requestAnimationFrame` loop. Everything below it
 * (`layout`, `renderer`, `mosaic`, `camera`, `images`, `input`) is unaware of the others, which
 * is what makes each one small enough to read and test on its own.
 *
 * ### Two surfaces, one loop
 * Pressing the mosaic button runs a **live** lab assembly on this same canvas (`setupFrame` /
 * `renderFrame`), starting from the visitor's current pan/zoom, then hands off to the settled
 * portrait painters. Reduced-motion skips the assembly and jumps to the fit framing.
 */

import { normalizeOptions } from '../lab/shared/normalize'
import { lodConfigFromOptions } from './lod'
import { resizeImage } from './resize'
import { hidePosterRenderer, preparePosterRenderer, releasePosterRenderer } from '../lab/render/webgl-posters'
import { loadWallFrames } from './load-wall-frames'
import { buildRows, rowDirection, clampRowCount, stackPeriodOf } from './layout'
import { Camera } from './camera'
import {
  MIN_ZOOM,
  MOSAIC_FIT,
  MOSAIC_MOTION,
  PORTRAIT_IMAGE_WIDTH,
  canvasPixelRatioForZoom,
  fullCanvasPixelRatio,
  rowHeightFor,
} from './config'
import { hitTest, nearestPoster, wrap } from './geometry'
import { writeFrameReadout } from './dev-readout'
import { PosterImages } from './images'
import { WallInput } from './input'
import {
  blockToDrawn,
  buildMosaic,
  hitTestBlock,
  mosaicBlockKey,
  mosaicFitFor,
  paintMosaicBlocks,
  paintPortrait,
  paintPortraitTiles,
  portraitPaintPlan,
  PortraitDetail,
  type PortraitTier,
} from './mosaic'
import { portraitToBlob } from './mosaic-export'
import { posterCacheNeedsFrame } from './poster-cache'
import { paintWall } from './renderer'
import { bridgeWallToAssembly } from './assembly-bridge'
import type { DrawnPoster, Mosaic, MosaicBlock, MosaicSource, Point, Poster, PortraitAssets, PortraitTileSource, Row, ViewportSize, WallSettings } from './types'
import { slots as portraitSlots } from 'virtual:portrait-slots'
import { meta as portraitMeta } from 'virtual:portrait-meta'
import {
  cameraForView,
  clearFilledTierCache,
  renderFrame,
  setupFrame,
  setupFrameAsync,
  type FrameSetup,
} from '../lab/render/frame'
import type { Picture } from '../lab/scene'
import { currentPlan } from '../lab/data/posters'

/** What the wall publishes back to the page that owns it. */
export type WallHost = {
  /** Localized tour label for the hover overlay. */
  labelFor: (poster: Poster) => string
  /** Use dark text on a light fade, matching the site's light theme. */
  lightTitle?: boolean
  /**
   * Called when a poster is clicked or opened from the keyboard.
   *
   * The record is the renderer's live object and is rewritten on the next frame, so a host
   * that keeps it must copy it first (`snapshotPoster`).
   */
  onOpen: (item: DrawnPoster) => void
  /** Called when a gesture changed the zoom, so the control panel can follow it. */
  onZoom: (zoom: number) => void
  /** Enables playback once the scrolling wall has prepared its renderer. */
  onAssemblyReady?: (ready: boolean) => void
  /** Reports the fitted zoom while the finished portrait is interactive, or null on exit. */
  onPortraitFit?: (zoom: number | null) => void
}

/** Which surface the loop is painting right now. */
type MosaicPhase = 'idle' | 'entering' | 'holding' | 'leaving'

/** Idle-prewarmed live assembly plan ready to bind on enter without sync setupFrame. */
type PrewarmedAssembly = {
  /** Pan/zoom/viewport/rows key (travel excluded — wall drift would never hit). */
  viewKey: string
  setup: FrameSetup
  picture: Picture
  posters: Poster[]
  liveInput: Parameters<typeof setupFrame>[0]
  startPan: Point
  travel: Map<number, number>
}

export class PosterWall {
  readonly camera = new Camera()
  private readonly images: PosterImages
  private readonly input: WallInput
  /** Horizontal drift accumulated per row, in world units. */
  private readonly travel = new Map<number, number>()
  private readonly settings: WallSettings
  private readonly context: CanvasRenderingContext2D | null
  private rows: Row[] = []
  private stackPeriod = 1
  private viewport: ViewportSize = { width: 1, height: 1 }
  private rowHeight = 100
  private pausedRow: number | null = null
  private liftedKey: string | null = null
  private hover: Point | null = null
  private autoMove = true
  private reducedMotion = false
  private handle = 0
  private lastFrameTime = 0
  /** Whether the zoom moved since the last backing-store/tier pass. */
  private qualityDirty = false
  private readonly resizeObserver: ResizeObserver
  private readonly motionQuery: MediaQueryList | null
  private drawn: DrawnPoster[] = []
  private drawnCount = 0
  /** Copy under the pointer as of the last paint; the renderer already found it. */
  private hovered: DrawnPoster | null = null

  /** The generated plan as the build wrote it, fetched on first use. */
  private mosaicSource: MosaicSource | null = null
  /** The plan resolved into world rectangles, built once per session. */
  private mosaicLayout: Mosaic | null = null
  /** The prerendered portrait image and its two animations. */
  private portrait: PortraitAssets | null = null
  /** The decoded portrait image, used for the settled view and the export. */
  private portraitImage: HTMLImageElement | null = null
  private solidPortrait: HTMLImageElement | null = null
  private portraitLod = lodConfigFromOptions(normalizeOptions())
  private portraitPreview: ImageBitmap | null = null
  /** Last whole-image source actually displayed before a zoom gesture. */
  private displayedPortrait: CanvasImageSource | null = null
  private sharpPortrait: ImageBitmap | null = null
  private portraitWorker?: Worker
  private sharpPortraitFailed = false
  /**
   * The image's decode, started as soon as the portrait opens.
   *
   * It is 4.9 MB, which is a visible wait; the entrance does not need it until the animation hands
   * over a second later, so the transition starts on the animation alone and the image arrives
   * underneath it.
   */
  private portraitImagePromise: Promise<HTMLImageElement | null> | null = null
  /** Current painter for the development readout. */
  private tier: PortraitTier = 'image'
  /** Live assembly setup while `phase === 'entering'`. */
  private assemblySetup: FrameSetup | null = null
  /** Picture geometry used for the live assembly (includes offset centre). */
  private assemblyPicture: Picture | null = null
  /** Wall posters remapped with mosaic fills for lab artwork lookup. */
  private assemblyPosters: Poster[] = []
  /** Live enter setup inputs, to restore `currentPlan` after bake. */
  private streamLiveSetupInput: Parameters<typeof setupFrame>[0] | null = null
  /** Which plan `currentPlan()` currently matches (avoid setupFrame thrash). */
  private streamPlanBound: 'none' | 'live' = 'none'
  /** Latest idle-prewarmed enter plan (viewKey match → click skips setupFrame). */
  private prewarmed: PrewarmedAssembly | null = null
  /** Idle plan-prewarm timer (rAF / idle callback). */
  private planPrewarmHandle = 0
  /** True while a trailing setupFrame prewarm is running. */
  private planPrewarmRunning = false
  /** View key requested while a prewarm was in flight (trailing restart). */
  private planPrewarmPendingKey: string | null = null
  /** Idle callback id when `requestIdleCallback` is used. */
  private planPrewarmIdleId = 0
  /** Second-level thumbnails, prepared in small batches. */
  private readonly blockArtwork = new Map<string, CanvasImageSource>()
  private blockWarmFrame = 0
  private blockWarmIndex = 0
  /** Lazily loaded high-resolution tiles. */
  private readonly detail = new PortraitDetail(() => this.schedule())
  /** The detail level's own pixel size and tiles, or null until the portrait is loaded. */
  private detailLevel: { width: number; height: number; tiles: PortraitTileSource[] } | null = null
  /** The block whose cell is a hole because it is flying into the dialog, if any. */
  private liftedBlock: MosaicBlock | null = null
  private phase: MosaicPhase = 'idle'
  /** Milliseconds since the current transition started. */
  private transitionElapsed = 0
  private destroyed = false
  private preparation?: AbortController
  private assemblyReady = false
  private frameLoad?: ReturnType<typeof loadWallFrames>
  /** Zoom and pan the wall had when the mosaic was entered, restored on the way back. */
  private wallView: { zoom: number; pan: Point } | null = null
  /** A resize or a settings change arrived during the mosaic and waits for the wall. */
  private pendingLayout = false

  constructor(
    private readonly options: {
      posters: readonly Poster[]
      /**
       * Loads the portrait: the block plan and the three prerendered assets.
       *
       * A function rather than a value so nothing portrait-related is fetched until a visitor asks
       * for it, instead of delaying the wall's first paint.
       */
      loadPortrait: () => Promise<{ mosaic: MosaicSource; portrait: PortraitAssets }>
      canvas: HTMLCanvasElement
      host: HTMLElement
      /** Optional CSS cursors for the embedding site. */
      cursors?: Partial<Record<'default' | 'grab' | 'grabbing' | 'pointer', string>>
      settings: WallSettings
      /** Set false on drifting walls to warm the renderer but resample row positions at play time. */
      prewarmAssembly?: boolean
      wallHost: WallHost
    },
  ) {
    this.settings = { ...options.settings }
    this.context = options.canvas.getContext('2d', { alpha: true })
    this.images = new PosterImages(() => this.schedule())
    this.input = new WallInput(options.canvas, {
      camera: this.camera,
      requestZoom: (value) => this.changeZoom(value),
      schedule: () => this.schedule(),
      setHover: (point) => {
        if (this.phase === 'holding') {
          // The portrait has no hover title, so moving across it must not repaint at all: the
          // cursor is decided by a geometric hit test, which touches no canvas state.
          this.setCursor(this.blockAt(point) === null ? 'grab' : 'pointer')
          this.hover = null
          return false
        }
        this.hover = point
        // Clearing the hover must repaint: the title is painted into the canvas.
        return true
      },
      isInside: (x, y) => this.isInside(x, y),
      onOpen: (point) => this.open(point),
    })

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.reducedMotion = this.motionQuery.matches
    this.motionQuery.addEventListener('change', this.onMotionChange)
    // A tab/window switch fires no pointer event, so the hover must clear on the way out.
    window.addEventListener('blur', this.onWindowBlur)

    this.resizeObserver = new ResizeObserver(() => this.measure())
    this.resizeObserver.observe(options.host)
    this.measure()
    // Load mosaic + idle setupFrame in the background so Build can bind without a hitch.
    this.prefetchEnterPlan()
  }

  /**
   * Whether an idle-prewarmed assembly plan matches the current pan/zoom framing.
   */
  get enterPlanReady(): boolean {
    if (this.phase !== 'idle' || this.prewarmed === null) return false
    return this.prewarmed.viewKey === this.assemblyViewKey()
  }

  /**
   * Starts mosaic load + trailing plan prewarm without blocking the wall's first paint.
   */
  prefetchEnterPlan(): void {
    void this.ensureLayout()
      .then(() => {
        if (this.phase === 'idle') {
          this.schedulePlanPrewarm()
          this.schedule()
        }
      })
      .catch((error: unknown) => {
        console.error('enter plan prefetch failed', error)
      })
  }

  /** Requested zoom; the eased value being painted is `camera.zoom`. */
  get zoom(): number {
    return this.camera.targetZoom
  }

  /** Whether the mosaic owns the screen, including its two transitions. */
  get inMosaic(): boolean {
    return this.phase !== 'idle'
  }

  /**
   * Lowest zoom the controls may request right now.
   *
   * It drops below the wall's floor while the portrait is on screen, because on a short
   * viewport the whole image needs a wider framing than a single row ever does.
   */
  get minZoom(): number {
    return this.camera.minZoom
  }

  /**
   * Fills matching skeletons in place and rebuilds rows for other catalog changes.
   *
   * @param posters Next poster list (tour cards or the debug catalogue)
   */
  setPosters(posters: readonly Poster[]): void {
    this.resetPreparation()
    const previous = this.options.posters
    this.options.posters = posters
    this.blockArtwork.clear()
    this.blockWarmIndex = 0
    // Fill skeleton cells without disturbing row geometry or travel.
    if (this.phase === 'idle' && this.rows.length && previous.length === posters.length
      && previous.every((slot, i) => {
        const card = posters[i]!
        return !slot.src && card.src && slot.id === card.id
          && slot.aspect === card.aspect && slot.posterKey === card.posterKey
      })) {
      const cards = new Map(posters.map(card => [card.id, card]))
      for (const row of this.rows) {
        for (const cell of row.posters) Object.assign(cell, cards.get(cell.id))
      }
      this.prewarmed = null
      this.schedule()
      this.schedulePlanPrewarm()
      return
    }
    this.rebuildOrDefer()
  }

  /**
   * Hides one painted copy and freezes its row while a host dialog owns it.
   *
   * @param key Painted copy key, or null to release
   * @param row Row index to freeze, or null
   */
  setLift(key: string | null, row: number | null): void {
    // The dialog owns the hole only between image decode and the return landing.
    const returning = this.liftedKey !== null && key === null
    this.liftedBlock = key !== null && row !== null && row < 0
      ? this.mosaicLayout?.blocks.find(block => mosaicBlockKey(block) === key) ?? null
      : null
    this.liftedKey = key
    this.pausedRow = row
    this.input.setSuspended(row !== null || key !== null)
    if (returning) this.paint()
    else this.schedule()
  }

  /** Sets the row count and rebuilds the rows. */
  setRowCount(value: number): void {
    this.settings.rowCount = clampRowCount(value)
    this.rebuildOrDefer()
  }

  /** Sets the drift speed; rows pick it up when they are rebuilt. */
  setSpeed(value: number): void {
    this.settings.speed = value
    this.rebuildOrDefer()
  }

  /** Sets the tilt; only the painted angle changes, so a repaint is enough. */
  setTilt(value: number): void {
    this.settings.tilt = value
    if (this.phase !== 'idle') {
      // The wall cells under the entrance's opening frame would move; the change waits for it.
      this.pendingLayout = true
      return
    }
    this.schedule()
  }

  /**
   * Requests a zoom through the same path the controls and gestures use.
   *
   * Only the camera target changes here. The backing-store size and the source tier are applied
   * by `applyZoomQuality()` once the camera settles: reallocating the canvas (which re-rasterises
   * every visible poster) on each step of a fast zoom drag is what made the motion hitch.
   */
  changeZoom(value: number): void {
    this.camera.zoomTo(value)
    this.qualityDirty = true
    this.options.wallHost.onZoom(this.camera.targetZoom)
    // Cancel in-flight idle setupFrame so zoom paint is not blocked by a ~200ms plan rebuild.
    if (this.phase === 'idle') this.stopPlanPrewarm()
    this.schedule()
  }

  /** Multiplies the requested zoom; used by the compact mosaic toolbar. */
  zoomBy(factor: number): void {
    this.changeZoom(this.camera.targetZoom * factor)
  }

  /**
   * Starts or stops the row drift without losing the elapsed-time accumulator.
   *
   * @returns Whether rows are now drifting, so the caller's play/pause button can follow.
   */
  toggleMovement(): boolean {
    this.autoMove = !this.autoMove
    this.schedule()
    return this.autoMove
  }

  /** Resolves the plan into world rectangles, loading the plan and assets first if needed. */
  private async ensureLayout(): Promise<Mosaic> {
    if (this.mosaicSource === null || this.portrait === null) {
      const loaded = await this.options.loadPortrait()
      this.mosaicSource = loaded.mosaic
      this.portrait = loaded.portrait
    }
    this.mosaicLayout ??= buildMosaic(this.mosaicSource!, this.options.posters)
    // The tiles are published with their rectangles in the high-resolution level's pixels, so the
    // level's width is the largest right edge and its height the largest bottom edge.
    this.detailLevel ??= {
      width: Math.max(1, ...this.portrait!.tiles.map((tile) => tile.x + tile.width)),
      height: Math.max(1, ...this.portrait!.tiles.map((tile) => tile.y + tile.height)),
      tiles: this.portrait!.tiles,
    }
    if (this.portraitImagePromise === null) {
      // Started, not awaited: the caller needs the plan, not the pixels.
      this.portraitImagePromise = Promise.all([
        this.loadPortraitImage(this.portrait!.image),
        this.loadPortraitImage(this.portrait!.solid),
      ]).then(([image, solid]) => {
        this.solidPortrait = solid
        this.portraitImage = image
        // Repaint so the still view (or the crossfade onto it) picks the image up immediately.
        this.schedule()
        return image
      })
    }
    return this.mosaicLayout
  }

  /**
   * Decodes the prerendered portrait image once.
   *
   * It backs both the settled view and the export, so it is kept rather than re-decoded per use. A
   * broken file leaves it null; the per-block path still draws a correct portrait.
   */
  private async loadPortraitImage(src: string): Promise<HTMLImageElement | null> {
    const image = new Image()
    image.decoding = 'async'
    image.src = src
    try {
      await image.decode()
      return image
    } catch {
      return null
    }
  }

  /**
   * Resolves a point to a portrait block, or null when it is off the artwork.
   *
   * Client coordinates equal canvas coordinates here: the canvas covers the whole viewport.
   */
  private blockAt(point: Point | null): MosaicBlock | null {
    const layout = this.mosaicLayout
    if (layout === null || point === null) return null
    return hitTestBlock(point, layout, this.camera.zoom, this.camera.pan, this.viewport)
  }

  /**
   * Opens the mosaic via a live lab assembly on this canvas.
   *
   * Starts from the visitor's current pan/zoom (travel frozen), rebuilds opening match from
   * `viewAt(0)`, pulls to the picture framing, then hands off to settled portrait painters.
   * Reduced-motion skips assembly and jumps to the fit framing.
   *
   * @returns False when there is nothing to show or a transition is already running.
   */
  async enterMosaic(): Promise<boolean> {
    if (this.phase !== 'idle') return false
    if (this.options.prewarmAssembly === false && !this.assemblyReady) return false
    const layout = await this.ensureLayout()
    const frames = await this.frameLoad
    if (this.phase !== 'idle' || layout.blocks.length === 0) return false

    const startPan = { x: this.camera.pan.x, y: wrap(this.camera.pan.y, this.stackPeriod) }
    this.camera.setPan(startPan.x, startPan.y)
    this.wallView = { zoom: this.camera.zoom, pan: startPan }

    const fit = mosaicFitFor(this.viewport, layout)
    this.camera.minZoom = fit.zoom
    this.tier = 'image'
    this.displayedPortrait = null
    this.transitionElapsed = 0
    this.qualityDirty = true
    this.stopPlanPrewarm()

    if (this.reducedMotion) {
      this.camera.targetZoom = fit.zoom
      this.camera.zoom = fit.zoom
      this.camera.setPan(fit.pan.x, fit.pan.y)
      this.phase = 'holding'
      this.options.wallHost.onPortraitFit?.(fit.zoom)
      this.assemblySetup = null
      this.assemblyPicture = null
      this.syncCanvasResolution()
      this.options.wallHost.onZoom(this.camera.targetZoom)
      this.schedule()
      return true
    }

    // Fresh tier stamps so slots appear as fillAt is crossed, not from idle warm batches.
    clearFilledTierCache()

    const viewKey = this.assemblyViewKey(startPan, this.camera.zoom)
    const warmed = this.prewarmed
    if (warmed !== null && warmed.viewKey === viewKey) {
      // Bind prewarmed inputs, then re-pin currentPlan via setupFrame (cache hit when idle
      // bake did not steal the module plan; otherwise one rebuild restores live framing).
      for (const [row, value] of warmed.travel) this.travel.set(row, value)
      this.assemblyPosters = warmed.posters
      this.assemblyPicture = warmed.picture
      this.streamLiveSetupInput = warmed.liveInput
      this.assemblySetup = setupFrame(warmed.liveInput)
      this.streamPlanBound = 'live'
      this.phase = 'entering'
      this.syncCanvasResolution()
      this.options.wallHost.onZoom(this.camera.targetZoom)
      if (import.meta.env.DEV) console.info('[enter] prewarm hit')
      this.schedule()
      return true
    }

    this.assemblyPosters = this.assemblyPostersNow()
    this.streamLiveSetupInput = this.liveInput(this.assemblyPosters, startPan, frames)
    this.assemblyPicture = this.streamLiveSetupInput.picture
    const setupStarted = import.meta.env.DEV ? performance.now() : 0
    this.assemblySetup = setupFrame(this.streamLiveSetupInput)
    if (import.meta.env.DEV) {
      console.info('[enter] live setupFrameMs=', (performance.now() - setupStarted).toFixed(1))
    }
    this.streamPlanBound = 'live'
    this.phase = 'entering'
    this.syncCanvasResolution()
    this.options.wallHost.onZoom(this.camera.targetZoom)
    this.schedule()
    return true
  }

  /** Returns the finished portrait to its original framing for the current viewport. */
  readonly resetPortraitCamera = (): void => {
    if (this.phase !== 'holding' || this.mosaicLayout === null) return
    const fit = mosaicFitFor(this.viewport, this.mosaicLayout)
    this.camera.minZoom = fit.zoom
    this.qualityDirty = true
    this.camera.easeTo(fit.zoom, fit.pan)
    this.options.wallHost.onPortraitFit?.(fit.zoom)
    this.options.wallHost.onZoom(fit.zoom)
    this.schedule()
  }

  /**
   * Returns to the wall.
   *
   * There is no reverse flight to play: a second animation would cost another few megabytes for an
   * exit that only has to get out of the way. The animation layer is dropped and the portrait fades
   * as the wall fades back in, which is quicker and reads as the same motion in reverse.
   */
  exitMosaic(): void {
    if (this.phase !== 'entering' && this.phase !== 'holding') return
    this.transitionElapsed = 0
    hidePosterRenderer(this.options.canvas)
    this.phase = 'leaving'
    this.options.wallHost.onAssemblyReady?.(false)
    this.options.wallHost.onPortraitFit?.(null)
    this.liftedBlock = null
    this.liftedKey = null
    this.assemblySetup = null
    this.assemblyPicture = null
    this.streamLiveSetupInput = null
    this.streamPlanBound = 'none'

    this.camera.minZoom = MIN_ZOOM
    const view = this.wallView
    if (view !== null) this.camera.easeTo(view.zoom, view.pan, MOSAIC_MOTION.exitZoomResponse)
    this.syncCanvasResolution()
    this.qualityDirty = true
    this.schedule()
  }

  /**
   * Renders the settled portrait to a PNG blob, transparent where the target is transparent.
   *
   * The prerendered image is already the portrait at export resolution, so the file is a
   * re-encode rather than a second per-block render: it cannot disagree with what is on screen.
   */
  async exportMosaic(): Promise<Blob | null> {
    await this.ensureLayout()
    // The export is the image, so this one genuinely has to wait for it.
    this.portraitImage ??= await (this.portraitImagePromise ?? Promise.resolve(null))
    return portraitToBlob(this.portraitImage, PORTRAIT_IMAGE_WIDTH)
  }

  /** Freezes one row and hides one cell while its dialog is open. */
  beginLift(item: DrawnPoster): void {
    this.pausedRow = item.row
    this.liftedKey = item.key
    // A portrait block is remembered as well: the still image has no cell to skip, so the hole is
    // punched out of the blit instead.
    if (this.liftedBlock === null && item.row < 0) {
      this.liftedBlock = this.mosaicLayout?.blocks.find((block) => mosaicBlockKey(block) === item.key) ?? null
    }
    this.paint()
  }

  /** Releases the frozen row and the hidden cell after the poster has flown home. */
  endLift(): void {
    this.pausedRow = null
    this.liftedKey = null
    this.liftedBlock = null
    this.schedule()
  }

  /** Reports whether a client point lies inside the wall viewport. */
  isInside(x: number, y: number): boolean {
    const box = this.options.host.getBoundingClientRect()
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
  }

  /** Repaints immediately, used when the hovered title's language changes. */
  repaint(): void {
    this.paint()
  }

  /** Stops the loop, detaches listeners and observers. */
  destroy(): void {
    this.destroyed = true
    this.portraitWorker?.terminate()
    this.detail.destroy()
    cancelAnimationFrame(this.blockWarmFrame)
    this.sharpPortrait?.close()
    this.portraitPreview?.close()
    this.preparation?.abort()
    releasePosterRenderer(this.options.canvas)
    this.stopPlanPrewarm()
    this.prewarmed = null
    this.assemblySetup = null
    this.assemblyPicture = null
    this.input.destroy()
    this.resizeObserver.disconnect()
    this.motionQuery?.removeEventListener('change', this.onMotionChange)
    window.removeEventListener('blur', this.onWindowBlur)
    if (this.handle !== 0) cancelAnimationFrame(this.handle)
    this.handle = 0
  }

  /**
   * Resolves a click or keyboard request to one painted poster and opens it.
   *
   * @param point Click position, or null for a keyboard request. A click re-tests its own point
   * (the last paint may predate a pointer move); the keyboard reuses the copy the last paint
   * already found hovered, and only scans when the pointer is away from the wall.
   */
  private open(point: Point | null): void {
    if (this.liftedKey !== null) return

    // The portrait resolves a click geometrically: it has no draw records, because the settled view
    // is one blit (or, zoomed in, thousands of blocks nobody keeps records for).
    if (this.phase === 'holding') {
      const block = this.blockAt(point ?? { x: this.viewport.width / 2, y: this.viewport.height / 2 })
      if (block === null) return
      this.options.wallHost.onOpen(blockToDrawn(block, this.camera.zoom, this.camera.pan, this.viewport))
      return
    }

    const item = point === null
      ? this.hovered ?? nearestPoster({ x: this.viewport.width / 2, y: this.viewport.height / 2 }, this.drawn, this.drawnCount)
      : hitTest(point, this.drawn, this.drawnCount)
    if (item !== null) this.options.wallHost.onOpen(item)
  }

  /** Applies a row-shape change now, or keeps it for when the mosaic has returned the wall. */
  private rebuildOrDefer(): void {
    if (this.phase !== 'idle') {
      this.pendingLayout = true
      return
    }
    this.rebuild()
  }

  /** Rebuilds rows from the current settings and row height. */
  private rebuild(): void {
    this.rows = buildRows(this.options.posters, {
      rowCount: this.settings.rowCount,
      speed: this.settings.speed,
      rowHeight: this.rowHeight,
    })
    this.stackPeriod = stackPeriodOf(this.rows, this.rowHeight)
    // The row set changed, so the row travel no longer describes it.
    this.refreshSourceTier()
    this.prewarmed = null
    this.schedule()
    if (this.phase === 'idle') this.schedulePlanPrewarm()
  }

  /** Reads the viewport, sizes the canvas for it and rebuilds rows for the new row height. */
  private measure(): void {
    const host = this.options.host
    this.viewport = { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) }
    this.syncCanvasResolution()
    if (this.phase !== 'idle') {
      // Rows are rebuilt once the wall is back; changing their height mid-flight would move the
      // cells the posters left from. The mosaic framing does follow the viewport, though.
      this.pendingLayout = true
      this.resetPortraitCamera()
      return
    }
    this.rowHeight = rowHeightFor(this.viewport)
    this.rebuild()
  }

  /**
   * Sizes the canvas backing store for the settled zoom and screen density.
   *
   * Idle wall and mosaic both keep full device density so zoom never reallocates the backing
   * store just to drop resolution.
   */
  private syncCanvasResolution(): void {
    const canvas = this.options.canvas
    const density = window.devicePixelRatio || 1
    const ratio = this.phase === 'idle'
      ? canvasPixelRatioForZoom(this.camera.targetZoom, density)
      : fullCanvasPixelRatio(density)
    const width = Math.round(this.viewport.width * ratio)
    const height = Math.round(this.viewport.height * ratio)
    if (canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
  }

  /**
   * Pins drawing to the sharpest encode. Zoom no longer swaps source files.
   */
  private refreshSourceTier(): void {
    this.images.setTier('detail')
  }

  /**
   * Applies the work that depends on the settled zoom: the backing-store size. Canvas
   * reallocation is expensive, so it runs once per gesture rather than on every frame of it.
   */
  private applyZoomQuality(): void {
    this.qualityDirty = false
    this.syncCanvasResolution()
    this.refreshSourceTier()
    // Rebuild the enter plan only after the camera has settled, never during the gesture.
    if (this.phase === 'idle') this.schedulePlanPrewarm()
  }

  /** Coalesces every repaint request into one animation frame. */
  private schedule(): void {
    if (this.destroyed) return
    if (this.handle === 0) {
      // A test can only see the picture, not the camera, so the loop publishes whether it is
      // running. "Idle" is exactly the state in which nothing repaints on its own.
      if (import.meta.env.DEV) this.options.canvas.dataset.mosaicIdle = 'false'
      this.handle = requestAnimationFrame(this.frameTick)
    }
  }

  /** Advances the camera and row drift, paints, and keeps running while anything moves. */
  private frameTick = (now: number): void => {
    const delta = this.lastFrameTime === 0 ? 16 : Math.min(64, now - this.lastFrameTime)
    this.lastFrameTime = now
    const settling = this.camera.advance(delta, this.reducedMotion)

    // One resize + tier decision per gesture instead of one per frame of it.
    // Skip while entering: paintTransition owns the canvas; a mid-tick resize would clear it.
    const holdingTouch = this.phase === 'holding' && this.input.dragging
    if (!settling && !holdingTouch && this.qualityDirty && this.phase !== 'entering') this.applyZoomQuality()

    const previousElapsed = this.transitionElapsed
    if (this.phase === 'entering' || this.phase === 'leaving') {
      this.transitionElapsed += delta
      if (this.transitionElapsed >= this.transitionDuration()) this.finishTransition()
    }

    if (this.phase === 'idle' && this.autoMove && !this.reducedMotion) {
      for (const row of this.rows) {
        if (row.index === this.pausedRow) continue
        const direction = rowDirection(row.index)
        const travel = this.travel.get(row.index) ?? 0
        this.travel.set(row.index, travel + direction * row.speed * delta / 1000)
      }
    }

    // Compare timeline frames, not time since the last paint. Keeping the fractional
    // remainder lets a 60 Hz display present 45 frames per second instead of 30.
    const frameMs = 1000 / MOSAIC_MOTION.playbackFps
    if (
      this.phase !== 'entering'
      || previousElapsed === 0
      || Math.floor(this.transitionElapsed / frameMs) > Math.floor(previousElapsed / frameMs)
    ) {
      // Reserve most of the frame for drawing and compositing. Subtract any overrun
      // from the previous 60 Hz frame and use a shorter window on faster displays.
      const interval = 1000 / 60
      const budget = Math.max(0, Math.min(delta, interval) / 4 - Math.max(0, delta - interval))
      this.paint(now + budget)
    }

    const moving = settling || this.phase === 'entering' || this.phase === 'leaving'
    if (
      moving
      || (this.phase === 'idle' && this.autoMove && !this.reducedMotion)
      || (this.phase === 'idle' && posterCacheNeedsFrame())
    ) {
      this.handle = requestAnimationFrame(this.frameTick)
    } else {
      this.handle = 0
      this.lastFrameTime = 0
      if (import.meta.env.DEV) this.options.canvas.dataset.mosaicIdle = 'true'
    }
  }

  /** Paints one frame and remembers what a click can hit. */
  private paint(bakeDeadline?: number): void {
    if (this.context === null) return
    const startedAt = import.meta.env.DEV ? performance.now() : 0
    let reported = 0

    if (this.phase === 'entering' || this.phase === 'leaving') {
      reported = this.paintTransition()
    } else if (this.phase === 'holding' && this.mosaicLayout !== null) {
      reported = this.paintHolding(this.mosaicLayout)
    } else {
      const settled = paintWall({
        bakeDeadline,
        context: this.context,
        backing: { width: this.options.canvas.width, height: this.options.canvas.height },
        viewport: this.viewport,
        rows: this.rows,
        rowHeight: this.rowHeight,
        stackPeriod: this.stackPeriod,
        zoom: this.camera.zoom,
        pan: this.camera.pan,
        tiltDegrees: this.settings.tilt,
        rowTravel: this.travel,
        images: this.images,
        hover: this.hover,
        liftedKey: this.liftedKey,
        labelFor: this.options.wallHost.labelFor,
        lightTitle: this.options.wallHost.lightTitle ?? false,
      })
      // Keep the first visible wall paint ahead of motion data and texture uploads.
      if (!this.preparation && this.images.version && this.options.prewarmAssembly === false && this.mosaicLayout?.blocks.length && this.options.posters.some(poster => poster.src)) {
        this.preparation = new AbortController()
        void this.preparePlayback(this.preparation.signal)
      }
      this.drawn = settled.drawn
      this.drawnCount = settled.drawnCount
      this.hovered = settled.hovered
      reported = settled.drawnCount
      // A decode can finish more cells than one frame is allowed to bake.
      if (posterCacheNeedsFrame()) this.schedule()
    }

    if (this.phase === 'entering' || this.phase === 'leaving') {
      this.setCursor('default')
    } else if (this.phase === 'idle') {
      this.setCursor(this.input.dragging ? 'grabbing' : this.hovered !== null ? 'pointer' : 'grab')
    } else if (this.input.dragging) {
      // The settled portrait keeps whatever the hover handler set, except while dragging.
      this.setCursor('grabbing')
    }
    if (import.meta.env.DEV) {
      // Production builds drop this branch, and with it the `dev-readout` import.
      // The phase is the only way a test can tell a finished transition from a running one: the
      // canvas looks settled at both ends, and a fixed timeout races a slow machine.
      this.options.canvas.dataset.mosaicPhase = this.phase
      // Which of the three painters owns the settled portrait.
      this.options.canvas.dataset.mosaicMode = this.phase === 'holding' ? this.tier : 'image'
      writeFrameReadout(this.options.canvas, {
        drawnCount: reported,
        paintMs: performance.now() - startedAt,
        pixelRatio: this.options.canvas.width / Math.max(1, this.viewport.width),
      })
    }
  }

  /**
   * Total time a transition runs.
   *
   * Entering follows lab `fillSeconds`; leaving is a short fade back to the wall.
   */
  private transitionDuration(): number {
    if (this.reducedMotion) return 0
    if (this.phase === 'leaving') return MOSAIC_MOTION.exitOut
    const seconds = this.assemblySetup?.options.fillSeconds ?? MOSAIC_MOTION.fillSeconds
    return Math.max(1, seconds * 1000)
  }

  /** Request the full bitmap only after release. Keep the fitted preview visible during decode. */
  private requestSharpPortrait(image: HTMLImageElement): void {
    if (this.sharpPortrait || this.portraitWorker || this.sharpPortraitFailed) return
    /** Release the worker after a single decode and fall back to the original on failure. */
    const finish = (bitmap: ImageBitmap | null): void => {
      this.portraitWorker?.terminate()
      this.portraitWorker = undefined
      if (this.destroyed) {
        bitmap?.close()
        return
      }
      this.sharpPortraitFailed = !bitmap
      this.sharpPortrait = bitmap
      if (this.phase === 'holding') this.schedule()
    }
    try {
      const worker = new Worker(new URL('./portrait-worker.ts', import.meta.url), { type: 'module' })
      this.portraitWorker = worker
      /** Take ownership of the worker's bitmap without copying the pixels. */
      worker.onmessage = (event: MessageEvent<ImageBitmap | null>) => finish(event.data)
      /** Continue with the original image when a worker cannot load. */
      worker.onerror = () => finish(null)
      worker.postMessage(image.src)
    } catch {
      finish(null)
    }
  }

  /** Spread first-use texture uploads over the approach to the individual poster tier. */
  private warmBlocks = (): void => {
    this.blockWarmFrame = 0
    if (this.phase !== 'holding' || !this.mosaicLayout || this.camera.zoom < 0.5) return
    const height = this.portraitLod.bakeHeights[1]
    const posters = this.options.posters
    const end = Math.min(posters.length, this.blockWarmIndex + 3)
    while (this.blockWarmIndex < end) {
      const poster = posters[this.blockWarmIndex++]!
      const source = this.images.thumbFor(poster, height)
      if (source) this.blockArtwork.set(poster.id, source as CanvasImageSource)
    }
    if (this.blockWarmIndex < posters.length) this.blockWarmFrame = requestAnimationFrame(this.warmBlocks)
  }

  /** Resolve the same detail and blend as the assembly, including during pinch gestures. */
  private paintHolding(layout: Mosaic): number {
    if (this.camera.zoom >= 0.5 && !this.blockWarmFrame && this.blockWarmIndex < this.options.posters.length) {
      this.blockWarmFrame = requestAnimationFrame(this.warmBlocks)
    }
    const zooming = this.qualityDirty || this.camera.zoom !== this.camera.targetZoom
    const plan = portraitPaintPlan((layout.blocks[0]?.height ?? 0) * this.camera.zoom, this.portraitLod)
    this.tier = this.portraitImage ? plan.tier : 'blocks'
    // Nothing on the portrait is clickable through draw records, so the hover must be cleared here
    // rather than left over from the wall. Clicks and hovers are resolved geometrically instead.
    this.hovered = null
    this.hover = null
    this.drawnCount = 0

    const backing = { width: this.options.canvas.width, height: this.options.canvas.height }
    if (this.tier === 'image' && this.portraitImage !== null) {
      const preview = this.portraitPreview
      // Draw the entire source at the live transform so zooming out reveals matching pixels.
      if (!zooming || !this.displayedPortrait) {
        const width = layout.width * this.camera.zoom * backing.width / this.viewport.width
        const needsDetail = preview && width > preview.width + 1
        if (needsDetail) this.requestSharpPortrait(this.portraitImage)
        this.displayedPortrait = needsDetail
          ? this.sharpPortrait ?? (this.portraitWorker ? preview : this.portraitImage)
          : preview ?? this.portraitImage
      }
      paintPortrait({
        context: this.context!,
        backing,
        viewport: this.viewport,
        mosaic: layout,
        zoom: this.camera.zoom,
        pan: this.camera.pan,
        image: this.displayedPortrait,
        solid: this.solidPortrait,
        imageAlpha: plan.imageAlpha,
        lifted: this.liftedBlock,
        alpha: 1,
      })
      return layout.blocks.length
    }

    if (this.tier === 'tiles' && this.detailLevel !== null && this.portraitImage !== null) {
      paintPortraitTiles({
        context: this.context!,
        backing,
        viewport: this.viewport,
        mosaic: layout,
        level: this.detailLevel,
        zoom: this.camera.zoom,
        pan: this.camera.pan,
        detail: this.detail,
        lifted: this.liftedBlock,
        alpha: 1,
        fallback: this.sharpPortrait ?? this.portraitImage,
      })
      return layout.blocks.length
    }

    return paintMosaicBlocks({
      context: this.context!,
      backing,
      viewport: this.viewport,
      mosaic: layout,
      zoom: this.camera.zoom,
      pan: this.camera.pan,
      images: this.images,
      artwork: plan.level === 1 ? this.blockArtwork : undefined,
      liftedKey: this.liftedKey,
    })
  }

  /**
   * Stable enter-prewarm key: pan/zoom/viewport/rows (not travel — autoMove would never hit).
   *
   * @param pan Optional pan override
   * @param zoom Optional zoom override
   */
  private assemblyViewKey(pan = this.camera.pan, zoom = this.camera.zoom): string {
    return [
      this.viewport.width.toFixed(1),
      this.viewport.height.toFixed(1),
      this.settings.rowCount,
      zoom.toFixed(4),
      pan.x.toFixed(3),
      wrap(pan.y, this.stackPeriod).toFixed(3),
    ].join('|')
  }

  /**
   * Cancels a pending idle plan-prewarm callback.
   */
  private stopPlanPrewarm(): void {
    if (this.planPrewarmHandle !== 0) {
      cancelAnimationFrame(this.planPrewarmHandle)
      this.planPrewarmHandle = 0
    }
    if (this.planPrewarmIdleId !== 0 && typeof cancelIdleCallback === 'function') {
      cancelIdleCallback(this.planPrewarmIdleId)
      this.planPrewarmIdleId = 0
    }
    this.planPrewarmPendingKey = null
  }

  /**
   * Schedules idle setupFrame prewarm when framing (pan/zoom/viewport/rows) changes.
   *
   * Does not rebuild on a timer for travel — that stole the main thread every ~450ms.
   */
  private schedulePlanPrewarm(): void {
    if (this.options.prewarmAssembly === false) return
    if (this.reducedMotion || this.phase !== 'idle') return
    if (this.mosaicLayout === null) return
    if (!this.images.hasStartedLoads || this.images.hasPendingLoads) {
      this.stopPlanPrewarm()
      this.planPrewarmHandle = requestAnimationFrame(() => {
        this.planPrewarmHandle = 0
        this.schedulePlanPrewarm()
      })
      return
    }
    if (this.qualityDirty) return
    if (Math.abs(this.camera.zoom - this.camera.targetZoom) >= 0.001) return
    const viewKey = this.assemblyViewKey()
    if (
      this.prewarmed !== null
      && this.prewarmed.viewKey === viewKey
      && !this.planPrewarmRunning
    ) {
      return
    }
    if (this.planPrewarmRunning) {
      this.planPrewarmPendingKey = viewKey
      return
    }
    this.stopPlanPrewarm()
    const start = (): void => {
      this.planPrewarmHandle = 0
      this.planPrewarmIdleId = 0
      if (!this.images.hasStartedLoads || this.images.hasPendingLoads) {
        this.schedulePlanPrewarm()
        return
      }
      this.runPlanPrewarm()
    }
    if (typeof requestIdleCallback === 'function') {
      this.planPrewarmIdleId = requestIdleCallback(start, { timeout: 2000 })
      return
    }
    this.planPrewarmHandle = requestAnimationFrame(() => {
      this.planPrewarmHandle = requestAnimationFrame(start)
    })
  }

  /** Drop stale uploads when the catalogue or motion preference changes. */
  private resetPreparation(): void {
    this.preparation?.abort()
    this.preparation = undefined
    this.assemblyReady = false
    this.options.wallHost.onAssemblyReady?.(false)
    releasePosterRenderer(this.options.canvas)
  }

  /** Snapshot the current row travel for a preview or the actual click. */
  private liveInput(posters: Poster[], pan: Point, frames: Awaited<ReturnType<typeof loadWallFrames>>) {
    const bridge = bridgeWallToAssembly({
      viewport: this.viewport,
      zoom: this.camera.zoom,
      pan,
      stackPeriod: this.stackPeriod,
      travel: new Map(this.travel),
      posters,
      rowCount: this.settings.rowCount,
      speed: this.autoMove && !this.reducedMotion ? this.settings.speed : 0,
    }, portraitSlots, portraitMeta.rows, portraitMeta.aspect)
    return {
      frames,
      posters,
      slotPlan: portraitSlots,
      picture: bridge.picture,
      form: bridge.form,
      viewport: bridge.viewport,
      framingOverride: bridge.framingOverride,
      travel: bridge.travel,
    }
  }

  /** Resize off the playback path and keep the original available for zoom and export. */
  private async preparePortrait(signal: AbortSignal): Promise<void> {
    const image = await this.portraitImagePromise
    const layout = this.mosaicLayout
    if (!image || !layout || signal.aborted || typeof createImageBitmap === 'undefined') return
    const fit = mosaicFitFor(this.viewport, layout)
    const ratio = this.options.canvas.width / Math.max(1, this.viewport.width)
    const width = Math.min(image.naturalWidth, Math.ceil(layout.width * fit.zoom * ratio * 1.25))
    if (width < 1 || this.portraitPreview?.width === width) return
    try {
      const preview = await resizeImage(image.currentSrc || image.src, { width })
      if (signal.aborted) {
        preview.close()
        return
      }
      this.portraitPreview?.close()
      this.portraitPreview = preview
    } catch {
      // Browsers without bitmap resizing can still draw the original.
    }
  }

  /** Prime the real renderer without freezing the wall at the preview's row offsets. */
  private async preparePlayback(signal: AbortSignal): Promise<void> {
    const preview = this.preparePortrait(signal)
    if (!this.reducedMotion) {
      this.frameLoad ??= loadWallFrames()
      const posters = this.options.posters

      await preparePosterRenderer(this.options.canvas, posters, this.images, signal, async (canvas) => {
        const [frames] = await Promise.all([this.frameLoad, preview])
        if (signal.aborted) return
        const pan = { x: this.camera.pan.x, y: wrap(this.camera.pan.y, this.stackPeriod) }
        const input = this.liveInput(this.assemblyPostersNow(), pan, frames)
        const setup = setupFrame(input)
        renderFrame({
          ...input,
          portrait: this.solidPortrait && this.portraitImage
            ? { solid: this.solidPortrait, image: this.portraitPreview ?? this.portraitImage }
            : undefined,
          canvas,
          images: this.images,
          setup,
          view: cameraForView(setup).viewAt(0),
          pixelRatio: this.options.canvas.width / Math.max(1, this.viewport.width),
          forwardPlay: true,
          directPlayback: true,
        })
      })
    }
    await preview
    if (signal.aborted) return
    this.assemblyReady = true
    this.options.wallHost.onAssemblyReady?.(true)
  }

  /**
   * Builds assembly posters with mosaic fills when available.
   */
  private assemblyPostersNow(): Poster[] {
    const fillById = new Map(
      (this.mosaicSource?.posters ?? []).map((entry) => [entry.id, entry.fill] as const),
    )
    return this.options.posters.map((poster) => {
      const fill = fillById.get(poster.id) ?? this.images.averageFill(poster) ?? undefined
      return fill !== undefined ? { ...poster, fill } : poster
    })
  }

  /**
   * Runs one setupFrame prewarm for the current wall framing (trailing if viewKey moves).
   */
  private runPlanPrewarm(): void {
    if (this.phase !== 'idle' || this.mosaicLayout === null) return
    if (this.qualityDirty) return
    if (Math.abs(this.camera.zoom - this.camera.targetZoom) >= 0.001) return
    const viewKey = this.assemblyViewKey()
    this.planPrewarmRunning = true
    this.planPrewarmPendingKey = null
    const startPan = {
      x: this.camera.pan.x,
      y: wrap(this.camera.pan.y, this.stackPeriod),
    }
    const posters = this.assemblyPostersNow()
    const travel = new Map(this.travel)
    const bridge = bridgeWallToAssembly(
      {
        viewport: this.viewport,
        zoom: this.camera.zoom,
        pan: startPan,
        stackPeriod: this.stackPeriod,
        travel,
        posters,
        rowCount: this.settings.rowCount,
        speed: this.autoMove && !this.reducedMotion ? this.settings.speed : 0,
      },
      portraitSlots,
      portraitMeta.rows,
      portraitMeta.aspect,
    )
    const liveInput: Parameters<typeof setupFrame>[0] = {
      posters,
      slotPlan: portraitSlots,
      picture: bridge.picture,
      form: bridge.form,
      viewport: bridge.viewport,
      framingOverride: bridge.framingOverride,
      travel: bridge.travel,
    }
    void setupFrameAsync(liveInput).then((setup) => {
      if (setup === null || this.phase !== 'idle') return
      if (viewKey !== this.assemblyViewKey()) return
      this.prewarmed = {
        viewKey,
        setup,
        picture: bridge.picture,
        posters,
        liveInput,
        startPan,
        travel: new Map(bridge.travel),
      }
      this.streamLiveSetupInput = liveInput
      this.streamPlanBound = 'live'
      // Do not warmFilledTiersForEnter here: sampling future progress pre-stamps slots into the
      // tier blit, so fills appear in a few batches instead of one-by-one.
    }).finally(() => {
      this.planPrewarmRunning = false
      if (this.phase !== 'idle') return
      if (this.planPrewarmPendingKey !== null || this.prewarmed?.viewKey !== this.assemblyViewKey()) {
        this.schedulePlanPrewarm()
      }
    })
  }

  /** Restore the live plan when another renderer has replaced it. */
  private rebindLivePlan(): void {
    if (this.streamLiveSetupInput === null) return
    if (this.streamLiveSetupInput.frames && currentPlan()?.fixed?.frames === this.streamLiveSetupInput.frames
      && this.streamPlanBound === 'live') return
    this.assemblySetup = setupFrame(this.streamLiveSetupInput)
    this.streamPlanBound = 'live'
  }

  /** Paint the live assembly or fade back to the wall. */
  private paintTransition(): number {
    this.drawnCount = 0
    this.hovered = null

    if (this.phase === 'entering' && this.streamLiveSetupInput !== null) {
      this.rebindLivePlan()
      const setup = this.assemblySetup
      if (setup === null) return 0
      const duration = Math.max(1, this.transitionDuration())
      const frames = this.streamLiveSetupInput?.frames
      const progress = frames
        ? Math.min(1, Math.floor(this.transitionElapsed * frames.fps / 1000) / frames.count)
        : Math.min(1, this.transitionElapsed / duration)
      const view = cameraForView(setup).viewAt(progress)
      const canvas = this.options.canvas
      const pixelRatio = canvas.width / Math.max(1, this.viewport.width)
      try {
        const report = renderFrame({
          canvas,
          images: this.images,
          posters: this.assemblyPosters,
          portrait: this.solidPortrait && this.portraitImage
            ? { solid: this.solidPortrait, image: this.portraitPreview ?? this.portraitImage }
            : undefined,
          slotPlan: portraitSlots,
          picture: this.assemblyPicture ?? {
            rows: portraitMeta.rows,
            aspect: portraitMeta.aspect,
            share: { ...MOSAIC_FIT },
          },
          setup,
          view,
          pixelRatio,
          forwardPlay: true,
          directPlayback: true,
        })
        this.camera.targetZoom = view.zoom
        this.camera.zoom = view.zoom
        this.camera.setPan(view.pan.x, view.pan.y)
        return report.drawn
      } catch (error) {
        console.error('enter paint failed', error)
        return 0
      }
    }

    // Leaving: fade the infinite wall back in under the easing camera.
    const context = this.context!
    const canvas = this.options.canvas
    const ratio = canvas.width / Math.max(1, this.viewport.width)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, this.viewport.width, this.viewport.height)
    const wallAlpha = this.wallAlpha()
    if (wallAlpha > 0) {
      const settled = paintWall({
        context,
        backing: { width: canvas.width, height: canvas.height },
        viewport: this.viewport,
        rows: this.rows,
        rowHeight: this.rowHeight,
        stackPeriod: this.stackPeriod,
        zoom: this.camera.zoom,
        pan: this.camera.pan,
        tiltDegrees: this.settings.tilt,
        rowTravel: this.travel,
        images: this.images,
        hover: null,
        liftedKey: this.liftedKey,
        clear: false,
        alpha: wallAlpha,
        labelFor: this.options.wallHost.labelFor,
      })
      this.drawn = settled.drawn
      this.drawnCount = settled.drawnCount
      return settled.drawnCount
    }
    return 0
  }

  /** Opacity of the wall pass while leaving the portrait. */
  private wallAlpha(): number {
    const duration = Math.max(1, this.transitionDuration())
    if (this.phase === 'leaving') {
      const start = duration * 0.55
      return Math.max(0, Math.min(1, (this.transitionElapsed - start) / Math.max(1, duration - start)))
    }
    return 0
  }

  /** Moves from a transition into its settled state and settles the deferred layout work. */
  private finishTransition(): void {
    const entering = this.phase === 'entering'
    this.phase = entering ? 'holding' : 'idle'
    this.transitionElapsed = this.transitionDuration()
    if (entering) {
      if (this.assemblySetup) this.portraitLod = lodConfigFromOptions(this.assemblySetup.options)
      hidePosterRenderer(this.options.canvas)
      const layout = this.mosaicLayout
      if (layout !== null) {
        const fit = mosaicFitFor(this.viewport, layout)
        this.camera.minZoom = fit.zoom
        this.camera.targetZoom = fit.zoom
        this.camera.zoom = fit.zoom
        this.camera.setPan(fit.pan.x, fit.pan.y)
        this.options.wallHost.onPortraitFit?.(fit.zoom)
      }
      this.assemblySetup = null
      this.assemblyPicture = null
      this.streamLiveSetupInput = null
      this.streamPlanBound = 'none'
      this.qualityDirty = true
      this.options.wallHost.onZoom(this.camera.targetZoom)
      this.schedule()
      return
    }

    this.assemblySetup = null
    this.assemblyPicture = null
    this.streamLiveSetupInput = null
    this.streamPlanBound = 'none'
    this.wallView = null
    this.options.wallHost.onAssemblyReady?.(this.assemblyReady)
    if (this.pendingLayout) {
      this.pendingLayout = false
      this.measure()
    }
    this.applyZoomQuality()
    this.options.wallHost.onZoom(this.camera.targetZoom)
    this.prewarmed = null
    this.schedule()
    this.schedulePlanPrewarm()
  }

  /** Keep native cursor names for hosts without custom artwork. */
  private setCursor(state: 'default' | 'grab' | 'grabbing' | 'pointer'): void {
    this.options.host.style.cursor = this.options.cursors?.[state] ?? state
  }

  /** Drops the hover cursor when the page loses focus, so no title stays pinned. */
  private onWindowBlur = (): void => {
    this.input.clearHover()
  }

  /** Mirrors the reduced-motion preference and repaints the wall in its new state. */
  private onMotionChange = (event: MediaQueryListEvent): void => {
    this.resetPreparation()
    this.reducedMotion = event.matches
    this.schedule()
  }
}
