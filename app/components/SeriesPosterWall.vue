<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SeriesPosterCard } from '~~/shared/series-poster-rows.ts'
import type { PosterWallPlaceholder } from '~~/shared/poster-wall-placeholders.ts'
import {
  advancePosterWallOffset,
  clampPosterWallZoom,
  layoutPosterWall,
  posterWallCopyOffset,
  posterWallPinchZoom,
  posterWallTileCount,
  posterWallTileOffset,
  posterWallWrap,
  POSTER_WALL_CONFIG,
  POSTER_WALL_DEFAULT_ASPECT,
  type PosterWallCell,
  type PosterWallPick,
  type PosterWallRow,
} from '~~/shared/poster-wall.ts'

const props = withDefaults(
  defineProps<{
    /** Tours to place on the wall (already filtered). */
    tours: readonly SeriesPosterCard[]
    /**
     * Skeleton slots shown before the catalog is ready. The page builds these
     * from committed tour and poster JSON, so the first paint can already drift
     * with boxes shaped like the posters that will fill them.
     */
    placeholders?: readonly PosterWallPlaceholder[]
    /** When true, stop the drift (Apple HIG: motion is optional). */
    reducedMotion?: boolean
    /** Fill the viewport (dedicated `/series/wall` page). */
    fullscreen?: boolean
    /** Page zoom for the whole wall, already clamped by the page. */
    zoom?: number
    /** Rendered copy currently lifted into the dialog; it stays hidden here. */
    liftedKey?: string | null
    /** Row frozen while the dialog is open, so the slot does not drift away. */
    pausedRow?: number | null
  }>(),
  {
    placeholders: () => [],
    reducedMotion: false,
    fullscreen: false,
    zoom: 1,
    liftedKey: null,
    pausedRow: null,
  },
)

const emit = defineEmits<{
  /** A poster was clicked; carries what the dialog needs to morph it. */
  select: [pick: PosterWallPick]
  /** Fired for ctrl/⌘ + wheel and pinch, carrying a zoom delta. */
  zoom: [delta: number]
}>()

/**
 * One wall entry: either a real tour card or a skeleton slot. Both carry an
 * aspect ratio, so a skeleton and the image that replaces it occupy the same
 * box and nothing shifts on load.
 */
type WallEntry = {
  /** Tour id, or the skeleton slot key. */
  id: string
  /** Width ÷ height of the poster slot. */
  aspect: number
  /** Artwork identity used to keep equal posters off one row. */
  key: string
  /** Real card; `null` while the entry is only a skeleton. */
  tour: SeriesPosterCard | null
  /** Packaged poster path, or `null` for a skeleton-only slot. */
  posterSrc: string | null
}

/** One rendered poster: its cell, its row copy, and the entry it shows. */
type WallItem = {
  key: string
  cell: PosterWallCell
  row: PosterWallRow
  /** Which horizontal copy of the row this poster belongs to. */
  copy: number
  /** Which vertical tile of the row stack this poster belongs to. */
  tile: number
  entry: WallEntry
  /** First-paint transform; the animation loop overwrites it each frame. */
  base: string
}

const wallRef = ref<HTMLElement | null>(null)
const planeRef = ref<HTMLElement | null>(null)
const viewportSize = ref({ width: 1200, height: 800 })
/** Pointer position relative to the wall center, in screen pixels; null outside. */
const pointer = ref<{ x: number; y: number } | null>(null)
/** Poster currently under the pointer (its name shows and its row pauses). */
const hoveredKey = ref<string | null>(null)
/** True while a press is panning the wall (drives the grabbing cursor). */
const dragging = ref(false)

let resizeObserver: ResizeObserver | null = null

/**
 * Entries to lay out: real tour cards once the catalog is ready, otherwise the
 * page's skeleton slots. Both carry a precomputed aspect, so nothing has to
 * download before the wall can be drawn at its final shapes.
 */
const entries = computed<WallEntry[]>(() => {
  if (props.tours.length > 0) {
    return props.tours.map((tour) => ({
      id: tour.id,
      aspect: tour.posterAspect ?? POSTER_WALL_DEFAULT_ASPECT,
      key: tour.posterKey,
      tour,
      posterSrc: tour.posterSrc,
    }))
  }
  return props.placeholders.map((slot) => ({
    id: slot.id,
    aspect: slot.aspect > 0 ? slot.aspect : POSTER_WALL_DEFAULT_ASPECT,
    // One skeleton per tour, so duplicate artwork never shares a row even here.
    key: slot.id,
    tour: null,
    posterSrc: null,
  }))
})

/** True while the wall is drawing skeleton slots instead of real posters. */
const skeletonOnly = computed(() => props.tours.length === 0)

/**
 * Screen position of a cell before any drift, pan, or zoom. Deterministic for a
 * given layout, so the server render and the first animation frame agree: the
 * skeleton wall is visible before hydration instead of starting off-screen, and
 * it does not jump when the client takes over.
 */
