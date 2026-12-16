<script setup lang="ts">
/**
 * 播放控制：进度条、逐帧按钮、播放/暂停、导出 WebP，以及一行状态。
 *
 * 所有动作都转给状态层（`useLab`）；这里不保存任何状态，所以键盘快捷键与按钮永远同步。
 * 导出进度/阶段只显示在导出按钮上。
 */
import { computed } from 'vue'
import { fullCanvasPixelRatio } from '../../wall/config'
import { useLab } from '../composables/useLab'
import { downloadWebpFromUrl } from '../export/animation-webp'

const {
  form,
  index,
  totalFrames,
  playing,
  exporting,
  exportProgress,
  exportPhase,
  exportError,
  lastExportDownloadUrl,
  report,
  freeViewZoom,
  freeViewZoomRange,
  setFreeViewZoom,
  setFrame,
  pause,
  togglePlay,
  exportWebp,
  cancelExportWebp,
} = useLab()

/** 当前帧号，直接绑给 range；拖动时先暂停，免得播放和拖动互相抢。 */
const frameIndex = computed({
  get: () => index.value,
  set: (value: number) => {
    if (exporting.value) return
    pause()
    setFrame(value)
  },
})

/** 导出按钮文案：阶段 + 帧进度（或完成后的下载）。 */
const exportLabel = computed(() => {
  if (exporting.value) {
    const phase = exportPhase.value !== '' ? exportPhase.value : '导出'
    const { current, total } = exportProgress.value
    return `取消 · ${phase} ${current}/${total || '?'}`
  }
  if (lastExportDownloadUrl.value !== '') return '下载 WebP'
  return '导出 WebP'
})

const tierLabels = { full: '原图', thumb: '小图', solid: '单色' } as const

/** Read decisions from the last completed draw, including paused frames and custom tiers. */
const lodStatus = computed(() => {
  const frame = report.value
  if (!frame) return null
  const { lod, backing } = frame
  const percent = (lod.imageAlpha * 100).toFixed(1)
  return {
    tier: `LOD ${lod.tier} · ${lod.kind === 'solid' && lod.imageAlpha > 0.004 ? '单色混合' : tierLabels[lod.kind]}`,
    height: `海报高 ${lod.logicalHeight.toFixed(2)} 逻辑 px / ${lod.pixelHeight.toFixed(2)} 渲染 px`,
    blend: `图片占比 ${percent}%`,
    resolution: `${backing.width} × ${backing.height} · DPR ${fullCanvasPixelRatio(window.devicePixelRatio)}`,
  }
})

/** 一行状态：帧号 / zoom；导出中仍显示预览读数，不重复进度。 */
const status = computed(() => {
  if (exportError.value !== '') {
    return `导出失败：${exportError.value}`
  }
  const painted = report.value
  if (painted === null) return '加载中…'
  return [
    `帧 ${index.value}`,
    `进度 ${painted.view.progress.toFixed(3)}`,
    `zoom ${painted.view.zoom.toFixed(3)}`,
    `${painted.drawn} 张`,
    `${painted.paintMs.toFixed(1)} ms`,
  ].join(' · ')
})

/** Status text before the zoom readout. */
const statusBeforeZoom = computed(() => {
  const painted = report.value
  if (painted === null) return ''
  return `帧 ${index.value} · 进度 ${painted.view.progress.toFixed(3)} · `
})

/** Status text after the zoom readout. */
const statusAfterZoom = computed(() => {
  const painted = report.value
  if (painted === null) return ''
  return ` · ${painted.drawn} 张 · ${painted.paintMs.toFixed(1)} ms`
})

/** Free-view zoom shown in the bottom field. */
const freeZoomText = computed(() => {
  const zoom = freeViewZoom.value
  if (zoom === null) return ''
  return zoom.toFixed(4)
})

/**
 * 拉杆的分档数。zoom 的可达范围跨两个多数量级（`freeze` 0.05–60），
 * 线性拉杆会把常用段全挤在一端，所以拉杆按对数映射。
 */
const ZOOM_SLIDER_STEPS = 1000

/** 拉杆位置 0–1000，对应 `freeViewZoomRange` 的对数刻度。 */
const zoomSliderValue = computed(() => {
  const range = freeViewZoomRange.value
  const zoom = freeViewZoom.value
  if (range === null || zoom === null || !(zoom > 0)) return 0
  const low = Math.log(range.min)
  const high = Math.log(range.max)
  if (!(high > low)) return 0
  const t = Math.min(1, Math.max(0, (Math.log(zoom) - low) / (high - low)))
  return Math.round(t * ZOOM_SLIDER_STEPS)
})

/**
 * 拉杆输入 → 绝对 zoom（对数还原），再交给状态层套用。
 *
 * @param event input 事件
 */
const onFreeZoomSlider = (event: Event): void => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  const range = freeViewZoomRange.value
  if (range === null) return
  const raw = Number(input.value)
  if (!Number.isFinite(raw)) return
  const low = Math.log(range.min)
  const high = Math.log(range.max)
  const t = Math.min(1, Math.max(0, raw / ZOOM_SLIDER_STEPS))
  setFreeViewZoom(Math.exp(low + (high - low) * t))
}

