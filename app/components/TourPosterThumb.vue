<script setup lang="ts">
defineProps<{ src: string | null }>()
</script>

<template>
  <img v-if="src" :src="src" alt="" loading="lazy" class="block rounded-sm object-contain">
  <span v-else aria-hidden="true" class="poster-empty block rounded-sm" />
</template>

<style scoped>
.poster-empty {
  background: color-mix(in oklab, var(--ui-bg-elevated) 80%, var(--color-miku-600));
}
</style>
