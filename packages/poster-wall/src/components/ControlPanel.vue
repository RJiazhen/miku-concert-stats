<script setup lang="ts">
/**
 * The control panel: rows, speed, tilt, zoom and the interface language.
 *
 * The component is fully controlled — every value comes in as a `v-model` and goes straight
 * back out, so the panel keeps no state of its own. That is why a pinch-zoom gesture (which the
 * canvas reports) moves the slider without the panel knowing a gesture happened.
 */
import { Languages, Minus, Pause, Play, Plus, RotateCcw } from '@lucide/vue'
import { LOCALES, activeLocale, localeSelfName, setLocale, t } from '../i18n'
import { MAX_ZOOM, MIN_ZOOM } from '../wall/config'

defineProps<{
  /** Whether the rows are drifting, so the play/pause button can show the right icon. */
  moving: boolean
}>()

const rowCount = defineModel<number>('rowCount', { required: true })
const speed = defineModel<number>('speed', { required: true })
const tilt = defineModel<number>('tilt', { required: true })
const zoom = defineModel<number>('zoom', { required: true })

const emit = defineEmits<{
  /** Starts or stops the row drift. */
  (event: 'toggle-move'): void
}>()

/** Zooms by a factor of the current value, clamped by the wall's own limit. */
const zoomBy = (factor: number): void => {
  zoom.value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom.value * factor))
}

/** Drags the zoom slider; the wall eases toward whatever the slider says. */
const onZoomInput = (event: Event): void => {
  zoom.value = Number((event.target as HTMLInputElement).value) || 1
}
</script>

<template>
  <aside class="controls" :aria-label="t('controls.title')">
    <div class="controls-title">
      <span>{{ t('controls.title').toUpperCase() }}</span>
      <span class="live-dot">● {{ t('controls.live').toUpperCase() }}</span>
    </div>

    <label>
      {{ t('controls.rows') }}
      <output>{{ rowCount }}</output>
      <input v-model.number="rowCount" type="range" min="4" max="18" step="2" />
    </label>
    <label>
      {{ t('controls.speed') }}
      <output>{{ speed }} px/s</output>
      <input v-model.number="speed" type="range" min="4" max="48" />
    </label>
    <label>
      {{ t('controls.tilt') }}
      <output>{{ tilt }}°</output>
      <input v-model.number="tilt" type="range" min="-12" max="12" />
    </label>
    <label>
      {{ t('controls.zoom') }}
      <output>{{ Math.round(zoom * 100) }}% <small>({{ t('controls.min') }} {{ Math.round(MIN_ZOOM * 100) }}%)</small></output>
      <input :value="zoom" type="range" :min="MIN_ZOOM" :max="MAX_ZOOM" step="0.02" @input="onZoomInput" />
    </label>

    <div class="control-actions">
      <button type="button" :aria-label="t('controls.zoom')" @click="zoomBy(1 / 1.25)"><Minus :size="13" /></button>
      <button type="button" @click="zoom = 1"><RotateCcw :size="12" />{{ t('controls.reset') }}</button>
      <button type="button" :aria-label="t('controls.zoom')" @click="zoomBy(1.25)"><Plus :size="13" /></button>
      <button type="button" :class="{ active: moving }" @click="emit('toggle-move')">
        <Pause v-if="moving" :size="12" />
        <Play v-else :size="12" />
        {{ moving ? t('controls.pause') : t('controls.play') }}
      </button>
    </div>

    <div class="controls-language">
      <span class="controls-language-title"><Languages :size="11" />{{ t('poster.language').toUpperCase() }}</span>
      <div class="controls-language-items" role="group" :aria-label="t('poster.language')">
        <button
          v-for="value in LOCALES"
          :key="value"
          type="button"
          :class="{ active: value === activeLocale }"
          :aria-pressed="value === activeLocale"
          @click="setLocale(value)"
        >{{ localeSelfName(value) }}</button>
      </div>
    </div>

    <p class="controls-hint">{{ t('controls.hint') }}</p>
  </aside>
</template>

<style scoped>
.controls {
  position: absolute; z-index: 4; top: 70px; right: 30px; width: min(280px, calc(100vw - 32px));
  padding: 18px; border: 1px solid #ffffff1f; border-radius: 6px; background: #101119;
  box-shadow: 0 20px 55px #0005;
}
.controls-title {
  display: flex; justify-content: space-between; margin-bottom: 18px;
  color: #e2e1e3; font: 10px var(--mono); letter-spacing: .08em;
}
.live-dot { color: var(--mint); }
.controls label {
  display: grid; grid-template-columns: 1fr auto; gap: 7px; margin: 12px 0;
  color: #b4b4c0; font-size: 11px;
}
.controls output { color: #f0eeeb; font: 10px var(--mono); }
.controls input { grid-column: 1 / -1; width: 100%; height: 3px; accent-color: var(--mint); cursor: pointer; }
.control-actions { display: flex; gap: 6px; margin-top: 18px; }
.control-actions button {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px; flex: 1;
  padding: 8px 4px; border: 1px solid #ffffff2a; border-radius: 3px; background: #12141a;
  color: #e9e7e4; font: 10px var(--mono); cursor: pointer;
}
.control-actions button:hover { border-color: #ffffff45; }
.control-actions button.active { border-color: #8bffd366; color: var(--mint); }
.controls-language { margin-top: 18px; }
.controls-language-title {
  display: inline-flex; align-items: center; gap: 6px;
  color: #e2e1e3; font: 10px var(--mono); letter-spacing: .08em;
}
.controls-language-items { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
.controls-language-items button {
  flex: 1 1 auto; padding: 6px 8px; border: 1px solid #ffffff22; border-radius: 3px;
  background: #ffffff08; color: #c9c8d2; font: 10px var(--mono); white-space: nowrap; cursor: pointer;
}
.controls-language-items button:hover { border-color: #ffffff3d; color: #fff; }
.controls-language-items button.active { border-color: #8bffd366; background: #8bffd314; color: var(--mint); }
.controls-hint { margin: 14px 0 0; color: #898a98; font: 9px var(--mono); }
@media (max-width: 620px) {
  .controls { top: 58px; right: 14px; }
}
</style>
