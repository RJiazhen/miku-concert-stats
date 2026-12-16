<script setup lang="ts">
/**
 * 贝塞尔曲线编辑器（参考 [input-bezier](https://github.com/evollhhan/input-bezier) 的 Chrome 式面板）。
 *
 * 三次曲线 `M 0 100 C … 100 0`，两端固定；拖两个控制点，或点空白处吸附到较近的点。
 * **不包含**原组件顶部的运动预览球 / canvas 轨迹——只保留曲线图本身。
 *
 * 对外仍是四个数 `[x1, y1, x2, y2]`（与表单 / `shared/bezier.ts` 一致）。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useClipboard, useElementSize } from '@vueuse/core'
import {
  DEFAULT_EASE,
  EASE_PRESETS,
  easeEquals,
  formatEase,
  type BezierEase,
  type EasePreset,
} from '../shared/bezier'

const props = withDefaults(
  defineProps<{
    /** 面板上的标题。 */
    label?: string
    /** 初始曲线：点「↺」时写回它。 */
    initial?: BezierEase
    /** 预设按钮：不同曲线用不同的一套（装配 vs 运镜）。 */
    presets?: readonly EasePreset[]
    /** 横轴的名字，写在提示里。 */
    xLabel?: string
    /** 纵轴的名字，写在提示里。 */
    yLabel?: string
    /** 自定义提示；留空就用默认那句话。 */
    hint?: string
    /**
     * 这条曲线在页面上的名字，落到 `data-curve` 上。
     *
     * 面板里同时有两条曲线（运镜 / 装配），测试与外部脚本靠它把选择器限定到某一条。
     */
    name?: string
  }>(),
  {
    label: '已装配比例曲线',
    initial: () => DEFAULT_EASE,
    presets: () => EASE_PRESETS,
    xLabel: '填充时间',
    yLabel: '已装配比例',
    hint: '',
    name: '',
  },
)

/** 四个控制点，按 `[x1, y1, x2, y2]` 双向绑定（表单里也是这四个字段）。 */
const model = defineModel<number[]>({ required: true })

/** 控制点直径（px）；与绘图区内缩一致，保证测试与拖拽坐标对齐。 */
const THUMB = 12
/** 绘图区相对 `.plot` 的内缩（半个控制点）。 */
const INSET = THUMB / 2

/** 当前的曲线；表单里的值残缺时退到默认值。 */
const ease = computed<BezierEase>(() => {
  const values = model.value
  /**
   * @param index 下标
   * @param fallback 缺省
   */
  const at = (index: number, fallback: number): number => {
    const value = values[index]
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback
  }
  return {
    x1: at(0, props.initial.x1),
    y1: at(1, props.initial.y1),
    x2: at(2, props.initial.x2),
    y2: at(3, props.initial.y2),
  }
})

/** 是否已经偏离初始曲线。 */
const dirty = computed(() => !easeEquals(ease.value, props.initial))

/** 是否是某个预设（第一个匹配上的高亮）。 */
const activePreset = computed(
  () => props.presets.find((preset) => easeEquals(ease.value, preset.ease))?.id ?? null,
)

/** 绘图容器（含内缩后的 SVG）。 */
const plot = ref<HTMLElement | null>(null)
const thumbA = ref<HTMLElement | null>(null)
const thumbB = ref<HTMLElement | null>(null)

const plotSize = useElementSize(plot)
/** 控制点可走的像素范围。 */
const spanX = computed(() => Math.max(1, plotSize.width.value - THUMB))
const spanY = computed(() => Math.max(1, plotSize.height.value - THUMB))

/**
 * 把一对曲线坐标写回模型（夹到 0–1）。
 *
 * @param next 下一条曲线
 */
const commit = (next: BezierEase): void => {
  /**
   * @param value 原始分量
   */
  const clamp = (value: number): number => Math.min(1, Math.max(0, value))
  model.value = [clamp(next.x1), clamp(next.y1), clamp(next.x2), clamp(next.y2)]
}

