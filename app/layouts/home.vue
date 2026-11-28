<script setup lang="ts">
import { computed } from 'vue'
import { useLocale, useLocaleDocument } from '~/composables/useLocale.ts'
import { provideHomepageEntrance } from '~/composables/useHomepageEntrance.ts'

const { t } = useLocale()

/** Homepage layout: the banner can be full viewport width; the page itself contains the rest. */

/** Keeps `<html lang>` and the title template in step with the language switch. */
useLocaleDocument()

/** Session entrance overlay + sequential reveal shared with the homepage. */
const entrance = provideHomepageEntrance()
const cover = entrance.cover
const contentHidden = entrance.contentHidden
const phase = entrance.phase

/** Overlay is visible only during the loading phase. */
const overlayActive = computed(() => phase.value === 'loading')

/** Class list for the header entrance region. */
const headerEntranceClass = computed(() => ({
  'is-pending': contentHidden.value,
  'is-revealing': entrance.regionActive('header'),
}))

/** Stagger delay for the header during reveal. */
const headerDelay = computed(() => entrance.revealDelay('header'))
</script>

<template>
  <div class="min-h-screen">
    <HeroBackdrop />
    <HomepageLoadingOverlay :cover="cover" :active="overlayActive" />
    <div
      class="homepage-entrance-region"
      :class="headerEntranceClass"
      :style="{ '--homepage-entrance-delay': headerDelay }"
    >
      <SiteHeader />
    </div>
    <slot />
    <footer class="border-t border-default/60">
      <div class="mx-auto max-w-body px-4 pt-4 pb-20 text-xs text-muted sm:px-6 sm:pb-5">
        <p>
          {{ t('footer.data1') }}<ULink to="https://vocadb.net/" target="_blank" class="text-primary">VocaDB</ULink>{{ t('footer.data2') }}<ULink to="https://w.atwiki.jp/hmiku/" target="_blank" class="text-primary">初音ミク Wiki</ULink>{{ t('footer.data3') }}<ULink to="https://wiki.vocadb.net/docs/license" target="_blank" class="text-primary">VocaDB License</ULink>.
        </p>
      </div>
    </footer>
    <FeedbackWidget />
  </div>
</template>
