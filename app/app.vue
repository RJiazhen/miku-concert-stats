<script setup lang="ts">
import { useLocale } from '~/composables/useLocale.ts'

const { uiLocale } = useLocale()
</script>

<template>
  <UApp :locale="uiLocale">
    <NuxtLayout>
      <NuxtPage v-slot="{ Component, route }">
        <component
          :is="Component"
          v-if="route.meta.layout === 'admin' || route.path.startsWith('/dev/')"
        />
        <div v-else class="site-page">
          <component :is="Component" />
        </div>
      </NuxtPage>
    </NuxtLayout>
  </UApp>
</template>

<style>
@media (prefers-reduced-motion: no-preference) {
  .site-page {
    animation: site-page-enter 400ms cubic-bezier(0.4, 0, 0.2, 1);
  }
}

@keyframes site-page-enter {
  from { opacity: 0; }
  to { opacity: 1; }
}
</style>