/**
 * 曲线坐标 → 控制点左上角像素（相对 `.plot`）。
 *
 * @param x 0–1
 * @param y 0–1
 */
const toPixels = (x: number, y: number): { x: number; y: number } => ({
  x: x * spanX.value,
  y: (1 - y) * spanY.value,
})

/**
 * 指针相对绘图区 → 曲线坐标。
 *
 * @param clientX 视口 x
 * @param clientY 视口 y
 */
const clientToCurve = (clientX: number, clientY: number): { x: number; y: number } => {
  const box = plot.value?.getBoundingClientRect()
  if (!box) return { x: 0, y: 0 }
  const localX = clientX - box.left - INSET
  const localY = clientY - box.top - INSET
  return {
    x: Math.min(1, Math.max(0, localX / spanX.value)),
    y: Math.min(1, Math.max(0, 1 - localY / spanY.value)),
  }
}

/** 正在拖的是第几个控制点；`null` = 未拖。 */
const dragging = ref<0 | 1 | null>(null)

/**
 * 开始拖某个控制点。
 *
 * @param which 0 = P1，1 = P2
 * @param event 指针事件
 */
const onHandlePointerDown = (which: 0 | 1, event: PointerEvent): void => {
  if (event.button !== 0) return
  event.preventDefault()
  dragging.value = which
  const target = event.currentTarget
  if (target instanceof HTMLElement) {
    try {
      target.setPointerCapture(event.pointerId)
    } catch {
      // 部分测试环境没有 setPointerCapture。
    }
  }
}

/**
 * 拖动中：按指针更新对应控制点。
 *
 * @param event 指针移动
 */
const onPointerMove = (event: PointerEvent): void => {
  if (dragging.value === null) return
  const point = clientToCurve(event.clientX, event.clientY)
  if (dragging.value === 0) commit({ ...ease.value, x1: point.x, y1: point.y })
  else commit({ ...ease.value, x2: point.x, y2: point.y })
}

/** 结束拖动。 */
const onPointerUp = (): void => {
  dragging.value = null
}

/**
 * 点击曲线空白：把较近的控制点吸过去（input-bezier 同款）。
 *
 * @param event 点击
 */
const onPanelClick = (event: MouseEvent): void => {
  if (dragging.value !== null) return
  const target = event.target
  if (!(target instanceof Element)) return
  // 点在控制点 / 把手上不触发吸附。
  if (target.closest('.curve-handle')) return
  const point = clientToCurve(event.clientX, event.clientY)
  const control = ease.value
  const d1 = (control.x1 - point.x) ** 2 + (control.y1 - point.y) ** 2
  const d2 = (control.x2 - point.x) ** 2 + (control.y2 - point.y) ** 2
  if (d1 <= d2) commit({ ...control, x1: point.x, y1: point.y })
  else commit({ ...control, x2: point.x, y2: point.y })
}

/**
 * 控制点键盘微调：方向键挪 0.02，Shift 挪 0.1。
 *
 * @param which 0 | 1
 * @param event 键盘事件
 */
const nudge = (which: 0 | 1, event: KeyboardEvent): void => {
  const step = event.shiftKey ? 0.1 : 0.02
  const control = ease.value
  let dx = 0
  let dy = 0
  if (event.key === 'ArrowLeft') dx = -step
  else if (event.key === 'ArrowRight') dx = step
  else if (event.key === 'ArrowUp') dy = step
  else if (event.key === 'ArrowDown') dy = -step
  else return
  event.preventDefault()
  if (which === 0) commit({ ...control, x1: control.x1 + dx, y1: control.y1 + dy })
  else commit({ ...control, x2: control.x2 + dx, y2: control.y2 + dy })
}

/** 把 HTML 控制点摆到当前曲线位置。 */
const placeThumbs = (): void => {
  const control = ease.value
  const a = toPixels(control.x1, control.y1)
  const b = toPixels(control.x2, control.y2)
  if (thumbA.value) {
    thumbA.value.style.transform = `translate(${a.x}px, ${a.y}px)`
  }
  if (thumbB.value) {
    thumbB.value.style.transform = `translate(${b.x}px, ${b.y}px)`
  }
}

