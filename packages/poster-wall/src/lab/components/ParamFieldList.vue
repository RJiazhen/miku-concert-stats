<script setup lang="ts">
/**
 * 一组 `ParamField`：规格列表 + 共用绑定，避免 ParamPanel 里五段相同模板。
 */
import { LIMITS, type LimitKey } from '../shared/normalize'
import ParamField from './ParamField.vue'

/** 一个参数在面板上的样子。 */
export type ParamSpec = {
  key: LimitKey
  label: string
  step: number
  control?: 'slider' | 'number'
  /** Slider axis. `log` spaces equal travel by equal ratios. */
  scale?: 'linear' | 'log'
  digits?: number
  unit?: string
}

const props = defineProps<{
  specs: readonly ParamSpec[]
  /** 表单是否为 null（跟随）。 */
  isFollowing: (key: LimitKey) => boolean
  initialOf: (key: LimitKey) => number | null
  isDirty: (key: LimitKey) => boolean
  shown: (key: LimitKey) => number | null
  hintOf: (key: LimitKey) => string
}>()

const emit = defineEmits<{
  commit: [key: LimitKey, value: number | null]
}>()
</script>

<template>
  <ParamField
    v-for="spec in props.specs"
    :id="`param-${spec.key}`"
    :key="spec.key"
    :label="spec.label"
    :hint="props.hintOf(spec.key)"
    :min="LIMITS[spec.key].min"
    :max="LIMITS[spec.key].max"
    :step="spec.step"
    :control="spec.control ?? 'slider'"
    :scale="spec.scale ?? 'linear'"
    :digits="spec.digits ?? 2"
    :unit="spec.unit ?? ''"
    :following="props.isFollowing(spec.key)"
    :initial="props.initialOf(spec.key)"
    :dirty="props.isDirty(spec.key)"
    :model-value="props.shown(spec.key)"
    @update:model-value="emit('commit', spec.key, $event)"
  />
</template>
