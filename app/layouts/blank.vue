<script setup lang="ts">
import { useLocaleDocument } from '~/composables/useLocale.ts'

/** Full-bleed chrome-free layout (poster wall and similar immersive pages). */
useLocaleDocument()
</script>

<template>
  <div class="min-h-dvh">
    <HeroBackdrop class="wall-backdrop" />
    <slot />
  </div>
</template>

<style scoped>
/* Keep more colour in the narrow gaps between posters. */
.wall-backdrop :deep(.stage-glow) {
  --stage-base: #c5e4f6;
}

.dark .wall-backdrop :deep(.stage-glow) {
  --stage-base: #1c3854;
}

@media (prefers-reduced-motion: no-preference) {
  .wall-backdrop :deep(.stage-glow) {
    animation: wall-drift 24s ease-in-out infinite alternate;
  }
}

@keyframes wall-drift {
  from { transform: scale(1.1) translate(-4%, 2%); }
  50% { transform: scale(1.12) translate(1%, -4%); }
  to { transform: scale(1.1) translate(4%, 3%); }
}
</style>
