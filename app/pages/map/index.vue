<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useCatalog } from '~/composables/useCatalog.ts'
import { placeNames } from '~/composables/usePlaceNames.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { buildCityIndex } from '~~/shared/cities.ts'
import { buildConcertMapMarkers } from '~~/shared/concert-map.ts'

const { catalog, error, pending, load } = useCatalog()
const { locale, t } = useLocale()

/** Parsed once: city spellings never change at runtime. */
const cityIndex = buildCityIndex(placeNames)

/** Starts the browser catalog load after hydration. */
const startLoad = (): void => {
  void load()
}
onMounted(startLoad)

/** City-level map markers + timeline rows from the loaded catalog. */
const markers = computed(() =>
  catalog.value ? buildConcertMapMarkers(catalog.value, cityIndex) : [],
)

/** English and Korean headings need a joining space on wide viewports. */
const headingJoinSpace = computed(() => locale.value === 'en' || locale.value === 'ko')

useHead({ title: computed(() => t('map.title')) })
</script>

<template>
  <main class="mx-auto max-w-body px-4 pt-8 pb-12 sm:px-6">
    <header class="mb-6">
      <h1 class="text-2xl font-semibold tracking-tight text-highlighted sm:text-3xl">
        {{ t('map.heading1') }}<template v-if="headingJoinSpace">{{ ' ' }}</template><br class="sm:hidden">{{ t('map.heading2') }}
      </h1>
      <p class="mt-2 max-w-2xl text-sm text-muted">
        {{ t('map.note') }}
      </p>
      <p v-if="markers.length > 0" class="mt-2 text-sm text-muted">
        {{ t('map.markerCount', { n: markers.length }) }}
      </p>
    </header>

    <div v-if="error">
      <UAlert
        color="error"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="t('common.catalogError')"
        :description="error"
      />
    </div>

    <div v-else-if="pending && !catalog">
      <PageSkeleton />
    </div>

    <template v-else-if="catalog">
      <p v-if="markers.length === 0" class="text-sm text-muted">
        {{ t('map.empty') }}
      </p>
      <ConcertMapPanel v-else :markers="markers" />
    </template>
  </main>
</template>
