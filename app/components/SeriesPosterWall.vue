<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SeriesPosterCard } from '~~/shared/series-poster-rows.ts'
import type { PosterWallPlaceholder } from '~~/shared/poster-wall-placeholders.ts'
import {
  POSTER_WALL_CONFIG,
  POSTER_WALL_DEFAULT_ASPECT,
  type PosterWallPick,
} from '~~/shared/poster-wall.ts'
import { PosterWall } from '../../packages/poster-wall/src/wall/wall'
import { snapshotPoster } from '../../packages/poster-wall/src/wall/geometry'
import type { DrawnPoster, Poster } from '../../packages/poster-wall/src/wall/types'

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
  /** Absolute camera target, including the exact fitted portrait scale. */
  zoom: [value: number]
  /** Fitted portrait scale, or null outside the finished portrait. */
  portraitFit: [value: number | null]
  assemblyReady: [ready: boolean]
}>()

const wallRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
let wall: PosterWall | null = null
/** Tour labels keyed by poster id, used by the canvas hover title. */
const labels = new Map<string, string>()
/** Tour cards keyed by poster id, so a click can open the matching dialog. */
const cardsById = new Map<string, SeriesPosterCard>()

/**
 * Maps tour cards, or skeleton slots while the catalog is still loading, onto
 * the canvas wall's poster records.
 */
const postersOf = (): Poster[] => {
  labels.clear()
  cardsById.clear()
  if (props.tours.length > 0) {
    // The catalog is newest-first. Preserve registry order for equal-aspect ties.
    const order = new Map(props.placeholders.map((slot, i) => [slot.id, i]))
    return props.tours
      .filter((tour) => tour.posterSrc !== null)
      .sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size))
      .map((tour) => {
        labels.set(tour.id, tour.label)
        cardsById.set(tour.id, tour)
        const aspect = tour.posterAspect && tour.posterAspect > 0
          ? tour.posterAspect
          : POSTER_WALL_DEFAULT_ASPECT
        return {
          id: tour.id,
          posterKey: tour.posterKey,
          title: tour.label,
          src: tour.posterSrc!,
          aspect,
        }
      })
  }
  return props.placeholders.map((slot) => ({
    id: slot.id,
    posterKey: slot.posterKey,
    title: slot.id,
    src: '',
    aspect: slot.aspect > 0 ? slot.aspect : POSTER_WALL_DEFAULT_ASPECT,
  }))
}

/**
 * Turns a painted copy into the dialog payload, using the canvas box so the
 * morph starts from the poster that was actually on screen.
 *
 * @param item Painted copy from the wall
 */
const pickOf = (item: DrawnPoster): PosterWallPick | null => {
  const card = cardsById.get(item.poster.id)
  const canvas = canvasRef.value
  if (card === undefined || canvas === null) return null
  const box = canvas.getBoundingClientRect()
  const scaleX = box.width / Math.max(1, canvas.clientWidth)
  const scaleY = box.height / Math.max(1, canvas.clientHeight)
  return {
    tourId: card.id,
    key: item.key,
    rowIndex: item.row,
    rect: {
      left: box.left + (item.centerX - item.width / 2) * scaleX,
      top: box.top + (item.centerY - item.height / 2) * scaleY,
      width: item.width * scaleX,
      height: item.height * scaleY,
    },
    radius: item.radius * Math.min(scaleX, scaleY),
  }
}

/** Starts the assembly animation on the canvas wall. */
const playAssembly = async (): Promise<boolean> => wall?.enterMosaic() ?? false

/** Returns the canvas wall from the assembled portrait to the scrolling rows. */
const exitAssembly = (): void => {
  wall?.exitMosaic()
}

/* Refit the portrait without replaying the assembly. */
const resetCamera = (): void => wall?.resetPortraitCamera()

defineExpose({ playAssembly, exitAssembly, resetCamera })

onMounted(() => {
  const canvas = canvasRef.value
  const host = wallRef.value
  if (canvas === null || host === null) return
  wall = new PosterWall({
    posters: postersOf(),
    loadPortrait: () => import('virtual:mosaic').then((module) => ({
      mosaic: module.mosaic,
      portrait: {
        image: module.portraitImage,
        intro: module.portraitIntro,
        tiles: module.portraitTiles,
        introMs: module.portraitIntroMs,
        margin: module.portraitMargin,
      },
    })),
    canvas,
    host,
    cursors: {
      default: 'var(--site-cursor, default)',
      pointer: 'var(--site-link-cursor, pointer)',
      grab: 'var(--site-grab-cursor, grab)',
      grabbing: 'var(--site-grabbing-cursor, grabbing)',
    },
    settings: { rowCount: POSTER_WALL_CONFIG.rowCount, speed: POSTER_WALL_CONFIG.speed, tilt: 0 },
    // Flight placement can block row drift for hundreds of milliseconds after each zoom.
    prewarmAssembly: false,
    wallHost: {
      /** Hover title for one poster. */
      labelFor: (poster) => labels.get(poster.id) ?? poster.title,
      /** Opens the existing tour dialog for the clicked copy. */
      onOpen: (item) => {
        const pick = pickOf(snapshotPoster(item))
        if (pick !== null) emit('select', pick)
      },
      /** Keeps the toolbar in sync with the camera. */
      onZoom: (value) => emit('zoom', value),
      /** Keep playback disabled until the wall has warmed the animation. */
      onAssemblyReady: (ready) => emit('assemblyReady', ready),
      /** Enables the portrait controls only after assembly. */
      onPortraitFit: (value) => emit('portraitFit', value),
    },
  })
  wall.changeZoom(props.zoom)
  wall.setLift(props.liftedKey, props.pausedRow)
})

onBeforeUnmount(() => {
  wall?.destroy()
  wall = null
})

watch(
  () => [props.tours, props.placeholders] as const,
  () => {
    wall?.setPosters(postersOf())
  },
)

watch(
  () => props.zoom,
  (value) => {
    if (wall !== null && value !== wall.zoom) wall.changeZoom(value)
  },
)

watch(
  () => [props.liftedKey, props.pausedRow] as const,
  ([key, row]) => {
    wall?.setLift(key, row)
  },
)
</script>

<template>
  <div
    ref="wallRef"
    class="poster-wall"
    :class="{ 'poster-wall--fullscreen': fullscreen }"
    role="region"
    :aria-label="$t('series.wallAria')"
  >
    <canvas ref="canvasRef" class="poster-wall__canvas" />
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
  cursor: var(--site-grab-cursor, grab);
  touch-action: pan-y;
  user-select: none;
}

.poster-wall--fullscreen {
  height: 100dvh;
  min-height: 100dvh;
  border-radius: 0;
  touch-action: none;
  background:
    radial-gradient(55% 45% at 50% 42%, color-mix(in oklab, var(--color-miku-400) 12%, transparent), transparent 72%),
    radial-gradient(45% 40% at 85% 8%, color-mix(in oklab, var(--color-magenta-500) 10%, transparent), transparent 70%),
    color-mix(in oklab, var(--ui-bg) 92%, black);
}

.poster-wall__canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
}
</style>
