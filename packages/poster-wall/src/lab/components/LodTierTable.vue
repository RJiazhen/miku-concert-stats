<script setup lang="ts">
/**
 * LOD 五档表：每行「档名 | 门槛 | 类型 | 烘焙高」。
 * 类型可选原图 / 小图 / 单色；烘焙高仅类型=小图时可用。
 */
import { computed } from 'vue'
import { LIMITS, type LimitKey } from '../shared/normalize'

/** 一行档位的规格。 */
export type LodTierRow = {
  name: string
  gate: LimitKey
  gateStep: number
  gateDigits: number
  kind: LimitKey
  bake: LimitKey
  bakeStep: number
  bakeDigits: number
  hint: string
}

const KIND_OPTIONS = [
  { value: 0, label: '原图' },
  { value: 1, label: '小图' },
  { value: 2, label: '单色' },
] as const

const props = defineProps<{
  rows: readonly LodTierRow[]
  isFollowing: (key: LimitKey) => boolean
  initialOf: (key: LimitKey) => number | null
  isDirty: (key: LimitKey) => boolean
  shown: (key: LimitKey) => number | null
}>()

const emit = defineEmits<{
  commit: [key: LimitKey, value: number | null]
}>()

/**
 * 显示值格式化。
 *
 * @param value 当前值
 * @param digits 小数位
 */
const formatOf = (value: number | null, digits: number): string => {
  if (value === null) return ''
  const fixed = value.toFixed(digits)
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed
}

/**
 * 提交并夹到 LIMITS。
 *
 * @param key 参数键
 * @param raw 输入原文
 */
const commitText = (key: LimitKey, raw: string): void => {
  const trimmed = raw.trim()
  if (trimmed === '') {
    emit('commit', key, null)
    return
  }
  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric)) return
  const limit = LIMITS[key]
  emit('commit', key, Math.min(limit.max, Math.max(limit.min, numeric)))
}

/**
 * 步进。
 *
 * @param key 参数键
 * @param step 步长
 * @param direction 方向
 */
const nudge = (key: LimitKey, step: number, direction: number): void => {
  const limit = LIMITS[key]
  const current = props.shown(key) ?? limit.fallback ?? limit.min
  emit('commit', key, Math.min(limit.max, Math.max(limit.min, current + direction * step)))
}

/**
 * 重置单项。
 *
 * @param key 参数键
 */
const resetKey = (key: LimitKey): void => {
  emit('commit', key, props.initialOf(key))
}

/**
 * 切换源类型。
 *
 * @param key lodKind*
 * @param value 0/1/2
 */
const setKind = (key: LimitKey, value: string): void => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return
  emit('commit', key, Math.min(2, Math.max(0, Math.round(numeric))))
}

/** 行视图。 */
const viewRows = computed(() =>
  props.rows.map((row) => {
    const kindCode = Math.round(props.shown(row.kind) ?? 0)
    return {
      ...row,
      kindCode,
      isThumb: kindCode === 1,
      gateText: formatOf(props.shown(row.gate), row.gateDigits),
      bakeText: formatOf(props.shown(row.bake), row.bakeDigits),
      gateDirty: props.isDirty(row.gate),
      kindDirty: props.isDirty(row.kind),
      bakeDirty: props.isDirty(row.bake),
    }
  }),
)
</script>

