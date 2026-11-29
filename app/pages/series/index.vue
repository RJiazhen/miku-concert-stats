<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import toursFile from '~~/data/tours.json'
import { useCatalog } from '~/composables/useCatalog.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { placeNames, usePlaceNames } from '~/composables/usePlaceNames.ts'
import { useSeriesTitles } from '~/composables/useSeriesTitles.ts'
import { useSortableHeader } from '~/composables/useSortableHeader.ts'
import { buildCityIndex, cityLabel, matchCity } from '~~/shared/cities.ts'
import { RANKING_PATH, SERIES_PAGE_HEADING_IDS } from '~~/shared/homepage.ts'
import { buildSeriesOverview, buildTourOverview } from '~~/shared/overview.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '~~/shared/performance-setlists.ts'
import { reviewRotations } from '~~/shared/rotation.ts'
import { parseTours, tourPath } from '~~/shared/tours.ts'
import type { PerformanceRow } from '~~/shared/types.ts'

const { catalog, error, pending, load } = useCatalog()
const { localizePlace } = usePlaceNames()
const { localizeSeries, seriesTitle } = useSeriesTitles()
const { t, locale } = useLocale()

/** Parsed once: city matcher only depends on the static place list. */
const cityIndex = buildCityIndex(placeNames)
/** Hand registry of tours used for the tours table. */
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

const tourOverview = computed(() =>
  catalog.value
    ? buildTourOverview(tours.tours, catalog.value.performances, showCounts.value, setlistIds.value)
    : [],
)

/** Series lookup used for series labels on tour rows. */
const seriesById = computed(() => new Map((catalog.value?.series ?? []).map((row) => [row.id, row])))

/** Performance lookup for city labels on tour stops. */
const performanceById = computed(() => {
  const map = new Map<number, PerformanceRow>()
  for (const row of catalog.value?.performances ?? []) map.set(row.id, row)
  return map
})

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

/** Localized city (or fallback) for one catalog 演出. */
const cityNameOf = (performance: PerformanceRow): string => {
  const match = matchCity(performance, cityIndex)
  if (match === null) return t('series.unknownLocation')
  if (locale.value === 'en') return localizePlace(match.original)
  return cityLabel(cityIndex, match.city, locale.value)
}

/**
 * Ordered unique city labels for a tour’s stops (first occurrence wins so a
 * return visit does not repeat the same city in the locations cell).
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

/** True when every listed stop has a hand-checked cancelled status. */
const tourIsCancelled = (
  performanceIds: readonly number[],
  statuses: readonly { performance_id: number; status: string }[],
): boolean => {
  if (performanceIds.length === 0) return false
  return performanceIds.every((id) => performanceStatusOf(statuses, id) === 'cancelled')
}

/** One row of the tours table. */
type TourView = {
  id: string
  label: string
  seriesId: number
  seriesLabel: string
  /** Calendar range, original planned span, or a status/blank marker when undated. */
  dates: string
  year: number | null
  /** Catalog venues of stops; used only for `?place=` matching. */
  venues: readonly (string | null)[]
  /** Localized city list for the locations column. */
  locations: string
  shows: number
  hasSetlist: boolean
  /** True when every stop is a sourced cancellation. */
  cancelled: boolean
}

const tourRows = computed<TourView[]>(() => {
  const statuses = catalog.value?.performanceStatus ?? []
  return tourOverview.value.map((row) => {
    const series = seriesById.value.get(row.seriesId)
    const cancelled = tourIsCancelled(row.performanceIds, statuses)
    const dates =
      row.dates ??
      (() => {
        const firstId = row.performanceIds[0]
        if (firstId === undefined) return '—'
        return performanceDateLabel(null, t, { status: performanceStatusOf(statuses, firstId) })
      })()
    return {
      id: row.id,
      label: row.name,
      seriesId: row.seriesId,
      seriesLabel:
        series === undefined ? t('series.seriesFallback', { id: row.seriesId }) : localizeSeries(series.name),
      dates,
      year: row.year,
      venues: row.venues,
      locations: locationLabelsOf(row.performanceIds).join(' / ') || '—',
      shows: row.shows,
      hasSetlist: row.hasSetlist,
      // Badge when dates already print the planned span; undated cancelled still use the dates-cell label.
      cancelled: cancelled && row.dates !== null,
    }
  })
})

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
/** Default order of the tours table: the overview’s newest-first date order. */
const tourSorting = ref<{ id: string; desc: boolean }[]>([])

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