const baseTransformOf = (row: PosterWallRow, cell: PosterWallCell, copy: number, tile: number): string => {
  const periodY = layout.value.periodY
  const tiles = verticalTiles.value
  const { width, height } = viewportSize.value
  const x =
    posterWallWrap(cell.x, row.period) -
    row.period / 2 +
    posterWallCopyOffset(row.copies, copy) * row.period
  const y =
    periodY > 0
      ? posterWallWrap(row.y, periodY) - periodY / 2 + posterWallTileOffset(tiles, tile) * periodY
      : 0
  return `translate3d(${(width / 2 + x - cell.width / 2).toFixed(2)}px, ${(
    height / 2 +
    y -
    cell.height / 2
  ).toFixed(2)}px, 0)`
}

/**
 * Drifting rows for the current viewport, plus rows outside it and copies wide
 * enough to cover the zoomed-out plane. Poster size never depends on the zoom.
 */
/**
 * How far the wall can be zoomed out right now, as a multiplier for the tiles
 * needed. At 100% or closer this is `1`, so the page does not render extra
 * copies (posters, DOM nodes, HTML bytes) for a zoom-out the visitor may never
 * use; zooming out recomputes the layout and adds them.
 */
const zoomReserve = computed(() => 1 / Math.min(1, clampPosterWallZoom(props.zoom)))

const layout = computed(() =>
  layoutPosterWall(
    entries.value.map((entry) => entry.aspect),
    viewportSize.value,
    {
      // Two tours sharing one poster image are kept in different rows.
      keys: entries.value.map((entry) => entry.key),
      overscanRows: POSTER_WALL_CONFIG.dragOverscanRows,
      copyWidth: viewportSize.value.width * zoomReserve.value,
    },
  ),
)

/** How many times the row stack is tiled vertically so the wrap never shows a gap. */
const verticalTiles = computed(() => {
  const period = layout.value.periodY
  if (period <= 0) return 1
  const needed = viewportSize.value.height * zoomReserve.value
  return posterWallTileCount(needed, period)
})

/**
 * Every poster to render, in DOM order. Each row is rendered `copies` times
 * horizontally and the stack is tiled vertically, so neither drift nor panning
 * ever shows a gap.
 */
const items = computed<WallItem[]>(() => {
  const tiles = verticalTiles.value
  return layout.value.rows.flatMap((row) =>
    Array.from({ length: row.copies }, (_, copy) =>
      Array.from({ length: tiles }, (_, tile) =>
        row.cells.map((cell) => ({
          key: `${row.index}-${copy}-${tile}-${cell.index}`,
          cell,
          row,
          copy,
          tile,
          entry: entries.value[cell.index] ?? entries.value[0],
          /** First-paint position, before the animation loop takes over. */
          base: baseTransformOf(row, cell, copy, tile),
        })),
      ).flat(),
    ).flat(),
  )
})

/** Pointer pan added on top of the drift (wall-space px). Both axes wrap. */
let panX = 0
let panY = 0
/** Release momentum, in wall-space pixels per millisecond. */
let velocityX = 0
let velocityY = 0
/** True while the pointer is pressed on the wall. */
let pressing = false
/** True once the press travelled past the drag threshold. */
let moved = false
/** Whether the click that follows this press must be ignored. */
let swallowClick = false
/** Pointer that started the current press. */
let pressPointerId: number | null = null
let pressX = 0
let pressY = 0
let lastX = 0
let lastY = 0
let lastMoveAt = 0

/**
 * Fingers currently on the wall (pointer id → last position). Two of them turn
 * the wall into a pinch, which is how a touch screen zooms the page.
 */
const activePointers = new Map<number, { x: number; y: number }>()
/** True from the second finger landing until the last one lifts. */
let pinching = false
/** Finger spread (px) and page zoom when the current pinch began. */
let pinchStartDistance = 1
let pinchStartZoom = 1
/** Zoom the pinch last asked for; every move emits only the difference. */
let pinchRequestedZoom = 1

/** Drift offset per row, advanced each frame. */
const offsets: number[] = []
/**
 * Live poster elements keyed by item key, with the last transform written so an
 * unchanged frame does not touch the DOM again.
 */
const elements = new Map<
  string,
  {
    /** The poster button that gets positioned every frame. */
    poster: HTMLElement
    /** Its image, or `null` while its source is still waiting to be released. */
    image: HTMLImageElement | null
    /** Its hover name overlay, or `null` for a skeleton slot. */
    name: HTMLElement | null
    /** Last transform written, so an unchanged frame skips the style write. */
    transform: string
  }
>()
/** Images already revealed, so a reconcile pass never repeats the work. */
const revealedImages = new WeakSet<HTMLImageElement>()
/** Images waiting for their decode, so a second pass does not queue it twice. */
const pendingReveals = new WeakSet<HTMLImageElement>()

/**
 * Reveals one decoded poster and drops the flat slot under it. The image is painted
 * opaque from the moment it is inserted: it is never faded in from `opacity: 0`,
 * because a transparent image inside a drifting, GPU-composited layer can keep a
 * stale raster — the file finishes downloading but the slot stays blank until some
 * hover writes a style and forces the repaint.
 */