<template>
  <div class="lod-table" role="table" aria-label="绘制 LOD 档位">
    <div class="lod-head" role="row">
      <span class="col-name" role="columnheader">档</span>
      <span class="col-gate" role="columnheader">门槛 ≥px</span>
      <span class="col-kind" role="columnheader">类型</span>
      <span class="col-bake" role="columnheader">烘焙高</span>
    </div>
    <div
      v-for="row in viewRows"
      :key="row.gate"
      class="lod-row"
      role="row"
      :title="row.hint"
    >
      <span class="col-name" role="cell">{{ row.name }}</span>
      <div class="col-gate" role="cell">
        <div class="cell">
          <button type="button" class="step" :aria-label="`${row.name} 门槛减小`" @click="nudge(row.gate, row.gateStep, -1)">−</button>
          <input
            class="input"
            type="text"
            inputmode="decimal"
            :aria-label="`${row.name} 门槛`"
            :value="row.gateText"
            @change="commitText(row.gate, ($event.target as HTMLInputElement).value)"
            @keydown.enter.prevent="commitText(row.gate, ($event.target as HTMLInputElement).value)"
          />
          <button type="button" class="step" :aria-label="`${row.name} 门槛增大`" @click="nudge(row.gate, row.gateStep, 1)">+</button>
          <button
            type="button"
            class="reset"
            :class="{ dirty: row.gateDirty }"
            :disabled="!row.gateDirty"
            title="重置门槛"
            @click="resetKey(row.gate)"
          >↺</button>
        </div>
      </div>
      <div class="col-kind" role="cell">
        <div class="kind-wrap">
          <select
            class="kind"
            :aria-label="`${row.name} 类型`"
            :value="row.kindCode"
            @change="setKind(row.kind, ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="opt in KIND_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
          <button
            type="button"
            class="reset"
            :class="{ dirty: row.kindDirty }"
            :disabled="!row.kindDirty"
            title="重置类型"
            @click="resetKey(row.kind)"
          >↺</button>
        </div>
      </div>
      <div class="col-bake" role="cell">
        <div v-if="row.isThumb" class="cell">
          <button type="button" class="step" :aria-label="`${row.name} 烘焙减小`" @click="nudge(row.bake, row.bakeStep, -1)">−</button>
          <input
            class="input"
            type="text"
            inputmode="decimal"
            :aria-label="`${row.name} 烘焙高`"
            :value="row.bakeText"
            @change="commitText(row.bake, ($event.target as HTMLInputElement).value)"
            @keydown.enter.prevent="commitText(row.bake, ($event.target as HTMLInputElement).value)"
          />
          <button type="button" class="step" :aria-label="`${row.name} 烘焙增大`" @click="nudge(row.bake, row.bakeStep, 1)">+</button>
          <button
            type="button"
            class="reset"
            :class="{ dirty: row.bakeDirty }"
            :disabled="!row.bakeDirty"
            title="重置烘焙高"
            @click="resetKey(row.bake)"
          >↺</button>
        </div>
        <span v-else class="bake-fixed">{{ row.kindCode === 2 ? '—' : '—' }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lod-table {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
}

.lod-head,
.lod-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1.1fr) 72px minmax(0, 1fr);
  gap: 6px;
  align-items: center;
}

.lod-head {
  color: var(--dim);
  font-size: 10px;
  letter-spacing: 0.02em;
}

.col-name {
  color: #b9b9c6;
  font-size: 11px;
  white-space: nowrap;
}

.lod-head .col-name {
  color: var(--dim);
  font-size: 10px;
}

.cell,
.kind-wrap {
  display: flex;
  align-items: stretch;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #0c0e15;
  overflow: hidden;
}

.cell:focus-within,
.kind-wrap:focus-within {
  border-color: #8bffd366;
}

.input,
.kind {
  width: 100%;
  min-width: 0;
  padding: 3px 4px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: 11px var(--mono);
  outline: none;
}

.input {
  text-align: right;
}

.kind {
  cursor: pointer;
}

.step,
.reset {
  flex: none;
  width: 18px;
  border: 0;
  background: #ffffff08;
  color: var(--dim);
  font: 11px var(--mono);
  cursor: pointer;
}

.step:hover,
.reset.dirty:hover {
  background: #ffffff14;
  color: var(--text);
}

.reset {
  color: #ffffff33;
  cursor: default;
}

.reset.dirty {
  color: #8bffd3cc;
  background: #8bffd314;
  cursor: pointer;
}

.bake-fixed {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 26px;
  border: 1px dashed #ffffff22;
  border-radius: 4px;
  color: var(--dim);
  font: 11px var(--mono);
}
</style>
