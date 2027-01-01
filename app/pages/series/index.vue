<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import toursFile from '~~/data/tours.json'
import { useCatalog } from '~/composables/useCatalog.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { placeNames } from '~/composables/usePlaceNames.ts'
import { useSeriesTitles } from '~/composables/useSeriesTitles.ts'
import { useSortableHeader } from '~/composables/useSortableHeader.ts'
import { useTourTitles } from '~/composables/useTourTitles.ts'
import { buildCityIndex, cityLabel, matchCity } from '~~/shared/cities.ts'
import { RANKING_PATH, SERIES_PAGE_HEADING_IDS } from '~~/shared/homepage.ts'
import { buildSeriesOverview } from '~~/shared/overview.ts'
import { performanceDateLabel } from '~~/shared/performance-date-label.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '~~/shared/performance-setlists.ts'
import { reviewRotations } from '~~/shared/rotation.ts'
import { buildSeriesPosterRows, latestSeriesPosters, seriesPosterCards } from '~~/shared/series-poster-rows.ts'
import { parseTours } from '~~/shared/tours.ts'
import type { PerformanceRow, PerformanceStatusValue } from '~~/shared/types.ts'

const { catalog, error, pending, load } = useCatalog()
const { localizeSeries, seriesTitle } = useSeriesTitles()
const { localizeTourName } = useTourTitles()
const { t, locale } = useLocale()

/** Parsed once: city matcher only depends on the static place list. */
const cityIndex = buildCityIndex(placeNames)
/** Hand registry of tours used for the tours section. */
const tours = parseTours(toursFile)

/** Starts the browser catalog load after hydration. */
const startLoad = (): void => {
  void load()
}
onMounted(startLoad)

const review = computed(() => (catalog.value ? reviewRotations(catalog.value) : null))

/** 场次 counts per 演出, including a day split into 日场 / 夜场 by the drawn-up schedule. */
const showCounts = computed(() => {
  if (!catalog.value || !review.value) return undefined
  return showCountsByPerformance(catalog.value, review.value)
})

/** 演出 ids that have a setlist, so a wiki-sourced stop is not badged 暂无歌单. */
const setlistIds = computed(() => (catalog.value ? setlistPerformanceIds(catalog.value) : undefined))

const seriesOverview = computed(() =>
  catalog.value ? buildSeriesOverview(catalog.value.series, catalog.value.performances, showCounts.value) : [],
)

/** Series lookup used for series labels on tour rows. */
const seriesById = computed(() => new Map((catalog.value?.series ?? []).map((row) => [row.id, row])))

/** Year span of one series, or null when it has no dated 演出. */
const yearSpan = (first: number | null, last: number | null): string | null => {
  if (first === null || last === null) return null
  return first === last ? String(first) : `${first}–${last}`
}

/** Registry tour count per series id. */
const tourCountBySeriesId = computed(() => {
  const counts = new Map<number, number>()
  for (const tour of tours.tours) {
    counts.set(tour.seriesId, (counts.get(tour.seriesId) ?? 0) + 1)
  }
  return counts
})

/** One row of the series table with the text the page prints. */
type SeriesView = {
  seriesId: number
  primary: string
  originalNote: string | null
  tours: number
  shows: number
  years: string | null
  firstDate: string | null
  lastDate: string | null
}

const seriesRows = computed<SeriesView[]>(() =>
  seriesOverview.value.map((row) => {
    const view = seriesTitle(row.name)
    return {
      seriesId: row.seriesId,
      primary: view.primary,
      originalNote: view.originalNote,
      tours: tourCountBySeriesId.value.get(row.seriesId) ?? 0,
      shows: row.shows,
      years: yearSpan(row.firstYear, row.lastYear),
      firstDate: row.firstDate,
      lastDate: row.lastDate,
    }
  }),
)

/** Localized location for one catalog 演出: online, city, or unknown. */
const cityNameOf = (performance: PerformanceRow): string => {
  if (performance.country_code === 'ONLINE') return t('common.locationOnline')
  const match = matchCity(performance, cityIndex)
  if (match === null) return t('series.unknownLocation')
  return cityLabel(cityIndex, match.city, locale.value)
}

/** Date text for an undated tour stop, falling back to its hand-checked status. */
const dateLabelOf = (status: PerformanceStatusValue | null): string =>
  performanceDateLabel(null, t, { status })