const revealImage = (image: HTMLImageElement): void => {
  if (revealedImages.has(image)) return
  revealedImages.add(image)
  const src = image.getAttribute('src')
  if (src !== null) loadedSrcs.add(src)
  const skeleton = image.parentElement?.querySelector<HTMLElement>('.poster-wall__skeleton')
  if (skeleton !== null && skeleton !== undefined) skeleton.style.visibility = 'hidden'
}

/**
 * Reveals a poster only once its pixels are decoded, not merely downloaded.
 *
 * Hiding the flat slot is the style write that makes the poster's composited
 * layer raster again with its artwork. Doing that on `load` alone was a race: the
 * bytes are in memory but an asynchronously decoded image can still paint as
 * nothing, so the layer kept a raster taken while it was empty and the poster
 * stayed blank however long the visitor waited — until an unrelated repaint (a
 * hover writing another style) drew it. `decode()` resolves when the image is
 * ready to be presented, so the reveal that follows can never cache a blank
 * raster. A failed decode (the source was replaced, or the file is broken) only
 * reveals if the pixels really are there.
 */
const revealWhenDecoded = (image: HTMLImageElement): void => {
  if (revealedImages.has(image) || pendingReveals.has(image)) return
  pendingReveals.add(image)
  const src = image.getAttribute('src')
  const reveal = (): void => {
    pendingReveals.delete(image)
    // A later source on the same element owns the reveal, and an image without
    // usable pixels would only cache another blank raster.
    if (image.getAttribute('src') !== src) return
    if (!(image.complete && image.naturalWidth > 0)) return
    revealImage(image)
  }
  if (typeof image.decode === 'function') void image.decode().then(reveal, reveal)
  else reveal()
}

/**
 * Reveals any poster whose image already finished while its `load` event was missed
 * (a cache hit that completes before the listener is attached, or a source released
 * in the same frame it decoded). Runs with the loading-priority scan, so a
 * downloaded poster can never stay invisible until something else repaints it.
 * The image is looked up on the DOM, because the ref recorded at mount can predate
 * the `<img>`: a source is released only after the poster has mounted.
 */
const reconcileRevealed = (): void => {
  for (const entry of elements.values()) {
    const image =
      entry.image ?? entry.poster.querySelector<HTMLImageElement>('.poster-wall__img')
    if (image === null) continue
    entry.image = image
    if (revealedImages.has(image)) continue
    if (image.complete && image.naturalWidth > 0) revealWhenDecoded(image)
  }
}

/**
 * Item lookup for the per-element ref callback. Without it every ref scans the
 * whole item list, which is quadratic in the number of rendered posters.
 */
const itemsByKey = computed(() => {
  const map = new Map<string, WallItem>()
  for (const item of items.value) map.set(item.key, item)
  return map
})
let frame = 0
let lastFrame = 0
/** Glide value of the zoom transform; eased toward the `zoom` prop each frame. */
let view = 1
/** Last zoom written to the plane, so the transform is only touched on change. */
let paintedView = Number.NaN
/**
 * Poster sources allowed to download. Only grows: a source that has been
 * released keeps its image even after it drifts off screen.
 */
const readySrcs = ref<ReadonlySet<string>>(new Set())
/** Sources whose image already decoded, so later copies reveal instantly. */
const loadedSrcs = new Set<string>()
/** Wall clock when the loop started; opens the load window to every poster. */
let startedAt = 0
/** Last loading-priority scan (ms), so the per-frame loop only rescans periodically. */
let priorityAt = 0

