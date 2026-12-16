<script setup lang="ts">
/**
 * The page: the canvas stage, the control panel and the poster dialog.
 *
 * Everything that paints lives in framework-free TypeScript under `src/wall/`; the panel and
 * the dialog are separate components. This file only composes them and holds the handful of
 * values they share, so each piece can be read on its own.
 *
 * The portrait is a mode of the same stage rather than a second app: entering it hides the
 * settings panel (the image is the subject now), shows a compact bar with zoom, save and back,
 * and returns the panel the visitor had on the way out.
 */
import { ArrowLeft, Download, Grid3x3, Minus, Plus, Scan } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ControlPanel from './components/ControlPanel.vue'
import PosterDialog from './components/PosterDialog.vue'
import WallStage from './components/WallStage.vue'
import { activeLocale, syncDocumentLanguage, t } from './i18n'
import type { DrawnPoster } from './wall/types'
import { posters } from 'virtual:posters'

/** The canvas stage, used for the commands that are not plain values. */
const stage = ref<InstanceType<typeof WallStage> | null>(null)

const panelOpen = ref(true)
const rowCount = ref(8)
const speed = ref(18)
const tilt = ref(0)
const zoom = ref(1)
const moving = ref(true)

/** Poster lifted into the dialog; `null` means the dialog is closed. */
const chosen = ref<DrawnPoster | null>(null)

/** Whether the portrait owns the screen, so the bar and the top bar can follow it. */
const mosaicActive = ref(false)
const portraitReady = ref(false)
/** True while the PNG is being rendered, so the save button cannot be pressed twice. */
const saving = ref(false)
/** True while the portrait plan is being fetched and the flight starts. */
const building = ref(false)
/** Whether the settings panel was open before the portrait took the screen. */
const panelWasOpen = ref(true)

/** Label of the panel toggle, which flips with the panel. */
const toggleLabel = computed(() => (panelOpen.value ? t('controls.hide') : t('controls.show')))

/** Freezes the clicked row, hides its cell, and hands the poster to the dialog. */
const openPoster = (item: DrawnPoster): void => {
  stage.value?.beginLift(item)
  chosen.value = item
}

/** The poster flew home: release its cell and give keyboard focus back to the wall. */
const onClosed = (): void => {
  chosen.value = null
  stage.value?.endLift()
  stage.value?.focus()
}

/** Starts or stops the drift; the wall answers with the state so the button can follow it. */
const toggleMovement = (): void => {
  moving.value = stage.value?.toggleMovement() ?? moving.value
}

/**
 * Enters the portrait.
 *
 * The plan is fetched on first use, so this is async; the button reports `busy` in the meantime
 * and a second press is ignored. The panel closes so the mosaic is not half-covered, and the
 * toggle comes back with the wall.
 */
const enterMosaic = async (): Promise<void> => {
  if (mosaicActive.value || building.value) return
  const ready = stage.value?.enterPlanReady() ?? false
  // Only show Preparing when layout/setup still needs work on the click path.
  if (!ready) building.value = true
  try {
    if (!(await stage.value?.enterMosaic())) return
    panelWasOpen.value = panelOpen.value
    panelOpen.value = false
    mosaicActive.value = true
  } finally {
    building.value = false
  }
}

/** Leaves the portrait, restoring the panel the visitor had before entering. */
const exitMosaic = (): void => {
  if (!mosaicActive.value) return
  stage.value?.exitMosaic()
  panelOpen.value = panelWasOpen.value
  mosaicActive.value = false
}

/**
 * Renders the portrait to a PNG and saves it.
 *
 * The blob comes from the stage's own offscreen render, so the file is the mosaic itself — not
 * a screenshot of the canvas at whatever density this screen has.
 */
const downloadPortrait = async (): Promise<void> => {
  if (saving.value) return
  saving.value = true
  try {
    const blob = await stage.value?.exportMosaic()
    if (blob === null || blob === undefined) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'hatsune-miku-poster-mosaic.png'
    link.click()
    // Revoking immediately can cancel the download in some browsers; a delay is free.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } finally {
    saving.value = false
  }
}

/** Escape leaves the portrait, matching how the dialog dismisses itself. */
const onKeyDown = (event: KeyboardEvent): void => {
  // While a poster dialog is open, Escape belongs to it (it closes the dialog, not the mode).
  if (event.key !== 'Escape' || !mosaicActive.value || chosen.value !== null) return
  exitMosaic()
}

onMounted(() => window.addEventListener('keydown', onKeyDown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown))

// Hover titles are painted into the canvas, so a language change has to repaint the wall.
watch(activeLocale, () => stage.value?.repaint())

onMounted(syncDocumentLanguage)
</script>

