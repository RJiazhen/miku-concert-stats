<script setup lang="ts">
/**
 * 画布与它的布局。
 *
 * 结构：`stage`（黑边 + 外框）→ `viewport`（16:9 裁切窗，固定描边）→ `canvas`（可 CSS 变换）。
 * 自由视野拖/滚只变换 canvas，外边框与裁切窗不动。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useLab } from '../composables/useLab'

const lab = useLab()
const stage = ref<HTMLElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let observer: ResizeObserver | null = null
let densityQuery: MediaQueryList | null = null

/** Repaint a paused frame when the window moves to a display with another DPR. */
const watchDensity = (): void => {
  densityQuery?.removeEventListener('change', watchDensity)
  densityQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
  densityQuery.addEventListener('change', watchDensity)
  sync()
}
/** 正在拖拽平移时的 pointer id；`null` = 未拖。 */
let dragPointer: number | null = null

/**
 * 尺寸变了就重排 + 重画。
 *
 * 重排只改 viewport 的 CSS 宽高（16:9 + 居中），画面本身的构图按固定视口算，不会变。
 */
const sync = (): void => {
  const element = stage.value
  if (element === null) return
  lab.layout(element.clientWidth, element.clientHeight)
  lab.scheduleDraw()
}

/**
 * 滚轮缩放：切入自由视野并调整 freeze。
 *
 * @param event 原生 wheel 事件
 */
const onWheel = (event: WheelEvent): void => {
  lab.nudgeFreezeFromWheel(event.deltaY)
}

/**
 * 裁切窗当前 CSS 尺寸；没有时退回 1，避免除零。
 */
const viewportCssSize = (): { width: number; height: number } => {
  const element = viewport.value
  if (element === null) return { width: 1, height: 1 }
  const width = element.clientWidth || 1
  const height = element.clientHeight || 1
  return { width: Math.max(1, width), height: Math.max(1, height) }
}

/**
 * 开始拖拽平移：仅主按钮；捕获指针以免移出舞台中断。
 *
 * @param event 指针按下
 */
const onPointerDown = (event: PointerEvent): void => {
  if (event.button !== 0) return
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  dragPointer = event.pointerId
  target.setPointerCapture(event.pointerId)
  target.classList.add('is-panning')
  event.preventDefault()
}

/**
 * 拖拽中：把 CSS 位移交给状态层换成 free pan。
 *
 * @param event 指针移动
 */
const onPointerMove = (event: PointerEvent): void => {
  if (dragPointer === null || event.pointerId !== dragPointer) return
  const { width, height } = viewportCssSize()
  lab.panFromPointerDelta(event.movementX, event.movementY, width, height)
}

/**
 * 结束拖拽并释放捕获。
 *
 * @param event 指针抬起 / 取消
 */
const onPointerUp = (event: PointerEvent): void => {
  if (dragPointer === null || event.pointerId !== dragPointer) return
  dragPointer = null
  const target = event.currentTarget
  if (target instanceof HTMLElement) {
    if (target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId)
    }
    target.classList.remove('is-panning')
  }
}

onMounted(() => {
  lab.attachViewport(viewport.value)
  lab.attachCanvas(canvas.value)
  observer = new ResizeObserver(sync)
  if (stage.value !== null) observer.observe(stage.value)
  watchDensity()
})

onBeforeUnmount(() => {
  densityQuery?.removeEventListener('change', watchDensity)
  observer?.disconnect()
  observer = null
  dragPointer = null
  lab.attachCanvas(null)
  lab.attachViewport(null)
})
</script>

<template>
  <div
    ref="stage"
    class="stage"
    @wheel.prevent="onWheel"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div v-if="lab.loadError.value" class="status" role="alert">
      {{ lab.loadError.value }} <button @click="lab.draw">重试</button>
    </div>
    <div v-else-if="lab.loading.value" class="status" role="status">正在准备动画…</div>
    <!-- 固定 16:9 裁切窗：描边在这里，不跟 canvas 一起 transform -->
    <div ref="viewport" class="viewport">
      <canvas ref="canvas" aria-label="动画实验画布" />
    </div>
  </div>
</template>

<style scoped>
.status {
  position: absolute;
  z-index: 2;
  padding: 8px 14px;
  background: #101318ed;
  border-radius: 8px;
  color: white;
  font-size: 13px;
}

.stage {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 8px;
  /* 黑边：画面之外的区域就是这块底色（画面本身固定 16:9，不会填满）。 */
  background: #000;
  cursor: grab;
  touch-action: none;
}

.stage.is-panning {
  cursor: grabbing;
}

.viewport {
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
  background: #000;
  /*
   * 边框用 outline：不占内容盒，letterbox 算的 16:9 不会被 border 挤歪。
   */
  outline: 1px solid var(--line-strong);
  outline-offset: -1px;
}

.viewport canvas {
  display: block;
  width: 100%;
  height: 100%;
  background: #000;
  /* 自由视野手势用 inline transform；勿在此写 transform。 */
}
</style>
