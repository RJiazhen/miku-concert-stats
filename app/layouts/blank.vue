<script setup lang="ts">
import { useLocaleDocument } from '~/composables/useLocale.ts'

/** Full-bleed chrome-free layout (poster wall and similar immersive pages). */
useLocaleDocument()
</script>

<template>
  <div class="min-h-dvh bg-default">
    <HeroBackdrop />
    <slot />
  </div>
</template>