/** One row per tour, newest-first, with localized tour names, cities, and series labels. */
const tourRows = computed(() => {
  if (!catalog.value) return []
  return buildSeriesPosterRows({
    tours: tours.tours,
    performances: catalog.value.performances,
    showCounts: showCounts.value,
    setlistIds: setlistIds.value,
    statuses: catalog.value.performanceStatus,
    seriesLabel: (id) => {
      const series = seriesById.value.get(id)
      return series === undefined ? t('series.seriesFallback', { id }) : localizeSeries(series.name)
    },
    cityLabel: cityNameOf,
    dateLabel: dateLabelOf,
    tourLabel: (name, seriesId) =>
      localizeTourName(name, seriesById.value.get(seriesId)?.name ?? ''),
  })
})

/** Series covers stay independent of the tour list filters. */
const seriesPosters = computed(() => latestSeriesPosters(tourRows.value))

/** Poster cards (with art + href) for the filtered tour set. */
const posterCards = computed(() =>
  seriesPosterCards(filteredTours.value, {
    adjacentScope: selectedSeries.value.length === 0 ? 'all' : 'series',
  }),
)

/** List mode: navigate straight to the tour detail page. */
const openTourPage = (tourId: string): void => {
  const card = posterCards.value.find((row) => row.id === tourId)
  if (card === undefined) return
  void navigateTo(card.href)
}

/** Selected series for the tours table; empty means 全部. */
const selectedSeries = ref<number[]>([])

/** Place filter restored from `?place=`, used when a header-search place hit is opened. */
const route = useRoute()
const placeFilter = ref<string>(typeof route.query.place === 'string' ? route.query.place : '')

/** Filter options in the series table's default order, most tours first. */
const seriesItems = computed(() => {
  const ordered = [...seriesRows.value].sort(
    (left, right) => right.tours - left.tours || left.primary.localeCompare(right.primary, 'zh'),
  )
  return ordered.map((row) => ({ label: row.primary, value: row.seriesId }))
})

const filteredTours = computed(() => {
  let rows = tourRows.value
  if (selectedSeries.value.length > 0) rows = rows.filter((row) => selectedSeries.value.includes(row.seriesId))
  if (placeFilter.value !== '') {
    rows = rows.filter((row) => row.venues.some((venue) => venue === placeFilter.value))
  }
  return rows
})

/** Clears the place filter and drops it from the URL without adding a history entry. */
const clearPlaceFilter = (): void => {
  placeFilter.value = ''
  const query = { ...route.query }
  delete query.place
  void navigateTo({ query }, { replace: true })
}

/** Keeps the place filter in sync when another search hit or the back button changes `?place=`. */
watch(
  () => route.query.place,
  (value) => {
    placeFilter.value = typeof value === 'string' ? value : ''
  },
)

/** Catalog-wide sums printed next to the section titles. */
const totals = computed(() => {
  const years = seriesOverview.value.flatMap((row) =>
    row.firstYear === null || row.lastYear === null ? [] : [row.firstYear, row.lastYear],
  )
  return {
    series: seriesRows.value.length,
    tours: tourRows.value.length,
    shows: seriesOverview.value.reduce((sum, row) => sum + row.shows, 0),
    years: years.length === 0 ? null : yearSpan(Math.min(...years), Math.max(...years)),
  }
})

/** Default order of the series table: most tours first. */
const seriesSorting = ref([{ id: 'tours', desc: true }])

/** Sortable header button, shared with every other table on the site. */
const sortableHeader = useSortableHeader()

const seriesColumns = computed<TableColumn<SeriesView>[]>(() => [
  { accessorKey: 'primary', header: sortableHeader(t('col.series')), enableSorting: true },
  {
    accessorKey: 'tours',
    header: sortableHeader(t('col.tourCountShort'), { tooltip: t('col.tourCount') }),
    enableSorting: true,
  },
  { accessorKey: 'shows', header: sortableHeader(t('col.shows')), enableSorting: true },
  { accessorKey: 'years', header: sortableHeader(t('col.years')), enableSorting: true },
  { accessorKey: 'firstDate', header: sortableHeader(t('col.firstShow')), enableSorting: true },
  { accessorKey: 'lastDate', header: sortableHeader(t('col.lastShow')), enableSorting: true },
])

/** Blank marker for a missing value. */
const cell = (value: string | null): string => (value === null || value === '' ? '—' : value)

/** Tours section count label (filtered vs total). */
const toursCountLabel = computed(() =>
  filteredTours.value.length !== tourRows.value.length
    ? t('series.filteredCount', { shown: filteredTours.value.length, total: tourRows.value.length })
    : t('series.tourCount', { n: tourRows.value.length }),
)

useHead({ title: computed(() => t('series.indexTitle')) })
</script>

