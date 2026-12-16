<script setup lang="ts">
/**
 * 可折叠的面板分区。
 *
 * 用 `reka-ui` 的 Collapsible；展开状态按 `id` 写入 localStorage，刷新后恢复。
 */
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { ref, watch } from 'vue'
import { readSectionOpen, writeSectionOpen } from '../shared/panel-ui-storage'

const props = withDefaults(
  defineProps<{
    /** 稳定 id，用于折叠状态缓存（勿用中文 title）。 */
    id: string
    title: string
    open?: boolean
  }>(),
  { open: true },
)

/** 展开状态：优先读缓存，否则用调用方默认。 */
const expanded = ref(readSectionOpen(props.id, props.open))

watch(expanded, (open) => {
  writeSectionOpen(props.id, open)
})
</script>

<template>
  <CollapsibleRoot v-model:open="expanded" class="section">
    <CollapsibleTrigger class="section-head">
      <span class="section-title">{{ title }}</span>
      <span class="chevron">{{ expanded ? '−' : '+' }}</span>
    </CollapsibleTrigger>
    <CollapsibleContent class="section-body">
      <slot />
    </CollapsibleContent>
  </CollapsibleRoot>
</template>

<style scoped>
.section {
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--mint);
  font: 10px var(--mono);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;
}

.chevron {
  color: var(--dim);
}

.section-body {
  margin-top: 8px;
}
</style>