watch(ease, placeThumbs, { immediate: true })
watch([spanX, spanY], placeThumbs)

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
})

/** Chrome 式三次路径（viewBox 0 0 100 100，y 轴向下）。 */
const curvePath = computed(() => {
  const control = ease.value
  const x1 = control.x1 * 100
  const y1 = (1 - control.y1) * 100
  const x2 = control.x2 * 100
  const y2 = (1 - control.y2) * 100
  return `M 0 100 C ${x1} ${y1}, ${x2} ${y2}, 100 0`
})

/** 把手连线端点（SVG 坐标）。 */
const handleLines = computed(() => {
  const control = ease.value
  return {
    first: { x2: control.x1 * 100, y2: (1 - control.y1) * 100 },
    second: { x2: control.x2 * 100, y2: (1 - control.y2) * 100 },
  }
})

/** `cubic-bezier(...)` 读数 / 复制源。 */
const params = computed(() => formatEase(ease.value))
const { copy, copied } = useClipboard({ source: params, legacy: true })

/**
 * 套用一条预设。
 *
 * @param preset 控制点
 */
const applyPreset = (preset: BezierEase): void => {
  commit({ ...preset })
}

/** 回到初始曲线。 */
const resetCurve = (): void => {
  commit({ ...props.initial })
}

/** 网格线：四等分。 */
const GRID = [0, 25, 50, 75, 100]
</script>

<template>
  <div class="curve" :data-curve="name === '' ? undefined : name">
    <div class="head">
      <span class="label">
        {{ label }}
        <button
          type="button"
          class="reset"
          :class="{ dirty }"
          :disabled="!dirty"
          :title="dirty ? '重置为初始曲线' : '已是初始曲线'"
          @click="resetCurve"
        >↺</button>
      </span>
      <span class="kind">{{ activePreset === null ? '自定义' : '预设' }}</span>
    </div>

    <!-- 仅曲线图：无顶部预览球 / 轨迹 canvas。 -->
    <div ref="plot" class="plot">
      <svg
        class="plane"
        viewBox="0 0 100 100"
        role="group"
        :aria-label="label"
        @click="onPanelClick"
      >
        <rect
          class="hit"
          x="0"
          y="0"
          width="100"
          height="100"
          fill="transparent"
        />
        <line v-for="at in GRID" :key="`v-${at}`" :x1="at" y1="0" :x2="at" y2="100" class="grid" />
        <line v-for="at in GRID" :key="`h-${at}`" x1="0" :y1="at" x2="100" :y2="at" class="grid" />
        <line x1="0" y1="100" x2="100" y2="0" class="diagonal" />
        <line
          x1="0"
          y1="100"
          :x2="handleLines.first.x2"
          :y2="handleLines.first.y2"
          class="handle-line"
        />
        <line
          :x1="handleLines.second.x2"
          :y1="handleLines.second.y2"
          x2="100"
          y2="0"
          class="handle-line"
        />
        <path :d="curvePath" class="path" />
        <circle cx="0" cy="100" r="2.4" class="anchor" />
        <circle cx="100" cy="0" r="2.4" class="anchor" />
      </svg>

      <div
        ref="thumbA"
        class="curve-handle"
        :class="{ active: dragging === 0 }"
        tabindex="0"
        role="slider"
        aria-label="起点控制点"
        :aria-valuetext="`${ease.x1.toFixed(2)}, ${ease.y1.toFixed(2)}`"
        @pointerdown="onHandlePointerDown(0, $event)"
        @keydown="nudge(0, $event)"
      />
      <div
        ref="thumbB"
        class="curve-handle"
        :class="{ active: dragging === 1 }"
        tabindex="0"
        role="slider"
        aria-label="终点控制点"
        :aria-valuetext="`${ease.x2.toFixed(2)}, ${ease.y2.toFixed(2)}`"
        @pointerdown="onHandlePointerDown(1, $event)"
        @keydown="nudge(1, $event)"
      />
    </div>

    <div class="presets">
      <button
        v-for="preset in presets"
        :key="preset.id"
        type="button"
        class="preset"
        :class="{ on: activePreset === preset.id }"
        @click="applyPreset(preset.ease)"
      >{{ preset.label }}</button>
    </div>

    <div class="params">
      <code class="formula">{{ params }}</code>
      <button type="button" class="copy" :class="{ done: copied }" @click="copy()">
        {{ copied ? '已复制' : '复制参数' }}
      </button>
    </div>

    <p class="hint">
      <template v-if="hint !== ''">{{ hint }}</template>
      <template v-else>
        横轴 = {{ xLabel }}，纵轴 = {{ yLabel }}。曲线越陡，那一刻变化越快。点空白可吸附较近的控制点。
      </template>
    </p>
  </div>