/** Reads the live viewport box into `viewportSize`. */
const measureViewport = (): void => {
  const el = wallRef.value
  if (el === null) return
  const rect = el.getBoundingClientRect()
  viewportSize.value = { width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
}

/** Writes the current zoom glide to the wall plane as one transform. */
const applyView = (): void => {
  const plane = planeRef.value
  if (plane === null) return
  const rounded = Math.round(view * 10000) / 10000
  if (rounded === paintedView) return
  paintedView = rounded
  plane.style.transform = `scale(${rounded})`
}

/**
 * Wall-space X of one poster, wrapped into the strip, shifted by its copy and
 * by the drag pan. Copies are anchored on whole periods around the wrapped base,
 * so a row always reaches both edges of the viewport without the anchor moving
 * when the zoomed-out plane asks for one more copy.
 */
const positionOf = (item: WallItem, offset: number): number =>
  posterWallWrap(item.cell.x + offset + panX, item.row.period) -
  item.row.period / 2 +
  posterWallCopyOffset(item.row.copies, item.copy) * item.row.period

/**
 * Wall-space Y of one poster relative to the wall center. The row stack wraps
 * by `periodY` and is tiled vertically, which makes it endless vertically too.
 * Tiles sit on whole periods around the center, so more tiles extend the stack
 * instead of sliding it half a row.
 */
const rowYOf = (item: WallItem): number => {
  const period = layout.value.periodY
  if (period <= 0) return 0
  return (
    posterWallWrap(item.row.y + panY, period) -
    period / 2 +
    posterWallTileOffset(verticalTiles.value, item.tile) * period
  )
}

/**
 * Whether one rendered poster currently sits on screen, with a margin so a row
 * about to drift in still starts early. Uses wall space scaled by the zoom
 * glide, which is cheaper than measuring 300 DOM rects.
 */
const isOnScreen = (item: WallItem, margin: number): boolean => {
  const { width, height } = viewportSize.value
  const x = positionOf(item, offsets[item.row.index] ?? 0) * view
  const y = rowYOf(item) * view
  const halfWidth = (item.cell.width / 2) * view
  const halfHeight = (item.cell.height / 2) * view
  return (
    x + halfWidth >= -margin &&
    x - halfWidth <= width + margin &&
    y + halfHeight >= -margin &&
    y - halfHeight <= height + margin
  )
}

/**
 * Releases poster sources for download, on-screen ones first. `includeAll` ends
 * the priority window and releases the rest, so the wall fills in completely
 * without every off-screen image competing with the visible ones up front.
 */
const refreshLoadingPriority = (includeAll: boolean): void => {
  const current = readySrcs.value
  const next = new Set(current)
  let changed = false
  for (const item of items.value) {
    const src = item.entry.posterSrc
    if (src === null || next.has(src)) continue
    if (includeAll || isOnScreen(item, POSTER_WALL_CONFIG.loadMarginPx)) {
      next.add(src)
      changed = true
    }
  }
  if (changed) readySrcs.value = next
}

/**
 * Writes one poster’s position. Positions are applied imperatively (never bound
 * in the template) so a re-render can never reset a poster to a stale spot —
 * that reset was what made the wall flicker under the cursor.
 */
const place = (item: WallItem): void => {
  const entry = elements.get(item.key)
  if (entry === undefined) return
  const { width, height } = viewportSize.value
  const offset = offsets[item.row.index] ?? 0
  const x = positionOf(item, offset)
  const y = rowYOf(item)
  const transform = `translate3d(${(width / 2 + x - item.cell.width / 2).toFixed(
    2,
  )}px, ${(height / 2 + y - item.cell.height / 2).toFixed(2)}px, 0)`
  // Same spot as last frame (a paused row, or no drift): skip the style write.
  if (transform === entry.transform) return
  entry.transform = transform
  entry.poster.style.transform = transform
}

/** Shows the tour name on the hovered poster only. */
const applyHover = (key: string | null): void => {
  if (key === hoveredKey.value) return
  hoveredKey.value = key
  for (const [itemKey, entry] of elements) {
    if (entry.name === null) continue
    entry.name.style.opacity = itemKey === key ? '1' : '0'
    entry.name.setAttribute('aria-hidden', itemKey === key ? 'false' : 'true')
  }
}

/** Hit-tests a screen point (relative to the wall center) against the posters. */
const hitTest = (x: number, y: number): WallItem | null => {
  const { height } = viewportSize.value
  // The plane is scaled, so convert the screen point into wall space.
  const wallX = x / view
  const wallY = y / view
  for (const item of items.value) {
    // The lifted poster is invisible, so it must not swallow hover either.
    if (item.key === props.liftedKey) continue
    // A skeleton slot has no tour to name or open; leave hover to its neighbours.
    if (item.entry.tour === null) continue
    const offset = offsets[item.row.index] ?? 0
    const rowY = rowYOf(item)
    const cellX = positionOf(item, offset)
    if (
      Math.abs(wallX - cellX) <= item.cell.width / 2 &&
      Math.abs(wallY - rowY) <= item.cell.height / 2
    ) {
      return item
    }
  }
  return null
}

/** Eases the zoom glide toward the requested zoom (smooth button / wheel zoom). */
const easeView = (deltaMs: number): void => {
  const target = props.zoom
  if (view === target) return
  // Reduced motion snaps instead of gliding.
  if (props.reducedMotion) {
    view = target
    applyView()
    return
  }
  const factor = 1 - Math.exp(-deltaMs / POSTER_WALL_CONFIG.zoomSmoothingMs)
  view += (target - view) * factor
  if (Math.abs(target - view) < 0.001) view = target
  applyView()
}

/**
 * Paints one frame: applies release momentum, eases the zoom, advances every row
 * (unless hovered, frozen by the dialog, or being dragged), and writes each
 * poster’s position. No per-poster scaling is applied, so the sizes stay equal.
 */
const paint = (deltaMs: number): void => {
  const current = layout.value
  if (current.rows.length === 0) return
  easeView(deltaMs)

  // Momentum keeps the wall moving for a moment after the pointer lifts.
  if (!pressing && (velocityX !== 0 || velocityY !== 0)) {
    panX += velocityX * deltaMs
    panY += velocityY * deltaMs
    const decay = Math.exp(-deltaMs / POSTER_WALL_CONFIG.dragMomentumMs)
    velocityX *= decay
    velocityY *= decay
    if (Math.abs(velocityX) < 0.01) velocityX = 0
    if (Math.abs(velocityY) < 0.01) velocityY = 0
  }

  // A drag stops the drift so the posters follow the pointer exactly.
  const canDrift = !props.reducedMotion && !pressing
  const hovered =
    pressing || pointer.value === null ? null : hitTest(pointer.value.x, pointer.value.y)
  const hoverPausedRow = POSTER_WALL_CONFIG.hoverPausesRow ? (hovered?.row.index ?? null) : null
  const frozenRow = props.pausedRow ?? hoverPausedRow
  for (const row of current.rows) {
    const previous = offsets[row.index] ?? 0
    offsets[row.index] =
      canDrift && row.index !== frozenRow
        ? advancePosterWallOffset(previous, row, deltaMs)
        : previous
  }

  for (const item of items.value) place(item)
  applyHover(hovered?.key ?? null)
}

/** Animation loop: advance and paint until the component unmounts. */
const tick = (now: number): void => {
  const deltaMs = lastFrame === 0 ? 0 : Math.min(64, now - lastFrame)
  lastFrame = now
  paint(deltaMs)
  // Release newly visible posters a few times a second; once the priority
  // window closes, everything is released so nothing stays a skeleton forever.
  if (now - priorityAt >= 200) {
    priorityAt = now
    refreshLoadingPriority(now - startedAt >= POSTER_WALL_CONFIG.viewportLoadDelayMs)
    reconcileRevealed()
  }
  frame = requestAnimationFrame(tick)
}

/** Tracks the pointer so hover works even while rows drift. */
const onPointerMove = (event: PointerEvent): void => {
  const el = wallRef.value
  // A pinch owns the pointers; its window listener updates them instead.
  if (el === null || pressing || pinching) return
  const rect = el.getBoundingClientRect()
  pointer.value = {
    x: event.clientX - rect.left - rect.width / 2,
    y: event.clientY - rect.top - rect.height / 2,
  }
}

/** Clears the hover when the pointer leaves the wall. */
const onPointerLeave = (): void => {
  pointer.value = null
}

/** Pans the wall once the press travels past the drag threshold. */
const onDragMove = (event: PointerEvent): void => {
  if (!pressing || event.pointerId !== pressPointerId) return
  if (!dragging.value) {
    const distance = Math.hypot(event.clientX - pressX, event.clientY - pressY)
    if (distance < POSTER_WALL_CONFIG.dragThreshold) return
    dragging.value = true
    moved = true
    swallowClick = true
    pointer.value = null
    applyHover(null)
  }
  // Screen pixels are worth fewer wall pixels when zoomed in.
  const dx = (event.clientX - lastX) / view
  const dy = (event.clientY - lastY) / view
  panX += dx
  panY += dy
  const elapsed = Math.max(1, event.timeStamp - lastMoveAt)
  velocityX = Math.min(2.5, Math.max(-2.5, dx / elapsed))
  velocityY = Math.min(2.5, Math.max(-2.5, dy / elapsed))
  lastX = event.clientX
  lastY = event.clientY
  lastMoveAt = event.timeStamp
}

/** Stops the current press and detaches the window listeners that tracked it. */
const stopPress = (): void => {
  pressing = false
  pressPointerId = null
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
  window.removeEventListener('pointercancel', onDragEnd)
  window.removeEventListener('blur', onDragEnd)
}

/** Release handler shared by pointerup and pointercancel. */
const onDragEnd = (event?: Event): void => {
  if (!pressing) return
  stopPress()
  // The finger that lifted is no longer part of the wall's gesture set; a
  // window blur (no pointer) ends every gesture at once.
  if (event instanceof PointerEvent) activePointers.delete(event.pointerId)
  else activePointers.clear()
  const wasDrag = moved
  if (!wasDrag) {
    velocityX = 0
    velocityY = 0
  }
  moved = false
  dragging.value = false
  if (wasDrag) {
    // The click that ends this drag is ignored, but a later keyboard
    // activation must not be swallowed too, so clear the flag afterwards.
    window.setTimeout(() => {
      swallowClick = false
    }, 0)
  }
}

/** Spread (screen px) between the first two fingers on the wall. */
const pinchDistance = (): number => {
  const [first, second] = [...activePointers.values()]
  if (first === undefined || second === undefined) return 0
  return Math.hypot(second.x - first.x, second.y - first.y)
}

/**
 * Eases the page zoom toward the current finger spread. The page owns the zoom
 * value, so only the change against the last request is emitted: a pinch that
 * reaches a bound stops asking for more, and one move costs one event.
 */
const updatePinch = (): void => {
  if (!pinching || activePointers.size < 2) return
  const target = posterWallPinchZoom(pinchStartZoom, pinchStartDistance, pinchDistance())
  const delta = target - pinchRequestedZoom
  if (Math.abs(delta) < 0.001) return
  pinchRequestedZoom = target
  emit('zoom', delta)
}

/** Tracks every finger during a pinch, including moves that leave the wall. */
const onPinchMove = (event: PointerEvent): void => {
  const tracked = activePointers.get(event.pointerId)
  if (tracked === undefined) return
  tracked.x = event.clientX
  tracked.y = event.clientY
  updatePinch()
}

/** Detaches the window listeners that track a pinch. */
const detachPinchListeners = (): void => {
  window.removeEventListener('pointermove', onPinchMove)
  window.removeEventListener('pointerup', onPinchEnd)
  window.removeEventListener('pointercancel', onPinchEnd)
  window.removeEventListener('blur', onPinchEnd)
}

/** Ends the pinch once the last finger has lifted. */
const endPinch = (): void => {
  pinching = false
  detachPinchListeners()
}

/** Release handler for a pinch: forgets the finger and ends after the last one. */
const onPinchEnd = (event?: Event): void => {
  if (!pinching) return
  if (event instanceof PointerEvent) activePointers.delete(event.pointerId)
  else activePointers.clear()
  // One finger may still be down; the pinch only ends with the last one.
  if (activePointers.size > 0) return
  endPinch()
  // The tap that can follow a pinch must not open a poster, but the next real
  // tap must work again, so the flag is cleared as soon as the gesture is over.
  window.setTimeout(() => {
    swallowClick = false
  }, 0)
}

/**
 * Turns the wall into a pinch. A second finger cancels the press the first one
 * started (a pinch is not a click), freezes the drift, and records the spread
 * and zoom the gesture began from so every move maps to the same absolute zoom.
 */
const startPinch = (): void => {
  if (pressing) stopPress()
  pinching = true
  dragging.value = false
  moved = false
  swallowClick = true
  velocityX = 0
  velocityY = 0
  pointer.value = null
  applyHover(null)
  pinchStartDistance = Math.max(1, pinchDistance())
  pinchStartZoom = props.zoom
  pinchRequestedZoom = props.zoom
  // Window listeners keep the gesture alive when a finger slides off the wall.
  window.addEventListener('pointermove', onPinchMove, { passive: true })
  window.addEventListener('pointerup', onPinchEnd)
  window.addEventListener('pointercancel', onPinchEnd)
  window.addEventListener('blur', onPinchEnd)
  updatePinch()
}

/**
 * Starts a press. It stays a click until the pointer moves past the threshold,
 * so tapping a poster still opens its dialog.
 */
const onPointerDown = (event: PointerEvent): void => {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  // Two fingers always zoom: that overrides the press below.
  if (activePointers.size >= 2) {
    startPinch()
    return
  }
  // A finger left down by a finished pinch does not start a new press.
  if (pinching) return
  pressing = true
  moved = false
  swallowClick = false
  dragging.value = false
  pressPointerId = event.pointerId
  pressX = event.clientX
  pressY = event.clientY
  lastX = event.clientX
  lastY = event.clientY
  lastMoveAt = event.timeStamp
  velocityX = 0
  velocityY = 0
  window.addEventListener('pointermove', onDragMove, { passive: true })
  window.addEventListener('pointerup', onDragEnd)
  window.addEventListener('pointercancel', onDragEnd)
  // A pointerup outside the window never arrives; losing focus ends the drag.
  window.addEventListener('blur', onDragEnd)
}

/**
 * Wheel behaviour: ⌘/Ctrl + wheel (and pinch, which browsers report that way)
 * zooms; a plain wheel or trackpad scroll pans the endless wall.
 */
const onWheel = (event: WheelEvent): void => {
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault()
    emit('zoom', event.deltaY < 0 ? POSTER_WALL_CONFIG.zoomStep : -POSTER_WALL_CONFIG.zoomStep)
    return
  }
  if (event.deltaX === 0 && event.deltaY === 0) return
  event.preventDefault()
  // Keep the hand-feel 1:1 in screen pixels at any zoom.
  panX -= event.deltaX / view
  panY -= event.deltaY / view
}