/**
 * Column widths keep every tours-table column on-screen at the 72rem body
 * width (~1100px content). Tour name absorbs leftover space; series/locations
 * stay narrow and truncate.
 */
const tourColumns = computed<TableColumn<TourView>[]>(() => [
  {
    accessorKey: 'dates',
    header: sortableHeader(t('col.date')),
    enableSorting: true,
    meta: { class: { th: 'w-36', td: 'w-36' } },
  },
  {
    accessorKey: 'label',
    header: sortableHeader(t('col.tour')),
    enableSorting: true,
    meta: { class: { th: 'w-full min-w-0', td: 'min-w-0' } },
  },
  {
    accessorKey: 'seriesLabel',
    header: sortableHeader(t('col.series')),
    enableSorting: true,
    meta: { class: { th: 'w-28', td: 'w-28 max-w-48' } },
  },
  {
    accessorKey: 'locations',
    header: sortableHeader(t('col.locations')),
    enableSorting: true,
    meta: { class: { th: 'w-36', td: 'w-36 max-w-56' } },
  },
  {
    accessorKey: 'shows',
    header: sortableHeader(t('col.shows')),
    enableSorting: true,
    meta: { class: { th: 'w-14', td: 'w-14' } },
  },
])

/** Blank marker for a missing value. */
const cell = (value: string | null): string => (value === null || value === '' ? '—' : value)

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
          <NuxtLink :to="`/series/${row.original.seriesId}`" class="text-highlighted no-underline hover:text-primary">
            {{ row.original.primary }}
          </NuxtLink>
          <span v-if="row.original.originalNote" class="block text-xs text-dimmed">{{ row.original.originalNote }}</span>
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

      <TableSection
        v-if="catalog || pending"
        :heading-id="SERIES_PAGE_HEADING_IDS.tours"
        :title="t('series.toursTitle')"
        :count="filteredTours.length !== tourRows.length
          ? t('series.filteredCount', { shown: filteredTours.length, total: tourRows.length })
          : t('series.tourCount', { n: tourRows.length })"
        :fill="false"
        v-model:sorting="tourSorting"
        :data="filteredTours"
        :columns="tourColumns"
        :loading="pending"
        empty-icon="i-lucide-route"
        :empty-title="t('series.emptyTours')"
        :empty-description="t('series.emptyToursDesc')"
        :ui="{ table: 'table-fixed w-full' }"
      >
        <template #actions>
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
        </template>
        <template #dates-cell="{ row }">
          <span class="block truncate tabular-nums text-muted" :title="row.original.dates">
            {{ cell(row.original.dates) }}
          </span>
        </template>
        <template #label-cell="{ row }">
          <div class="flex min-w-0 items-center gap-2">
            <UTooltip :text="row.original.label" :content="{ side: 'top' }">
              <NuxtLink
                :to="tourPath(row.original.id, { nav: 'series' })"
                class="min-w-0 truncate text-highlighted no-underline hover:text-primary"
              >
                {{ row.original.label }}
              </NuxtLink>
            </UTooltip>
            <UBadge
              v-if="row.original.cancelled"
              color="error"
              variant="subtle"
              size="sm"
              class="shrink-0"
            >
              {{ t('common.dateCancelled') }}
            </UBadge>
            <UBadge
              v-if="!row.original.hasSetlist"
              color="neutral"
              variant="subtle"
              size="sm"
              class="shrink-0"
            >
              {{ t('series.noSetlist') }}
            </UBadge>
          </div>
        </template>
        <template #seriesLabel-cell="{ row }">
          <UTooltip :text="row.original.seriesLabel" :content="{ side: 'top' }">
            <NuxtLink
              :to="`/series/${row.original.seriesId}`"
              class="block truncate text-muted no-underline hover:text-primary"
            >
              {{ row.original.seriesLabel }}
            </NuxtLink>
          </UTooltip>
        </template>
        <template #locations-cell="{ row }">
          <UTooltip :text="row.original.locations" :content="{ side: 'top' }">
            <span class="block truncate text-muted">
              {{ row.original.locations }}
            </span>
          </UTooltip>
        </template>
        <template #shows-cell="{ row }">
          <span class="tabular-nums text-muted">{{ row.original.shows }}</span>
        </template>
      </TableSection>
    </template>
  </main>
</template>