</template>

<style scoped>
.curve {
  margin: 10px 0 4px;
}

.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  color: #b9b9c6;
  font-size: 11px;
}

.label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reset {
  margin-left: 4px;
  padding: 0 3px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: #ffffff33;
  font: 10px var(--mono);
  cursor: default;
  transition: color 120ms ease, background 120ms ease;
}

.reset.dirty {
  color: #8bffd3cc;
  background: #8bffd314;
  cursor: pointer;
}

.reset.dirty:hover {
  color: var(--mint);
  background: #8bffd326;
}

.kind {
  flex: none;
  padding: 1px 5px;
  border-radius: 3px;
  background: #8bffd314;
  color: var(--mint);
  font: 10px var(--mono);
}

.plot {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  margin-top: 6px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #0c0e15;
  touch-action: none;
  user-select: none;
}

.plane {
  position: absolute;
  inset: 6px;
  width: calc(100% - 12px);
  height: calc(100% - 12px);
  overflow: visible;
}

.hit {
  cursor: crosshair;
  pointer-events: all;
}

.grid {
  stroke: #ffffff0f;
  stroke-width: 0.5;
  pointer-events: none;
}

.diagonal {
  stroke: #ffffff18;
  stroke-width: 0.5;
  stroke-dasharray: 2 2;
  pointer-events: none;
}

.path {
  fill: none;
  stroke: var(--mint);
  stroke-width: 1.6;
  stroke-linecap: round;
  pointer-events: none;
}

.handle-line {
  stroke: #8bffd366;
  stroke-width: 0.7;
  stroke-dasharray: 2 1.5;
  pointer-events: none;
}

.anchor {
  fill: #ffffff44;
  pointer-events: none;
}

.curve-handle {
  position: absolute;
  top: 0;
  left: 0;
  width: 12px;
  height: 12px;
  border: 1px solid var(--mint);
  border-radius: 999px;
  background: #0c0e15;
  cursor: grab;
  touch-action: none;
  will-change: transform;
}

.curve-handle.active {
  cursor: grabbing;
  background: #8bffd333;
}

.curve-handle:focus-visible {
  outline: 2px solid #8bffd366;
  outline-offset: 1px;
}

.presets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.preset {
  padding: 2px 6px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #ffffff08;
  color: var(--dim);
  font: 10px var(--mono);
  cursor: pointer;
}

.preset:hover {
  color: var(--text);
  background: #ffffff14;
}

.preset.on {
  border-color: #8bffd366;
  background: #8bffd31a;
  color: var(--mint);
}

.params {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
}

.formula {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding: 2px 5px;
  border-radius: 3px;
  background: #ffffff0d;
  color: #d9d8e4;
  font: 10px var(--mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.copy {
  flex: none;
  padding: 2px 6px;
  border: 1px solid #8bffd344;
  border-radius: 4px;
  background: #8bffd310;
  color: var(--mint);
  font: 10px var(--mono);
  cursor: pointer;
}

.copy:hover {
  background: #8bffd31f;
}

.copy.done {
  border-color: #8bffd3aa;
  background: #8bffd32e;
}

.hint {
  margin: 8px 0 0;
  color: var(--dim);
  font-size: 11px;
  line-height: 1.6;
}
</style>