<template>
  <main class="space-y-6">
    <section class="pt-4 sm:pt-8">
      <p class="text-xs font-medium tracking-[0.2em] text-primary uppercase">Hatsune Miku Concert Statistics</p>
      <h1 class="mt-3 text-3xl font-semibold tracking-tight text-highlighted sm:text-5xl">
        {{ t('series.heading1') }}<br class="sm:hidden">{{ t('series.heading2') }}
      </h1>
      <div class="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <UBadge color="primary" variant="subtle" icon="i-lucide-layers">{{ t('common.seriesCount', { n: totals.series }) }}</UBadge>
        <UBadge color="primary" variant="subtle" icon="i-lucide-route">{{ t('common.tours', { n: totals.tours }) }}</UBadge>
        <UBadge color="primary" variant="subtle" icon="i-lucide-clock">{{ t('common.shows', { n: totals.shows }) }}</UBadge>
        <UBadge v-if="totals.years" color="neutral" variant="subtle">{{ totals.years }}</UBadge>
        <UButton :to="RANKING_PATH" color="neutral" variant="link" size="xs" trailing-icon="i-lucide-arrow-right">{{ t('series.viewRanking') }}</UButton>
      </div>
    </section>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="t('common.catalogError')"
      :description="error"
    />

    <template v-else>
      <TableSection
        v-if="catalog || pending"
        :heading-id="SERIES_PAGE_HEADING_IDS.series"
        :title="t('series.tableTitle')"
        :note="t('series.note')"
        :fill="false"
        v-model:sorting="seriesSorting"
        :data="seriesRows"
        :columns="seriesColumns"
        :loading="pending"
        empty-icon="i-lucide-layers"
        :empty-title="t('series.emptyTitle')"
        :empty-description="t('series.emptyDesc')"
      >
        <template #primary-cell="{ row }">
          <NuxtLink
            :to="`/series/${row.original.seriesId}`"
            class="flex items-center gap-2 text-highlighted no-underline hover:text-primary sm:gap-3"
          >
            <TourPosterThumb
              :src="seriesPosters.get(row.original.seriesId) ?? null"
              class="h-12 w-9 shrink-0 sm:h-16 sm:w-12"
            />
            <span class="min-w-32 max-w-48 whitespace-normal break-words sm:max-w-xs">
              {{ row.original.primary }}
              <span v-if="row.original.originalNote" class="block text-xs text-dimmed">{{ row.original.originalNote }}</span>
            </span>
          </NuxtLink>
        </template>
        <template #tours-cell="{ row }">
          <span class="tabular-nums text-muted">{{ row.original.tours }}</span>
        </template>
        <template #shows-cell="{ row }">
          <UBadge color="primary" variant="subtle">{{ row.original.shows }}</UBadge>
        </template>
        <template #years-cell="{ row }">
          <span class="tabular-nums text-muted">{{ cell(row.original.years) }}</span>
        </template>
        <template #firstDate-cell="{ row }">
          <span class="tabular-nums text-muted">{{ cell(row.original.firstDate) }}</span>
        </template>
        <template #lastDate-cell="{ row }">
          <span class="tabular-nums text-muted">{{ cell(row.original.lastDate) }}</span>
        </template>
      </TableSection>

      <section
        v-if="catalog || pending"
        class="space-y-4"
      >
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div class="min-w-0">
            <h2
              :id="SERIES_PAGE_HEADING_IDS.tours"
              class="scroll-mt-24 text-lg font-semibold tracking-tight text-highlighted"
            >
              {{ t('series.toursTitle') }}
            </h2>
            <p class="mt-1 text-xs text-muted">{{ toursCountLabel }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <FilterField :label="t('col.series')">
              <USelectMenu
                v-model="selectedSeries"
                :items="seriesItems"
                value-key="value"
                multiple
                search-input
                :filter-fields="['label']"
                :placeholder="t('series.allSeries')"
                size="sm"
                class="w-44"
              />
            </FilterField>
            <UButton
              v-if="placeFilter"
              color="neutral"
              variant="subtle"
              size="sm"
              trailing-icon="i-lucide-x"
              :label="t('series.filterPlace', { place: placeFilter })"
              :aria-label="t('series.clearPlace')"
              @click="clearPlaceFilter"
            />
          </div>
        </div>

        <PageSkeleton v-if="pending && !catalog" />
        <UEmpty
          v-else-if="posterCards.length === 0"
          icon="i-lucide-route"
          :title="t('series.emptyTours')"
          :description="t('series.emptyToursDesc')"
        />
        <SeriesPosterList
          v-else
          :tours="posterCards"
          @open="openTourPage"
        />
      </section>
    </template>
  </main>
</template>
