<script setup lang="ts">
/**
 * 一个数值参数。两种形态，按参数的性质选：
 *
 * - **拉杆（`slider`，默认）**：适合"连续、范围有限"的参数（时间、比例、减速系数…）。
 *   拖动时数值实时跟着走，画面同步重绘；也可以点读数直接输入一个精确值。
 * - **数字框（`number`）**：适合"跨度极大"或"必须精确输入"的参数（自由视野的世界坐标，
 *   量级到十万），拉杆的 1 像素会跳几千个单位，反而没法用。
 *
 * 控件本身只负责显示与提交一个数字；区间来自 `LIMITS`，由调用方传进来。
 * `null` 表示"留空"，只有自由视野的 x / y 会用到——留空的含义是"跟随开场镜头"。
 */
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from 'reka-ui'
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 表单 id，方便定位与调试。 */
    id: string
    label: string
    /** hover 时显示的详细说明。 */
    hint?: string
    min: number
    max: number
    step: number
    /** 控件形态；连续量用拉杆，大跨度/需精确输入用数字框。 */
    control?: 'slider' | 'number'
    /** Slider axis. `log` spaces the track by equal ratios, so each equal step multiplies the value. */
    scale?: 'linear' | 'log'
    /** 读数保留几位小数。 */
    digits?: number
    /** 读数后缀，例如 `s`、`×`、`%`。 */
    unit?: string
    /**
     * 这一项的初始值：点重置时写回它。
     *
     * `null` 表示初始状态是"留空跟随"（自由视野的 x / y）。
     */
    initial: number | null
    /**
     * 当前值是否已经偏离初始值。
     *
     * 由调用方判断：显示值可能是"跟随"解析出来的数字，和 `initial` 的 `null` 无法直接比较，
     * 所以"是否脏"必须由知道原始表单的一侧来定。
     */
    dirty?: boolean
    /**
     * 这个参数当前是"留空跟随默认"状态。
     *
     * 由调用方判断（表单里的值是否为 `null`），因为显示值已经解析成具体数字了——
     * 组件自己看 `value` 是看不出"跟随"的。
     */
    following?: boolean
  }>(),
  { control: 'slider', scale: 'linear', digits: 2, unit: '', following: false, dirty: false, hint: '' },
)

const value = defineModel<number | null>({ required: true })


/** Travel of a logarithmic slider, in slider units. */
const LOG_SLIDER_MAX = 1000

/**
 * Maps a parameter value onto the slider axis.
 *
 * A linear axis uses the value itself. A logarithmic axis maps equal travel to equal ratios.
 */
const toSlider = (raw: number): number => {
  if (props.scale !== 'log') return raw
  const min = Math.max(props.min, Number.MIN_VALUE)
  const clamped = Math.min(props.max, Math.max(min, raw))
  const span = Math.log(props.max) - Math.log(min)
  if (!(span > 0)) return 0
  return ((Math.log(clamped) - Math.log(min)) / span) * LOG_SLIDER_MAX
}

/**
 * Maps a slider position back to the parameter value.
 *
 * Logarithmic positions become `min * (max / min) ^ t`, clamped to the field range.
 */
const fromSlider = (position: number): number => {
  if (props.scale !== 'log') return position
  const min = Math.max(props.min, Number.MIN_VALUE)
  const t = Math.min(1, Math.max(0, position / LOG_SLIDER_MAX))
  const mapped = Math.exp(Math.log(min) + t * (Math.log(props.max) - Math.log(min)))
  return Math.min(props.max, Math.max(props.min, mapped))
}

/** 拖动拉杆时的本地值：避免每次 pointermove 都往表单里写一个浮点误差很大的数。 */
const sliderValue = computed<number[]>({
  get: () => [toSlider(value.value ?? props.min)],
  set: (next) => {
    value.value = fromSlider(next[0] ?? toSlider(props.min))
  },
})

/** Slider minimum on the axis the control actually drags. */
const sliderMin = computed(() => (props.scale === 'log' ? 0 : props.min))
/** Slider maximum on the axis the control actually drags. */
const sliderMax = computed(() => (props.scale === 'log' ? LOG_SLIDER_MAX : props.max))
/** Slider step on the axis the control actually drags. */
const sliderStep = computed(() => (props.scale === 'log' ? 1 : props.step))

