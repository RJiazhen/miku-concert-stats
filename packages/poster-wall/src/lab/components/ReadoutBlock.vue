<script setup lang="ts">
/**
 * 一块读数：标题 + 等宽文本。
 *
 * 读数统一用 `<pre>` 呈现，粘到 issue 里或贴进控制台都还是对齐的。
 */
defineProps<{ title: string; lines: string[] }>()
</script>

<template>
  <section class="block">
    <h2>{{ title }}</h2>
    <pre class="readout">{{ lines.join('\n') }}</pre>
  </section>
</template>

<style scoped>
.block {
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
}

h2 {
  margin: 0 0 8px;
  color: var(--mint);
  font: 10px var(--mono);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.readout {
  margin: 0;
  color: #c7c6d2;
  font: 10px/1.6 var(--mono);
  white-space: pre-wrap;
}
</style>
