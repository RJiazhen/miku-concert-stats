<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import toursFile from '~~/data/tours.json'
import { useCatalog } from '~/composables/useCatalog.ts'
import { placeNames, usePlaceNames } from '~/composables/usePlaceNames.ts'
import { useSeriesTitles } from '~/composables/useSeriesTitles.ts'
import { useTourTitles } from '~/composables/useTourTitles.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { buildCityIndex, cityLabel, matchCity } from '~~/shared/cities.ts'
import { performanceDateLabel } from '~~/shared/performance-date-label.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '~~/shared/performance-setlists.ts'
import { reviewRotations } from '~~/shared/rotation.ts'
import { buildSeriesPosterRows, seriesPosterCards } from '~~/shared/series-poster-rows.ts'
import { parseTours } from '~~/shared/tours.ts'
import type { PerformanceRow, PerformanceStatusValue } from '~~/shared/types.ts'

const route = useRoute()
const { catalog, error, pending, load } = useCatalog()
const { localizePlace } = usePlaceNames()
const { seriesTitle } = useSeriesTitles()
const { localizeTourName } = useTourTitles()
const { t, locale } = useLocale()

/** Parsed once: city matcher only depends on the static place list. */
const cityIndex = buildCityIndex(placeNames)
/** Hand registry of tours used for this series’ tour list. */
const tours = parseTours(toursFile)

/** Starts the browser catalog load after hydration. */
const startLoad = (): void => {
  void load()
}
onMounted(startLoad)

const seriesId = computed(() => Number(route.params.id))
const series = computed(() => catalog.value?.series.find((row) => row.id === seriesId.value) ?? null)

/** Series name in the site language; the id stands in when the catalog has no row. */
const seriesView = computed(() =>
  series.value ? seriesTitle(series.value.name) : { primary: t('series.seriesFallback', { id: seriesId.value }), originalNote: null },
)

/** Source button label: a local series points at its own site, not at a VocaDB series page. */
const seriesSourceLabel = computed(() =>
  (series.value?.source_url ?? '').startsWith('https://vocadb.net/') ? 'VocaDB' : t('common.source'),
)

const review = computed(() => (catalog.value ? reviewRotations(catalog.value) : null))

/** 场次 count per 演出: the derived layer first, then the note-derived schedule for the rest. */
const showCounts = computed(() => {
  if (!catalog.value || !review.value) return new Map<number, number>()
  return showCountsByPerformance(catalog.value, review.value)
})

/** 演出 ids that have a setlist, including a wiki-sourced one with no `song_list_id`. */
const setlistIds = computed(() => (catalog.value ? setlistPerformanceIds(catalog.value) : new Set<number>()))

/** Catalog 演出 of this series (for year span). */
const seriesPerformances = computed(() =>
  catalog.value?.performances.filter((row) => row.series_id === seriesId.value) ?? [],
)

/** Localized city (or fallback) for one catalog 演出. */
const cityNameOf = (performance: PerformanceRow): string => {
  const match = matchCity(performance, cityIndex)
  if (match === null) return t('series.unknownLocation')
  if (locale.value === 'en') return localizePlace(match.original)
  return cityLabel(cityIndex, match.city, locale.value)
}

/** Date text for an undated tour stop, falling back to its hand-checked status. */
const dateLabelOf = (status: PerformanceStatusValue | null): string =>
  performanceDateLabel(null, t, { status })

/** One row per tour of this series, newest-first. */
const rows = computed(() => {
  if (!catalog.value) return []
  return buildSeriesPosterRows({
    tours: tours.tours,
    performances: catalog.value.performances,
    showCounts: showCounts.value,
    setlistIds: setlistIds.value,
    statuses: catalog.value.performanceStatus,
    seriesLabel: () => seriesView.value.primary,
    cityLabel: cityNameOf,
    dateLabel: dateLabelOf,
    tourLabel: (name) => localizeTourName(name, series.value?.name ?? ''),
    seriesId: seriesId.value,
  })
})

/** Poster cards for this series. */
const cards = computed(() => seriesPosterCards(rows.value))

/** 场次 across every tour of this series. */
const totalShows = computed(() => cards.value.reduce((sum, card) => sum + card.shows, 0))

/** Year span of the series, e.g. `2013–2026`; null when no 演出 carries a year. */
const yearRange = computed(() => {
  const years = seriesPerformances.value.flatMap((row) =>
    row.series_number === null ? [] : [row.series_number],
  )
  if (years.length === 0) return null
  const first = Math.min(...years)
  const last = Math.max(...years)
  return first === last ? String(first) : `${first}–${last}`
})

/** Localized tour count printed under the tours heading. */
const wallCount = computed(() => t('series.tourCount', { n: cards.value.length }))

/** List mode: navigate to the tour detail page. */
const openTourPage = (tourId: string): void => {
  const card = cards.value.find((row) => row.id === tourId)
  if (card === undefined) return
  void navigateTo(card.href)
}

useHead({ title: computed(() => seriesView.value.primary) })
</script>

<template>
  <main class="space-y-6">
    <PageSkeleton v-if="pending" />
    <UAlert v-else-if="error" color="error" variant="subtle" icon="i-lucide-triangle-alert" :description="error" />
    <UEmpty
      v-else-if="catalog && series === null"
      icon="i-lucide-list-x"
      :title="t('series.pageNotFound')"
      :description="t('common.notFoundId')"
    />

    <template v-else-if="series">
      <header class="space-y-2">
        <h1 class="text-2xl font-semibold tracking-tight text-highlighted sm:text-3xl">{{ seriesView.primary }}</h1>
        <p v-if="seriesView.originalNote" class="text-xs text-muted">{{ seriesView.originalNote }}</p>
        <p class="text-sm text-muted">
          {{ t('series.pageSummary', { tours: cards.length, shows: totalShows }) }}
          <template v-if="yearRange">· {{ yearRange }}</template>
        </p>
        <div class="flex flex-wrap gap-2 text-xs">
          <UButton to="/series" color="neutral" variant="link" size="xs" icon="i-lucide-layers">
            {{ t('series.allSeries') }}
          </UButton>
          <UButton :to="series.source_url" target="_blank" color="neutral" variant="outline" size="xs" icon="i-lucide-external-link">
            {{ seriesSourceLabel }}
          </UButton>
        </div>
      </header>

      <section class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div class="min-w-0">
            <h2 class="text-base font-semibold text-highlighted">{{ t('series.toursTitle') }}</h2>
            <p class="mt-1 text-xs text-muted">{{ wallCount }}</p>
          </div>
        </div>

        <p v-if="cards.length === 0" class="text-sm text-muted">{{ t('series.noTours') }}</p>
        <SeriesPosterList
          v-else
          :tours="cards"
          @open="openTourPage"
        />
      </section>
    </template>
  </main>
</template>