/** 读数文本：去掉多余的零，让小数值也读得出来。 */
const shown = computed(() => {
  if (value.value === null) return '跟随'
  const fixed = value.value.toFixed(props.digits)
  // `toFixed` 会留下 `0.30` 这种尾巴；只在小数位确实为零时裁掉，避免把 0.3001 显示成 0.3。
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed
  return `${trimmed}${props.unit}`
})

/**
 * 重置这一项。
 *
 * 写回 props 里的初始值：普通参数回到代码里的默认数字，自由视野的 x / y 回到 `null`
 * （= 跟随开场镜头），所以重置之后面板上会重新出现「跟随」标记。
 */
const resetField = (): void => {
  value.value = props.initial
  editing.value = false
}

/**
 * 数字框里正在输入的文本。
 *
 * 与 `value` 分开：输入过程中允许 `-`、`1.` 这类"还不是合法数字"的中间态，
 * 只在失焦/回车时收敛成数字。聚焦时全选，所以键入是替换而不是追加。
 */
const draft = ref('')
const typing = ref(false)
const text = computed(() => (typing.value ? draft.value : formatValue(value.value)))

/** 把值格式化成输入框里的文本；`null` 显示为空，提示"跟随"。 */
const formatValue = (raw: number | null): string => (raw === null ? '' : String(raw))

/** 聚焦：全选当前文本，键入即替换。 */
const onFocus = (event: FocusEvent): void => {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  typing.value = true
  draft.value = target.value
  target.select()
}

/** 输入中：只记草稿，不写表单——避免把 `1.` 之类的中间态当成值。 */
const onType = (event: Event): void => {
  const target = event.target
  if (target instanceof HTMLInputElement) draft.value = target.value
}

/** 失焦/回车：把草稿收敛成区间内的数字；空串表示"跟随"。 */
const onBlur = (): void => {
  if (!typing.value) return
  typing.value = false
  const trimmed = draft.value.trim()
  if (trimmed === '') {
    value.value = null
    return
  }
  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric)) return
  value.value = Math.min(props.max, Math.max(props.min, numeric))
}

/** 步进：按 `step` 加减一档，并夹在区间内。 */
const nudge = (direction: number): void => {
  const current = value.value ?? props.min
  value.value = Math.min(props.max, Math.max(props.min, current + direction * props.step))
}

/** 拉杆行的读数是否处于"输入精确值"状态。 */
const editing = ref(false)
/** 编辑中的草稿文本；提交时才写回表单。 */
const editDraft = ref('')

/** 进入编辑：把当前值抄进草稿。 */
const beginEdit = (): void => {
  editDraft.value = value.value === null ? '' : String(value.value)
  editing.value = true
}

/** 提交编辑；空字符串表示"留空"（跟随默认）。非数字则放弃本次编辑。 */
const commitEdit = (): void => {
  editing.value = false
  const trimmed = editDraft.value.trim()
  if (trimmed === '') {
    value.value = null
    return
  }
  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric)) return
  value.value = Math.min(props.max, Math.max(props.min, numeric))
}
</script>

