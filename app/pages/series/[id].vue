<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import toursFile from '~~/data/tours.json'
import { useCatalog } from '~/composables/useCatalog.ts'
import { placeNames, usePlaceNames } from '~/composables/usePlaceNames.ts'
import { useSeriesTitles } from '~/composables/useSeriesTitles.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { buildCityIndex, cityLabel, matchCity } from '~~/shared/cities.ts'
import { buildTourOverview } from '~~/shared/overview.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '~~/shared/performance-setlists.ts'
import { reviewRotations } from '~~/shared/rotation.ts'
import { parseTours, tourPath } from '~~/shared/tours.ts'
import type { PerformanceRow } from '~~/shared/types.ts'

const route = useRoute()
const { catalog, error, pending, load } = useCatalog()
const { localizePlace } = usePlaceNames()
const { seriesTitle } = useSeriesTitles()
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

/** Catalog 演出 of this series (for year span and stop lookups). */
const seriesPerformances = computed(() =>
  catalog.value?.performances.filter((row) => row.series_id === seriesId.value) ?? [],
)

/** Performance lookup for city labels on tour stops. */
const performanceById = computed(() => {
  const map = new Map<number, PerformanceRow>()
  for (const row of seriesPerformances.value) map.set(row.id, row)
  return map
})

/** Tours in this series, newest-first via `buildTourOverview`. */
const tourOverview = computed(() => {
  if (!catalog.value) return []
  const seriesTours = tours.tours.filter((tour) => tour.seriesId === seriesId.value)
  return buildTourOverview(seriesTours, catalog.value.performances, showCounts.value, setlistIds.value)
})

/** Localized city (or fallback) for one catalog 演出. */
const cityNameOf = (performance: PerformanceRow): string => {
  const match = matchCity(performance, cityIndex)
  if (match === null) return t('series.unknownLocation')
  if (locale.value === 'en') return localizePlace(match.original)
  return cityLabel(cityIndex, match.city, locale.value)
}

/**
 * Ordered unique city labels for a tour’s stops (first occurrence wins so a
 * return visit does not repeat the same city).
 */
const locationLabelsOf = (performanceIds: readonly number[]): string[] => {
  const labels: string[] = []
  const seen = new Set<string>()
  for (const id of performanceIds) {
    const performance = performanceById.value.get(id)
    if (performance === undefined) continue
    const label = cityNameOf(performance)
    if (seen.has(label)) continue
    seen.add(label)
    labels.push(label)
  }
  return labels
}

/** One row per tour with the facts the page prints. */
const entries = computed(() => {
  const statuses = catalog.value?.performanceStatus ?? []
  return tourOverview.value.map((row) => {
    const tour = tours.byId.get(row.id)
    const dates =
      row.dates ??
      (() => {
        const firstId = row.performanceIds[0]
        if (firstId === undefined) return '—'
        return performanceDateLabel(null, t, { status: performanceStatusOf(statuses, firstId) })
      })()
    return {
      id: row.id,
      name: row.name,
      /** `?nav=series` so tour detail prev/next stay in this series. */
      path: tourPath(row.id, { nav: 'series' }),
      dates,
      locations: locationLabelsOf(row.performanceIds).join(' / ') || '—',
      showCount: row.shows,
      hasSetlist: row.hasSetlist,
      sourceUrl: tour?.sourceUrl ?? null,
    }
  })
})

/** 场次 across every tour of this series. */
const totalShows = computed(() => entries.value.reduce((sum, entry) => sum + entry.showCount, 0))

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
          {{ t('series.pageSummary', { tours: entries.length, shows: totalShows }) }}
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

      <UCard>
        <template #header>
          <h2 class="text-base font-semibold text-highlighted">{{ t('series.toursTitle') }}</h2>
        </template>
        <ul class="divide-y divide-default/40">
          <li v-for="entry in entries" :key="entry.id" class="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div class="min-w-0 space-y-1">
              <NuxtLink :to="entry.path" class="text-primary hover:underline">
                {{ entry.name }}
              </NuxtLink>
              <p class="text-xs text-muted">
                {{ entry.dates }}
                <template v-if="entry.locations !== '—'">· {{ entry.locations }}</template>
                {{ t('series.showCountLine', { n: entry.showCount }) }}
                <template v-if="!entry.hasSetlist">{{ t('series.noSetlistLine') }}</template>
              </p>
            </div>
            <ULink
              v-if="entry.sourceUrl"
              :to="entry.sourceUrl"
              target="_blank"
              class="text-xs text-dimmed hover:text-primary"
              :aria-label="t('series.sourcePage')"
              :title="t('series.sourcePage')"
            >
              <UIcon name="i-lucide-external-link" class="size-4" />
            </ULink>
          </li>
          <li v-if="entries.length === 0" class="py-3 text-sm text-muted">{{ t('series.noTours') }}</li>
        </ul>
      </UCard>
    </template>
  </main>
</template>