/**
 * Applies a typed free-view zoom and redraws the preview.
 *
 * @param event Change event from the zoom field
 */
const onFreeZoomChange = (event: Event): void => {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  const next = Number(input.value)
  if (!Number.isFinite(next)) {
    input.value = freeZoomText.value
    return
  }
  setFreeViewZoom(next)
  input.value = freeZoomText.value
}

/** 跳到首/末帧。 */
const goFirst = (): void => {
  if (exporting.value) return
  pause()
  setFrame(0)
}

/** 跳到末帧。 */
const goLast = (): void => {
  if (exporting.value) return
  pause()
  setFrame(totalFrames.value - 1)
}

/** 逐帧步进；`delta` 为 ±1。 */
const step = (delta: number): void => {
  if (exporting.value) return
  pause()
  setFrame(index.value + delta)
}

/** 开始/取消导出，或点下载（同源附件 URL）。 */
const onExportClick = (): void => {
  if (exporting.value) {
    cancelExportWebp()
    return
  }
  if (lastExportDownloadUrl.value !== '') {
    downloadWebpFromUrl(lastExportDownloadUrl.value)
    return
  }
  void exportWebp()
}
</script>

<template>
  <div class="transport">
    <input
      v-model.number="frameIndex"
      class="scrub"
      type="range"
      min="0"
      :max="Math.max(0, totalFrames - 1)"
      step="1"
      aria-label="帧进度"
      :disabled="exporting"
    />
    <button type="button" title="第一帧" :disabled="exporting" @click="goFirst">⏮</button>
    <button type="button" title="上一帧" :disabled="exporting" @click="step(-1)">◀</button>
    <button type="button" class="play" :disabled="exporting" @click="togglePlay">
      {{ playing ? '暂停' : '播放' }}
    </button>
    <button type="button" title="下一帧" :disabled="exporting" @click="step(1)">▶</button>
    <button type="button" title="最后一帧" :disabled="exporting" @click="goLast">⏭</button>
    <button
      type="button"
      class="export"
      :title="exporting ? '取消本机导出' : (lastExportDownloadUrl ? '下载刚导出的 WebP' : '本机导出全程 animated WebP（1920×1080）')"
      @click="onExportClick"
    >
      {{ exportLabel }}
    </button>
    <span class="position">{{ index }} / {{ totalFrames - 1 }}</span>
  </div>

  <p v-if="form.freeView && report !== null && exportError === ''" class="status">
    {{ statusBeforeZoom }}
    <span class="zoom-edit">
      <span class="zoom-label">zoom</span>
      <input
        class="zoom-range"
        type="range"
        min="0"
        :max="ZOOM_SLIDER_STEPS"
        step="1"
        :value="zoomSliderValue"
        aria-label="自由视野 zoom 拉杆"
        @input="onFreeZoomSlider"
      />
      <input
        class="zoom-input"
        type="number"
        :value="freeZoomText"
        step="any"
        aria-label="自由视野 zoom"
        @change="onFreeZoomChange"
      />
    </span>
    {{ statusAfterZoom }}
  </p>
  <p v-else class="status">{{ status }}</p>
  <div v-if="lodStatus" class="lod-status" aria-label="实时 LOD">
    <strong>{{ lodStatus.tier }}</strong>
    <span>{{ lodStatus.height }}</span>
    <span>{{ lodStatus.blend }}</span>
    <span>{{ lodStatus.resolution }}</span>
  </div>
</template>

<style scoped>
.transport {
  display: flex;
  align-items: center;
  gap: 8px;
}

.scrub {
  flex: 1;
  accent-color: var(--mint);
}

button {
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #161922;
  color: var(--text);
  font: 11px var(--mono);
  cursor: pointer;
}

button:hover:not(:disabled) {
  border-color: #ffffff40;
}

button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

button.play {
  min-width: 62px;
  border-color: #8bffd355;
  color: var(--mint);
  background: #8bffd310;
}

button.export {
  min-width: 108px;
  border-color: #7eb6ff55;
  color: #9ec9ff;
  background: #7eb6ff12;
}

.position {
  min-width: 88px;
  color: var(--dim);
  font: 11px var(--mono);
  text-align: right;
}

.status {
  margin: 0;
  color: var(--dim);
  font: 11px var(--mono);
}

.lod-status {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  color: var(--dim);
  font: 11px/1.4 var(--mono);
  font-variant-numeric: tabular-nums;
}

.lod-status strong {
  color: var(--mint);
}

.zoom-edit {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  vertical-align: middle;
}

.zoom-label {
  color: var(--dim);
}

.zoom-range {
  width: 140px;
  accent-color: var(--mint);
  cursor: pointer;
}

.zoom-input {
  width: 72px;
  padding: 1px 4px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #161922;
  color: var(--text);
  font: 11px var(--mono);
}
@media (max-width: 680px) {
  .transport {
    flex-wrap: wrap;
    gap: 6px;
  }

  .scrub {
    flex-basis: 100%;
    min-width: 0;
  }

  .position {
    margin-left: auto;
  }

  .lod-status {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
  }

  .lod-status span:nth-child(even) {
    text-align: right;
  }
}
</style>