<template>
  <div class="field" :title="hint || undefined">
    <div class="head">
      <span class="label">
        <span class="label-text" :title="hint || undefined">{{ label }}</span>
        <span v-if="hint" class="hint-mark" :title="hint" aria-label="说明">?</span>
        <em v-if="following" class="follow">跟随</em>
        <!-- 单项重置：只在偏离初始值时可用，避免一排永远点不动的按钮。 -->
        <button
          type="button"
          class="reset-one"
          :class="{ dirty }"
          :disabled="!dirty"
          :title="dirty ? '重置为初始值' : '已是初始值'"
          @click="resetField"
        >↺</button>
      </span>
      <!-- 拉杆行：读数兼作"点一下输入精确值"的入口，不再多占一行。 -->
      <template v-if="control === 'slider'">
        <input
          v-if="editing"
          v-model="editDraft"
          class="editor"
          type="text"
          inputmode="decimal"
          autofocus
          @blur="commitEdit"
          @keydown.enter.prevent="commitEdit"
          @keydown.esc.prevent="editing = false"
        />
        <button
          v-else
          type="button"
          class="readout"
          :title="`输入精确值（范围 ${min} – ${max}）`"
          @click="beginEdit"
        >
          {{ shown }}
        </button>
      </template>
    </div>

    <!-- 连续量：左右拉杆；拖动即刻写回表单，画面同步重绘。 -->
    <SliderRoot
      v-if="control === 'slider'"
      :id="id"
      class="slider"
      :model-value="sliderValue"
      :min="sliderMin"
      :max="sliderMax"
      :step="sliderStep"
      @update:model-value="sliderValue = $event ?? [min]"
    >
      <SliderTrack class="track">
        <SliderRange class="range" />
      </SliderTrack>
      <SliderThumb class="thumb" :aria-label="label" />
    </SliderRoot>

    <!-- 大跨度量：步进 + 精确输入，比拉杆好用。原生输入框，行为完全可控。 -->
    <div v-else class="number">
      <button type="button" class="step" :aria-label="`${label} 减小`" @click="nudge(-1)">−</button>
      <input
        :id="id"
        class="input"
        type="text"
        inputmode="decimal"
        :value="text"
        @focus="onFocus"
        @input="onType"
        @blur="onBlur"
        @keydown.enter.prevent="onBlur"
        @keydown.up.prevent="nudge(1)"
        @keydown.down.prevent="nudge(-1)"
      />
      <button type="button" class="step" :aria-label="`${label} 增大`" @click="nudge(1)">+</button>
    </div>
  </div>
</template>

<style scoped>
.field {
  margin: 7px 0;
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
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  max-width: 70%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.label-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

.hint-mark {
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1px solid #ffffff44;
  color: #b9b9c6;
  font: 9px/12px var(--mono);
  text-align: center;
  cursor: help;
}

.hint-mark:hover {
  border-color: var(--mint);
  color: var(--mint);
}

/* 单项重置：淡出直到该项偏离初始值，避免一排总是亮的按钮。 */
.reset-one {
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

.reset-one.dirty {
  color: #8bffd3cc;
  background: #8bffd314;
  cursor: pointer;
}

.reset-one.dirty:hover {
  color: var(--mint);
  background: #8bffd326;
}

/* 「留空 = 跟随开场镜头」的标记，只在数字框形态出现。 */
.follow {
  margin-left: 4px;
  padding: 0 3px;
  border-radius: 3px;
  background: #8bffd31a;
  color: var(--mint);
  font: 9px var(--mono);
  font-style: normal;
}

/* 读数本身就是按钮：点一下改成精确输入，不用另占一行。 */
.readout {
  flex: none;
  padding: 1px 5px;
  border: 1px dashed transparent;
  border-radius: 3px;
  background: transparent;
  color: var(--mint);
  font: 11px var(--mono);
  cursor: text;
}

.readout:hover {
  border-color: #8bffd366;
}

.editor {
  width: 74px;
  padding: 1px 5px;
  border: 1px solid #8bffd366;
  border-radius: 3px;
  background: #0c0e15;
  color: var(--text);
  font: 11px var(--mono);
  text-align: right;
  outline: none;
}

.slider {
  position: relative;
  display: flex;
  align-items: center;
  height: 18px;
  margin-top: 2px;
  touch-action: none;
  user-select: none;
}

.track {
  position: relative;
  flex: 1;
  height: 3px;
  border-radius: 999px;
  background: #ffffff1f;
}

.range {
  position: absolute;
  height: 100%;
  border-radius: 999px;
  background: var(--mint);
  opacity: 0.7;
}

.thumb {
  display: block;
  width: 11px;
  height: 11px;
  border: 1px solid #8bffd3aa;
  border-radius: 999px;
  background: #0c0e15;
  cursor: grab;
}

.thumb:focus-visible {
  outline: 2px solid #8bffd366;
  outline-offset: 2px;
}

.thumb:hover {
  background: #8bffd333;
}

.number {
  display: flex;
  align-items: stretch;
  margin-top: 4px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #0c0e15;
  overflow: hidden;
}

.number:focus-within {
  border-color: #8bffd366;
}

.input {
  width: 100%;
  min-width: 0;
  padding: 3px 4px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: 11px var(--mono);
  text-align: right;
  outline: none;
}

.step {
  width: 20px;
  border: 0;
  background: #ffffff08;
  color: var(--dim);
  font: 11px var(--mono);
  cursor: pointer;
}

.step:hover {
  background: #ffffff14;
  color: var(--text);
}
</style>