/**
 * Corner radius (px) the wall paints on one poster, read from the layer that
 * actually carries the corners (image, skeleton slot, or text fallback). The
 * dialog needs it to keep the corners continuous while the poster flies.
 */
const wallRadiusOf = (poster: HTMLElement): number => {
  const layer = poster.querySelector<HTMLElement>(
    '.poster-wall__img, .poster-wall__skeleton, .poster-wall__fallback',
  )
  if (layer === null) return 0
  const radius = Number.parseFloat(getComputedStyle(layer).borderTopLeftRadius)
  return Number.isFinite(radius) ? radius : 0
}

/** Reports the clicked poster with its current screen box for the dialog morph. */
const onSelect = (item: WallItem): void => {
  // The click that ends a drag must not open a dialog.
  if (swallowClick) {
    swallowClick = false
    return
  }
  const tour = item.entry.tour
  // A skeleton slot has no details to open yet.
  if (tour === null) return
  const poster = elements.get(item.key)?.poster ?? null
  const rect = poster?.getBoundingClientRect() ?? null
  emit('select', {
    tourId: tour.id,
    key: item.key,
    rowIndex: item.row.index,
    rect: {
      left: rect?.left ?? 0,
      top: rect?.top ?? 0,
      width: rect?.width ?? 0,
      height: rect?.height ?? 0,
    },
    radius: poster === null ? 0 : wallRadiusOf(poster),
  })
}