<template>
  <WallStage
    ref="stage"
    :row-count="rowCount"
    :speed="speed"
    :tilt="tilt"
    :zoom="zoom"
    @zoom="zoom = $event"
    @portrait-ready="portraitReady = $event"
    @open="openPoster"
  >
    <header class="topbar">
      <a class="brand" href="#">POSTER WALL <span>INFINITE ROW STUDY</span></a>
      <div class="topbar-actions">
        <button
          v-if="!mosaicActive"
          type="button"
          class="mosaic-enter"
          :disabled="building"
          @click="enterMosaic"
        >
          <Grid3x3 :size="13" />
          {{ building ? t('mosaic.building') : t('mosaic.enter') }}
        </button>
        <button v-if="!mosaicActive" type="button" class="control-toggle" @click="panelOpen = !panelOpen">{{ toggleLabel }}</button>
      </div>
    </header>

    <ControlPanel
      v-if="panelOpen && !mosaicActive"
      v-model:row-count="rowCount"
      v-model:speed="speed"
      v-model:tilt="tilt"
      v-model:zoom="zoom"
      :moving="moving"
      @toggle-move="toggleMovement"
    />

    <!-- Portrait camera, export and return controls. -->
    <div v-if="mosaicActive" class="mosaic-bar" role="toolbar" :aria-label="t('mosaic.bar')">
      <button type="button" :aria-label="t('mosaic.zoomOut')" @click="stage?.zoomBy(1 / 1.3)"><Minus :size="14" /></button>
      <output class="mosaic-zoom">{{ Math.round(zoom * 100) }}%</output>
      <button type="button" :aria-label="t('mosaic.zoomIn')" @click="stage?.zoomBy(1.3)"><Plus :size="14" /></button>
      <button v-if="portraitReady" type="button" :aria-label="t('mosaic.reset')" @click="stage?.resetCamera()"><Scan :size="14" /></button>
      <span class="mosaic-divider" aria-hidden="true" />
      <button type="button" class="mosaic-save" :disabled="saving" @click="downloadPortrait">
        <Download :size="14" />
        {{ saving ? t('mosaic.saving') : t('mosaic.download') }}
      </button>
      <button type="button" @click="exitMosaic">
        <ArrowLeft :size="14" />
        {{ t('mosaic.exit') }}
      </button>
    </div>

    <footer class="footnote">
      <span>{{ t('footnote.artworks', { count: posters.length }) }}</span>
      <span>{{ mosaicActive ? t('mosaic.hint') : t('footnote.tags') }}</span>
      <span>{{ mosaicActive ? `${Math.round(zoom * 100)}%` : t('footnote.actions') }}</span>
    </footer>

    <PosterDialog v-if="chosen" :item="chosen" @closed="onClosed" />
  </WallStage>
</template>

<style scoped>
.topbar, .footnote {
  position: absolute; z-index: 4; left: 30px; right: 30px;
  display: flex; align-items: center; justify-content: space-between;
}
.topbar { top: 24px; }
.brand { color: #f4f2ee; text-decoration: none; font-size: 12px; font-weight: 700; letter-spacing: .16em; }
.brand span { margin-left: 12px; color: #858693; font: 9px var(--mono); letter-spacing: .05em; }
.topbar-actions { display: flex; align-items: center; gap: 8px; }
.control-toggle {
  padding: 8px 12px; border: 1px solid #ffffff2a; border-radius: 3px;
  background: #12141a; color: #e9e7e4; font: 10px var(--mono); cursor: pointer;
}
.control-toggle:hover { border-color: #ffffff45; }
.mosaic-enter {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 8px 13px; border: 1px solid #8bffd355; border-radius: 3px;
  background: #8bffd312; color: var(--mint); font: 10px var(--mono); letter-spacing: .06em; cursor: pointer;
}
.mosaic-enter:hover { border-color: #8bffd3aa; background: #8bffd31f; }
/*
 * The portrait bar floats above the footnote, not over the image: it is a control surface for
 * the mosaic, so it stays out of the artwork's centre and wraps instead of shrinking its labels.
 */
.mosaic-bar {
  position: absolute; z-index: 4; left: 50%; bottom: 58px; transform: translateX(-50%);
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px;
  max-width: calc(100vw - 32px); padding: 7px 9px;
  border: 1px solid #ffffff24; border-radius: 999px; background: #101119e8;
  box-shadow: 0 18px 45px #0007; backdrop-filter: blur(6px);
}
.mosaic-bar button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 7px 10px; border: 1px solid transparent; border-radius: 999px;
  background: transparent; color: #e9e7e4; font: 10px var(--mono); cursor: pointer;
}
.mosaic-bar button:hover { border-color: #ffffff2f; background: #ffffff0a; }
.mosaic-bar button:disabled { opacity: .55; cursor: progress; }
.mosaic-save { border-color: #8bffd344 !important; color: var(--mint) !important; }
.mosaic-zoom { min-width: 42px; color: #cfced6; font: 10px var(--mono); text-align: center; }
.mosaic-divider { width: 1px; height: 18px; margin: 0 4px; background: #ffffff1f; }
.footnote { bottom: 20px; color: #a3a4b2; font: 9px var(--mono); letter-spacing: .08em; }
@media (max-width: 620px) {
  .topbar, .footnote { left: 14px; right: 14px; }
  .topbar { top: 14px; }
  .brand span { display: none; }
  .mosaic-enter { padding: 7px 9px; }
  .mosaic-bar { bottom: 46px; padding: 5px 6px; }
  .footnote { bottom: max(12px, env(safe-area-inset-bottom)); font-size: 7px; }
  .footnote span:nth-child(2) { display: none; }
}
</style>
