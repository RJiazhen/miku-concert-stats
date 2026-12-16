<script setup lang="ts">
/**
 * 右侧面板悬浮「清空」：无改动时禁用；有改动时 hover 展开已改列表，可单项或全部重置。
 *
 * 不含自由视野相关项（与 `listDirtyOverrides` 一致）。
 */
import { computed, ref } from 'vue'
import { useLab } from '../composables/useLab'

const lab = useLab()
const { dirtyOverrides } = lab

/** 是否有可重置的改动。 */
const hasDirty = computed(() => dirtyOverrides.value.length > 0)

/** hover 打开弹层（整块热区含按钮与弹窗，避免移入列表时关掉）。 */
const hovered = ref(false)

/**
 * 指针进入热区。
 */
const onEnter = (): void => {
  if (!hasDirty.value) return
  hovered.value = true
}

/**
 * 指针离开热区。
 */
const onLeave = (): void => {
  hovered.value = false
}

/**
 * 重置单条已改项。
 *
 * @param id dirty 行 id
 */
const resetOne = (id: string): void => {
  lab.resetOverride(id)
}

/** 重置列表中全部已改项。 */
const resetAll = (): void => {
  lab.resetDirtyOverrides()
  hovered.value = false
}
</script>

<template>
  <div
    class="fab-anchor"
    :class="{ disabled: !hasDirty, open: hasDirty && hovered }"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
  >
    <div v-show="hasDirty && hovered" class="popover" role="dialog" aria-label="已改参数">
      <header class="popover-head">
        <span>已改 {{ dirtyOverrides.length }} 项</span>
        <button type="button" class="reset-all" @click="resetAll">全部重置</button>
      </header>
      <ul class="popover-list">
        <li v-for="row in dirtyOverrides" :key="row.id">
          <div class="row-text">
            <span class="row-label">{{ row.label }}</span>
            <code class="row-value">{{ row.display }}</code>
          </div>
          <button
            type="button"
            class="reset-one"
            title="重置为默认"
            @click="resetOne(row.id)"
          >
            重置
          </button>
        </li>
      </ul>
    </div>
    <button
      type="button"
      class="fab"
      :disabled="!hasDirty"
      :title="hasDirty ? '悬停查看已改参数' : '当前均为内部默认'"
    >
      清空
      <span v-if="hasDirty" class="count">{{ dirtyOverrides.length }}</span>
    </button>
  </div>
</template>

<style scoped>
.fab-anchor {
  position: absolute;
  right: 10px;
  bottom: 10px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  max-width: calc(100% - 20px);
}

.fab-anchor.disabled {
  pointer-events: none;
}

.fab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px solid #8bffd355;
  border-radius: 999px;
  background: #0c0e15ee;
  color: var(--mint);
  font: 11px var(--mono);
  box-shadow: 0 4px 18px #00000066;
  cursor: pointer;
}

.fab:disabled {
  border-color: var(--line);
  color: var(--dim);
  background: #12141caa;
  box-shadow: none;
  cursor: not-allowed;
  opacity: 0.55;
}

.fab-anchor:not(.disabled):hover .fab,
.fab-anchor.open .fab {
  border-color: #8bffd3aa;
  background: #12181fee;
}

.count {
  min-width: 1.2em;
  padding: 0 5px;
  border-radius: 999px;
  background: #8bffd324;
  color: var(--mint);
  font-size: 10px;
  text-align: center;
}

.popover {
  width: min(320px, 100%);
  max-height: min(420px, 55vh);
  overflow: auto;
  padding: 8px;
  border: 1px solid #ffffff18;
  border-radius: 10px;
  background: #0c0e15f2;
  box-shadow: 0 10px 28px #00000080;
}

.popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  padding: 2px 4px 6px;
  border-bottom: 1px solid #ffffff10;
  color: #9a9aab;
  font-size: 11px;
}

.reset-all {
  padding: 3px 8px;
  border: 1px solid #8bffd355;
  border-radius: 4px;
  background: #8bffd314;
  color: var(--mint);
  font: 10px var(--mono);
  cursor: pointer;
}

.reset-all:hover {
  border-color: #8bffd3aa;
  background: #8bffd324;
}

.popover-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.popover-list li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  padding: 4px;
  border-radius: 6px;
}

.popover-list li:hover {
  background: #ffffff08;
}

.row-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row-label {
  color: #c8c7d4;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-value {
  padding: 0 4px;
  border-radius: 3px;
  background: #ffffff12;
  color: #d9d8e4;
  font: 10px var(--mono);
  width: fit-content;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reset-one {
  flex: none;
  padding: 3px 7px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: transparent;
  color: #b9b9c6;
  font: 10px var(--mono);
  cursor: pointer;
}

.reset-one:hover {
  border-color: #8bffd366;
  color: var(--mint);
}
</style>