/** Records the live element for one poster, and paints it right away. */
const setPosterElement = (key: string, el: unknown): void => {
  if (!(el instanceof HTMLElement)) {
    elements.delete(key)
    return
  }
  const name = el.querySelector<HTMLElement>('.poster-wall__name')
  const image = el.querySelector<HTMLImageElement>('.poster-wall__img')
  elements.set(key, { poster: el, image, name, transform: '' })
  const item = itemsByKey.value.get(key)
  if (item !== undefined) place(item)
  // A copy of an already decoded poster must not wait for another load event
  // (its bytes come straight from the cache), so reveal it immediately — via the
  // decode gate, which resolves at once for a source that is already decoded.
  if (image !== null) {
    const src = image.getAttribute('src')
    if (src !== null && (loadedSrcs.has(src) || (image.complete && image.naturalWidth > 0))) {
      revealWhenDecoded(image)
    }
  }
}

/**
 * The catalog arriving swaps skeletons for real posters. Restart the priority
 * window at that moment so the visible wall loads first, instead of the delay
 * having already elapsed while the skeletons were showing.
 */
watch(
  () => props.tours,
  (tours) => {
    if (tours.length === 0) return
    startedAt = performance.now()
    refreshLoadingPriority(false)
  },
)

/**
 * Reveals one poster's image once it is decoded. Applied straight to the element
 * (no reactive state) so one slow image only reveals its own slot instead of
 * re-rendering the whole wall.
 */
