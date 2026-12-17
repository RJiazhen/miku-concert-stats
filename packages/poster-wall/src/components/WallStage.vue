<script setup lang="ts">
/**
 * The canvas stage: owns the `PosterWall` instance and its lifetime.
 *
 * Everything below this component is framework-free (`src/wall/`). This component is the only
 * place that knows both the wall and Vue: it creates the wall on mount, forwards the settings
 * the panel owns, and re-emits the two things the page cares about — a poster was clicked, or a
 * gesture changed the zoom.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { t } from '../i18n'
import { tourLabelOf } from '../tour-info'
import { snapshotPoster } from '../wall/geometry'
import type { DrawnPoster } from '../wall/types'
import { PosterWall } from '../wall/wall'
import { posters } from 'virtual:posters'

const props = defineProps<{
  rowCount: number
  speed: number
  tilt: number
  zoom: number
}>()

const emit = defineEmits<{
  /** A poster was clicked or opened from the keyboard; the record is a stable snapshot. */
  (event: 'open', item: DrawnPoster): void
  /** A wheel or pinch gesture changed the zoom, so the panel slider can follow. */
  (event: 'zoom', value: number): void
  /** Enables reset once the portrait has landed. */
  (event: 'portraitReady', ready: boolean): void
}>()

const host = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let wall: PosterWall | null = null

onMounted(() => {
  const element = canvas.value
  const viewport = host.value
  if (element === null || viewport === null) return
  wall = new PosterWall({
    posters,
    // The plan and its prerendered assets are fetched when the portrait is first asked for, so
    // nothing portrait-related delays the wall's first paint.
    loadPortrait: () => import('virtual:mosaic').then((module) => ({
      mosaic: module.mosaic,
      portrait: {
        solid: module.portraitSolid,
        image: module.portraitImage,
        intro: module.portraitIntro,
        tiles: module.portraitTiles,
        introMs: module.portraitIntroMs,
        margin: module.portraitMargin,
      },
    })),
    canvas: element,
    host: viewport,
    settings: { rowCount: props.rowCount, speed: props.speed, tilt: props.tilt },
    wallHost: {
      // Hover titles are painted into the canvas, so they follow the interface language.
      labelFor: (poster) => tourLabelOf(poster),
      // The renderer rewrites its records every frame, so hand the page a copy.
      onOpen: (item) => emit('open', snapshotPoster(item)),
      onZoom: (value) => emit('zoom', value),
      /** Mirror the camera mode in the toolbar. */
      onPortraitFit: (fit) => emit('portraitReady', fit !== null),
    },
  })
})

onBeforeUnmount(() => {
  wall?.destroy()
  wall = null
})

// Settings flow one way: the panel owns the values, the wall applies them.
watch(() => props.rowCount, (value) => wall?.setRowCount(value))
watch(() => props.speed, (value) => wall?.setSpeed(value))
watch(() => props.tilt, (value) => wall?.setTilt(value))
// A gesture reports its zoom back up, so only apply a value the wall does not already target.
watch(() => props.zoom, (value) => {
  if (value !== wall?.zoom) wall?.changeZoom(value)
})

// The dialog drives these while a poster is lifted; exposed instead of props because they are
// commands, not state.
defineExpose({
  /** Freezes the clicked row and hides that one cell for the flight. */
  beginLift: (item: DrawnPoster) => wall?.beginLift(item),
  /** Lets the wall draw the cell again once the poster has flown home. */
  endLift: () => wall?.endLift(),
  /** Repaints immediately; canvas hover titles depend on the language. */
  repaint: () => wall?.repaint(),
  /** Returns keyboard focus to the canvas after the dialog closes. */
  focus: () => canvas.value?.focus(),
  /** Starts or stops the row drift; returns the new state. */
  toggleMovement: (): boolean => wall?.toggleMovement() ?? false,
  /** Flies the wall into the portrait; false when it cannot run. */
  enterMosaic: async (): Promise<boolean> => wall?.enterMosaic() ?? false,
  /** True when idle setupFrame prewarm matches the current framing (click can skip sync build). */
  enterPlanReady: (): boolean => wall?.enterPlanReady ?? false,
  /** Flies the portrait back to the wall. */
  exitMosaic: (): void => wall?.exitMosaic(),
  /** Centres the whole portrait. */
  resetCamera: (): void => wall?.resetPortraitCamera(),
  /** Multiplies the on-screen zoom, clamped by the wall's own range. */
  zoomBy: (factor: number): void => wall?.zoomBy(factor),
  /** Renders the portrait to a transparent PNG, ready to save. */
  exportMosaic: (): Promise<Blob | null> => wall?.exportMosaic() ?? Promise.resolve(null),
})
</script>

<template>
  <main ref="host" class="viewport">
    <canvas ref="canvas" class="wall-canvas" role="application" :aria-label="t('poster.wallLabel')" tabindex="0" />
    <slot />
  </main>
</template>

<style scoped>
.viewport {
  position: relative; width: 100%; height: 100dvh; overflow: hidden; isolation: isolate;
  background: radial-gradient(55% 45% at 47% 46%, #182d2c 0%, #11121b 54%, #090a10 100%);
  touch-action: none; user-select: none; cursor: grab;
}
.viewport:active { cursor: grabbing; }
.viewport::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 3;
  background: radial-gradient(ellipse at center, transparent 48%, #090a1066 100%);
}
.wall-canvas { position: absolute; z-index: 1; inset: 0; display: block; width: 100%; height: 100%; outline: none; }
.wall-canvas:focus-visible { outline: 2px solid var(--mint); outline-offset: -4px; }
</style>