const onImageLoad = (event: Event): void => {
  const image = event.target
  if (!(image instanceof HTMLImageElement)) return
  revealWhenDecoded(image)
}

/**
 * While a poster is lifted the wall stays still around it. A dialog can only open
 * from a click, but a previous drag may still be coasting: stop it so the
 * poster’s slot stays exactly where it was.
 */
watch(
  () => props.liftedKey,
  (key) => {
    if (key === null) return
    velocityX = 0
    velocityY = 0
    pointer.value = null
    applyHover(null)
  },
)

onMounted(() => {
  view = props.zoom
  paintedView = Number.NaN
  applyView()
  // Every slot already has its final shape, so the wall can start drifting at
  // once; it is visible from the server render onwards.
  measureViewport()
  startedAt = performance.now()
  // First paint of the catalog: release the posters already on screen before
  // the animation loop's first scan, so they start downloading immediately.
  refreshLoadingPriority(false)
  const el = wallRef.value
  if (el !== null && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => measureViewport())
    resizeObserver.observe(el)
  }
  frame = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  if (frame !== 0) cancelAnimationFrame(frame)
  frame = 0
  resizeObserver?.disconnect()
  resizeObserver = null
  if (pressing) onDragEnd()
  if (pinching) endPinch()
  activePointers.clear()
})
</script>

<template>
  <div
    ref="wallRef"
    class="poster-wall"
    :class="{
      'poster-wall--fullscreen': fullscreen,
      'poster-wall--dragging': dragging,
      'poster-wall--skeleton': skeletonOnly,
    }"
    role="region"
    :aria-label="$t('series.wallAria')"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
    @wheel="onWheel"
  >
    <!-- One scaled plane: zoom transforms this layer only, never the layout. -->
    <div ref="planeRef" class="poster-wall__plane">
      <button
        v-for="item in items"
        :key="item.key"
        :ref="(el) => setPosterElement(item.key, el)"
        type="button"
        class="poster-wall__poster"
        :class="{
          'poster-wall__poster--lifted': item.key === liftedKey,
          'poster-wall__poster--skeleton': item.entry.tour === null,
        }"
        :style="{
          width: `${item.cell.width}px`,
          height: `${item.cell.height}px`,
          transform: item.base,
        }"
        :aria-label="item.entry.tour?.label"
        :aria-hidden="item.entry.tour === null ? 'true' : undefined"
        :tabindex="item.entry.tour === null ? -1 : undefined"
        @click="onSelect(item)"
      >
        <!-- The slot itself is the skeleton: it is painted at the poster's exact shape. -->
        <span
          v-if="item.entry.tour === null || item.entry.posterSrc !== null"
          class="poster-wall__skeleton"
          aria-hidden="true"
        />
        <!--
          Only released sources get a `src`, so the browser never downloads the
          whole wall at once: what is on screen loads first, the rest follows.
        -->
        <img
          v-if="item.entry.posterSrc && readySrcs.has(item.entry.posterSrc)"
          :src="item.entry.posterSrc"
          :alt="item.entry.tour?.posterAlt"
          class="poster-wall__img"
          decoding="async"
          draggable="false"
          @load="onImageLoad"
        >
        <span v-else-if="item.entry.tour !== null" class="poster-wall__fallback">
          {{ item.entry.tour.label }}
        </span>
        <!-- The tour name appears only while this poster is hovered or focused. -->
        <span v-if="item.entry.tour !== null" class="poster-wall__name">
          {{ item.entry.tour.label }}
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.poster-wall {
  --poster-wall-height: min(70vh, 42rem);
  position: relative;
  height: var(--poster-wall-height);
  min-height: 22rem;
  overflow: hidden;
  border-radius: 0.75rem;
  background:
    radial-gradient(60% 50% at 50% 45%, color-mix(in oklab, var(--color-miku-400) 10%, transparent), transparent 70%),
    color-mix(in oklab, var(--ui-bg) 88%, black);
  cursor: grab;
  touch-action: pan-y;
  user-select: none;
}

/* Dedicated wall page: fill the whole tab, no card chrome. */
.poster-wall--fullscreen {
  height: 100dvh;
  min-height: 100dvh;
  border-radius: 0;
  /* The wall owns every gesture here: dragging must not scroll the page. */
  touch-action: none;
  background:
    radial-gradient(55% 45% at 50% 42%, color-mix(in oklab, var(--color-miku-400) 12%, transparent), transparent 72%),
    radial-gradient(45% 40% at 85% 8%, color-mix(in oklab, var(--color-magenta-500) 10%, transparent), transparent 70%),
    color-mix(in oklab, var(--ui-bg) 92%, black);
}

.poster-wall--dragging {
  cursor: grabbing;
}

/* Circular vignette: brightens the middle and dims the corners, so the rows read as a wall. */
.poster-wall::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 50% 50%,
    transparent 0%,
    transparent 48%,
    color-mix(in oklab, black 12%, transparent) 76%,
    color-mix(in oklab, black 34%, transparent) 100%
  );
}

/*
 * The zoomed layer. Its scale is written imperatively each frame, so zooming
 * glides instead of snapping to the next layout.
 */
.poster-wall__plane {
  position: absolute;
  inset: 0;
  transform-origin: center;
  will-change: transform;
}

.poster-wall__poster {
  position: absolute;
  left: 0;
  top: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  will-change: transform;
}

/*
 * Lifted into the dialog: hide with `visibility`, which is not animated. The
 * returning copy then reappears exactly on the spot the flying copy lands, with
 * no fade of its own — the flying copy already fades nothing, it just reattaches.
 */
.poster-wall__poster--lifted {
  visibility: hidden;
  pointer-events: none;
}

.poster-wall__poster:focus-visible {
  outline: 2px solid var(--color-miku-400);
  outline-offset: 3px;
}

/* Skeleton slots are not interactive: no pointer, no focus ring. */
.poster-wall__poster--skeleton {
  cursor: grab;
}

/*
 * The empty slot. Its box is the poster's box (the layout sizes the cell from
 * the precomputed aspect), so the image above it can appear without moving or
 * resizing anything. A flat block, no shimmer: the wall itself is drifting, and
 * a highlight inside every slot would compete with the posters.
 */
.poster-wall__skeleton {
  position: absolute;
  inset: 0;
  border-radius: var(--poster-radius);
  background: color-mix(in oklab, var(--ui-bg-elevated) 82%, black);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, white 4%, transparent);
}

/*
 * The image covers its slot the moment it decodes. It is deliberately painted
 * opaque from the start, with no opacity fade: a transparent image inside a
 * drifting, GPU-composited layer can keep a stale raster, so a downloaded poster
 * stayed blank until a hover wrote a style and forced the repaint. The flat slot
 * under it is hidden by the reveal instead — a plain box always paints.
 */
.poster-wall__img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  border-radius: var(--poster-radius);
  /* A plain shadow instead of a drop-shadow filter: no filter repaint on hover. */
  box-shadow: 0 8px 18px color-mix(in oklab, black 45%, transparent);
  pointer-events: none;
}

.poster-wall__poster:focus-visible .poster-wall__img {
  box-shadow:
    0 0 0 2px var(--color-miku-400),
    0 10px 22px color-mix(in oklab, black 55%, transparent);
}

/* Tour name: hidden while drifting, revealed on hover / keyboard focus. */
.poster-wall__name {
  position: absolute;
  inset: auto 0 0 0;
  padding: 1.4rem 0.45rem 0.35rem;
  border-radius: 0 0 var(--poster-radius) var(--poster-radius);
  background: linear-gradient(
    to top,
    color-mix(in oklab, black 84%, transparent) 0%,
    color-mix(in oklab, black 52%, transparent) 48%,
    transparent 100%
  );
  color: #fff;
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.01em;
  text-align: start;
  text-wrap: balance;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms var(--ease-out);
}

/* Keyboard focus reveals the name without a pointer. */
.poster-wall__poster:focus-visible .poster-wall__name {
  opacity: 1;
}

.poster-wall__fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0.75rem;
  border-radius: var(--poster-radius);
  background: color-mix(in oklab, var(--ui-bg-elevated) 90%, var(--color-miku-500));
  color: var(--ui-text-highlighted);
  font-size: 0.7rem;
  line-height: 1.3;
  text-align: center;
}

@media (prefers-reduced-motion: reduce) {
  .poster-wall__name {
    transition: none;
  }
}
</style>
