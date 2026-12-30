<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { landTourPoster } from '~/utils/tour-poster-flight.ts'
import { concertHasStarted } from '~~/shared/homepage.ts'
import { isHourlyLoop } from '~~/shared/event-schedule.ts'
import toursFile from '~~/data/tours.json'
import { buildCityIndex, cityLabel, matchCity } from '~~/shared/cities.ts'
import {
  isExternalPosterSource,
  posterSocialImageUrl,
  posterSourceHref,
  postersForTour,
} from '~~/shared/homepage-carousel.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '~~/shared/performance-setlists.ts'
import { reviewRotations } from '~~/shared/rotation.ts'
import {
  programmePrintRows,
  programmeShowRows,
  tourProgrammeOf,
} from '~~/shared/tour-programme.ts'
import {
  buildTourSetlistTabs,
  compareTourStops,
  tourSetlistGroupForPerformance,
} from '~~/shared/tour-setlists.ts'
import {
  adjacentTours as resolveAdjacentTours,
  parseTours,
  performanceIdFromTourHash,
  tourAdjacentScopeFromQuery,
  tourPath,
  type TourNeighbor,
} from '~~/shared/tours.ts'
import type { PerformanceRow } from '~~/shared/types.ts'
import type { TourTimelineStop } from '~/components/TourStopsTimeline.vue'
import { placeNames, usePlaceNames } from '~/composables/usePlaceNames.ts'
import { useCatalog } from '~/composables/useCatalog.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { useSeriesTitles } from '~/composables/useSeriesTitles.ts'
import { useTourTitles } from '~/composables/useTourTitles.ts'
import { useVenueNames } from '~/composables/useVenueNames.ts'

const route = useRoute()
const { catalog, error, pending, load } = useCatalog()
const { localizePlace } = usePlaceNames()
const { locale, t } = useLocale()
const { localizeTourName } = useTourTitles()
const { localizeVenue } = useVenueNames()
const { localizePerformanceSeries, seriesTitle } = useSeriesTitles()

/** Parsed once: city matcher only depends on the static place list. */
const cityIndex = buildCityIndex(placeNames)
/** Parsed once: tour registry is static build-time data. */
const tours = parseTours(toursFile)

/** Starts the browser catalog load after hydration. */
const startLoad = (): void => {
  void load()
}
onMounted(startLoad)

const tourId = computed(() => String(route.params.id ?? ''))
const tour = computed(() => tours.byId.get(tourId.value) ?? null)

/** Series behind this tour. */
const series = computed(() => {
  const current = tour.value
  if (!catalog.value || !current) return null
  return catalog.value.series.find((row) => row.id === current.seriesId) ?? null
})

const seriesView = computed(() => (series.value ? seriesTitle(series.value.name) : null))

const review = computed(() => (catalog.value ? reviewRotations(catalog.value) : null))

/** 场次 count per 演出. */
const showCounts = computed(() => {
  if (!catalog.value || !review.value) return new Map<number, number>()
  return showCountsByPerformance(catalog.value, review.value)
})

/** 演出 ids that have a setlist. */
const setlistIds = computed(() => (catalog.value ? setlistPerformanceIds(catalog.value) : new Set<number>()))

/** Keep registry order so the first image matches the poster wall. */
const posters = computed(() => postersForTour(tourId.value))
const posterIndex = ref(0)
/** The preview and fullscreen view share one selection. */
const poster = computed(() => posters.value[posterIndex.value])

/** True once the selected poster failed to load; the placeholder takes over. */
const posterFailed = ref(false)

/** Whether the tour shows a usable poster image right now. */
const hasPosterImage = computed(() => poster.value !== undefined && !posterFailed.value)

/** A new poster starts clean: the failure belonged to the previous file. */
watch(
  () => poster.value?.src,
  () => {
    posterFailed.value = false
  },
)

/** Marks the selected poster as unusable, so the placeholder takes its place. */
const onPosterFailed = (): void => {
  posterFailed.value = true
}

/** Source page of the selected poster; null when the record has no link. */
const sourceHref = computed(() => posterSourceHref(poster.value))

/** Whether the source link points at another site. */
const sourceIsExternal = computed(
  () => sourceHref.value !== null && isExternalPosterSource(sourceHref.value),
)

/** Text of the source link: the poster's label at its source page. */
const sourceLabel = computed(() => poster.value?.sourceLabel || sourceHref.value || '')

/** Absolute poster URL for the social preview; null when the tour has no poster. */
const socialImageUrl = computed(() => posterSocialImageUrl(poster.value))

const detailPoster = ref<HTMLImageElement | null>(null)

/** Stores the poster image element once the component mounts it. */
const onPosterReady = (image: HTMLImageElement): void => {
  detailPoster.value = image
}

/** Start before paint even when the catalog skeleton delays the poster mount. */
watch(detailPoster, (image) => {
  if (image) void landTourPoster(tourId.value, image)
}, { flush: 'post' })

/** Whether the lightweight poster lightbox is open. */
const posterLightboxOpen = ref(false)

/** Opens the poster lightbox (click the expanded view or Escape to close). */
const openPosterLightbox = (): void => {
  if (!hasPosterImage.value) return
  posterLightboxOpen.value = true
}

/** Closes the poster lightbox. */
const closePosterLightbox = (): void => {
  posterLightboxOpen.value = false
}

/** Reset the gallery when adjacent tours reuse this page. */
watch(tourId, () => {
  closePosterLightbox()
  posterIndex.value = 0
})

/** Browse originals with the arrow keys while the lightbox is open. */
const onPosterLightboxKeydown = (event: KeyboardEvent): void => {
  if (!posterLightboxOpen.value) return
  if (event.key === 'Escape') return closePosterLightbox()
  const count = posters.value.length
  if (count < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
  event.preventDefault()
  posterIndex.value = (posterIndex.value + (event.key === 'ArrowLeft' ? -1 : 1) + count) % count
}

watch(posterLightboxOpen, (open) => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = open ? 'hidden' : ''
})

onMounted(() => {
  document.addEventListener('keydown', onPosterLightboxKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onPosterLightboxKeydown)
  document.body.style.overflow = ''
})

/** Localized location for one 演出: online, city, or null when neither is known. */
const cityNameOf = (performance: PerformanceRow): string | null => {
  if (performance.country_code === 'ONLINE') return t('common.locationOnline')
  const match = matchCity(performance, cityIndex)
  if (match === null) return null
  return cityLabel(cityIndex, match.city, locale.value)
}

/** Chronological stops of this tour that exist in the catalog. */
const stops = computed(() => {
  const current = tour.value
  if (!catalog.value || !current) return []
  const byId = new Map(catalog.value.performances.map((row) => [row.id, row]))
  return current.performanceIds
    .map((id) => byId.get(id))
    .filter((row): row is PerformanceRow => row !== undefined)
    .sort(compareTourStops)
})

/** One overview / tab row per stop. */
const stopEntries = computed(() =>
  stops.value.map((performance) => {
    const status = performanceStatusOf(catalog.value?.performanceStatus ?? [], performance.id)
    const city = cityNameOf(performance)
    return {
      performance,
      label: localizePlace(
        localizePerformanceSeries(performance.name, series.value?.name ?? '', performance.series_number),
      ),
      cityName: city,
      cityTabLabel: city ?? t('tour.unknownCity'),
      dates: performanceDateLabel(performance.start_date, t, {
        endDate: performance.end_date,
        status,
      }),
      venue: localizeVenue(performance.venue_name),
      showCount: showCounts.value.get(performance.id) ?? 0,
      hasSetlist: setlistIds.value.has(performance.id),
      statusNote: catalog.value?.performanceStatus.find((row) => row.performance_id === performance.id) ?? null,
    }
  }),
)

/** Compact `M/D` (or range) for snake nodes. */
const shortStopDate = (startDate: string | null, endDate: string | null): string => {
  if (startDate === null || startDate.length < 10) return '—'
  const start = `${Number(startDate.slice(5, 7))}/${Number(startDate.slice(8, 10))}`
  if (endDate === null || endDate === '' || endDate === startDate || endDate.length < 10) return start
  const end = `${Number(endDate.slice(5, 7))}/${Number(endDate.slice(8, 10))}`
  return `${start}–${end}`
}

/** Compact snake timeline model for the stop rail. */
const timelineStops = computed<TourTimelineStop[]>(() =>
  stopEntries.value.map((entry) => ({
    performanceId: entry.performance.id,
    cityLabel: entry.cityTabLabel,
    dates: shortStopDate(entry.performance.start_date, entry.performance.end_date),
    detailDates: [entry.dates, entry.performance.showtime_local ?? catalog.value?.performanceShowSetlists
      .filter((show) => show.performance_id === entry.performance.id && show.showtime_local)
      .map((show) => show.showtime_local).join(' / ')].filter(Boolean).join(' '),
    venue: entry.venue,
    showCount: entry.showCount,
    hasSetlist: entry.hasSetlist,
    status: entry.statusNote?.status ?? null,
  })),
)

/** Total 场次 across the tour. */
const totalShows = computed(() => stopEntries.value.reduce((sum, entry) => sum + entry.showCount, 0))

/** Distinct song ids performed on any stop of this tour. */
const distinctSongCount = computed(() => {
  if (!catalog.value) return 0
  const ids = new Set(stops.value.map((row) => row.id))
  const songs = new Set<number>()
  for (const item of catalog.value.performanceShowSetlistItems) {
    if (!ids.has(item.performance_id)) continue
    if (item.song_id !== null) songs.add(item.song_id)
  }
  return songs.size
})

/** Date span across dated stops, falling back to registry original dates for cancelled tours. */
const dateSpan = computed(() => {
  const dates = stopEntries.value
    .map((entry) => entry.performance.start_date)
    .filter((value): value is string => value !== null && value !== '')
    .sort()
  if (dates.length > 0) {
    const first = dates[0]!
    const lastStop = stopEntries.value[stopEntries.value.length - 1]
    const last =
      lastStop?.performance.end_date?.trim() || lastStop?.performance.start_date || dates[dates.length - 1]!
    if (first === last) return performanceDateLabel(first, t)
    return `${performanceDateLabel(first, t)} – ${performanceDateLabel(last, t)}`
  }
  const current = tour.value
  const originalFirst = current?.originalFirstDate
  if (originalFirst === undefined) return null
  const originalLast = current.originalLastDate ?? originalFirst
  if (originalFirst === originalLast) return originalFirst
  return `${originalFirst} – ${originalLast}`
})

/** One muted summary line under the title. */
const summaryLine = computed(() => {
  const parts = [
    dateSpan.value,
    t('tour.pageSummary', { performances: stopEntries.value.length, shows: totalShows.value }),
    distinctSongCount.value > 0 ? t('tour.songCount', { n: distinctSongCount.value }) : null,
  ]
  return parts.filter((part): part is string => part !== null && part !== '').join(' · ')
})

/** Curated tour-level programme when present (one Magical Mirai-style table). */
const tourProgramme = computed(() =>
  catalog.value ? tourProgrammeOf(catalog.value, tourId.value) : null,
)

/** Programme groups / city tabs for setlist switching. */
const setlistView = computed(() => {
  if (!catalog.value) return { groups: [], tabs: [], useTabs: false }
  return buildTourSetlistTabs(
    catalog.value,
    stopEntries.value.map((entry) => ({
      performanceId: entry.performance.id,
      cityLabel: entry.cityTabLabel,
      startDate: entry.performance.start_date,
      hasSetlist: entry.hasSetlist,
      halfLabel: (half) => half === 'day' ? t('common.dayShow') : half === 'night' ? t('common.nightShow') : half === 'morning' ? t('common.morningShow') : '',
    })),
    tourId.value,
  )
})

/** Print rows for the curated tour programme table. */
const programmeRows = computed(() =>
  tourProgramme.value === null ? [] : programmePrintRows(tourProgramme.value),
)

/** Show rows passed into the programme table for helpers that need the full cast. */
const programmeShows = computed(() =>
  tourProgramme.value === null ? [] : programmeShowRows(tourProgramme.value),
)

/** Active stop performance id (timeline / hash). */
const activeStopId = ref<string>('')

/** Ensures the active stop points at a known tour stop. */
const syncActiveStop = (): void => {
  if (stopEntries.value.length === 0) {
    activeStopId.value = ''
    return
  }
  const hashId = performanceIdFromTourHash(route.hash)
  if (hashId !== null && stopEntries.value.some((entry) => entry.performance.id === hashId)) {
    activeStopId.value = String(hashId)
    return
  }
  if (stopEntries.value.some((entry) => String(entry.performance.id) === activeStopId.value)) return
  const firstGroup = setlistView.value.tabs[0]
  activeStopId.value = firstGroup
    ? String(firstGroup.performanceId)
    : String(stopEntries.value[0]?.performance.id ?? '')
}

watch([stopEntries, setlistView, () => route.hash], syncActiveStop, { immediate: true })

/** Active stop entry for status / hash. */
const activeEntry = computed(
  () =>
    stopEntries.value.find((entry) => String(entry.performance.id) === activeStopId.value) ??
    stopEntries.value[0] ??
    null,
)

const stopNotStarted = computed(() => {
  const entry = activeEntry.value
  if (!entry) return false
  if (entry.statusNote) return entry.statusNote.status === 'upcoming'
  return !!entry.performance.start_date && !concertHasStarted(entry.performance, new Date())
})

const selectedProgramme = ref('')

/** Programme group for the active stop (shared setlist). */
const activeSetlistGroup = computed(() => {
  const entry = activeEntry.value
  if (entry === null) return setlistView.value.groups[0] ?? null
  const groups = setlistView.value.groups
  return groups.find((group) => group.fingerprint === selectedProgramme.value && group.performanceIds.includes(entry.performance.id))
    ?? tourSetlistGroupForPerformance(groups, entry.performance.id)
})

/** Performance id fed to `ShowSetlistSection` (representative of the active programme). */
const setlistPerformanceId = computed(() => activeSetlistGroup.value?.representativeId ?? null)

/**
 * Tab model for distinct programmes. Writing switches to that group's representative stop.
 */
const activeGroupValue = computed({
  get: () => activeSetlistGroup.value?.fingerprint ?? '',
  set: (fingerprint: string) => {
    const group = setlistView.value.groups.find((entry) => entry.fingerprint === fingerprint)
    if (group !== undefined) selectStop(group.representativeId, fingerprint)
  },
})

/**
 * Applies a stop selection from timeline or tabs and keeps the hash in sync.
 * Does not scroll — setlist switches should leave the viewport where it is.
 */
/** Keeps stop-hash updates without dropping `?nav=series` from a series-page entry. */
const replaceStopHash = (performanceId: string): void => {
  const nextHash = `#p-${performanceId}`
  if (route.hash === nextHash) return
  void navigateTo(
    { path: tourPath(tourId.value), query: { ...route.query }, hash: nextHash },
    { replace: true },
  )
}

/* A stop can host more than one programme. */
const selectStop = (performanceId: string | number, fingerprint = ''): void => {
  selectedProgramme.value = fingerprint
  const value = String(performanceId)
  if (!value) return
  activeStopId.value = value
  replaceStopHash(value)
}

watch(activeStopId, (value, previous) => {
  if (!value || value === previous) return
  replaceStopHash(value)
})

/** Use the same localized title as the series page and poster wall. */
const tourTitle = computed(() => localizeTourName(tour.value?.name ?? '', series.value?.name ?? ''))

/** Alt text of the poster image. */
const posterAlt = computed(() => poster.value?.sourceLabel || tourTitle.value)

/** Sum shows by city in tour order for the programme being exported. */
const programmeCityCounts = computed(() => {
  const counts = new Map<string, number>()
  const ids = activeSetlistGroup.value?.performanceIds
  for (const { performance, cityTabLabel, showCount } of stopEntries.value) {
    if (!tourProgramme.value && !ids?.includes(performance.id)) continue
    const count = activeSetlistGroup.value?.showKeys?.filter((key) => key.startsWith(`${performance.id}:`)).length ?? showCount
    if (count > 0) counts.set(cityTabLabel, (counts.get(cityTabLabel) ?? 0) + count)
  }
  return counts
})

const exportCityCounts = computed(() =>
  Array.from(programmeCityCounts.value, ([city, n]) => city + ' ' + t('tour.timelineShowCount', { n })).join('  ·  '),
)

/** Capture the visible programme and selected artwork for the exported setlist. */
const shareInfo = computed(() => ({
  title: tourTitle.value,
  cityCounts: exportCityCounts.value,
  subtitle: [dateSpan.value, !tourProgramme.value && setlistView.value.useTabs
    ? setlistView.value.tabs.find((tab) => tab.value === activeGroupValue.value)?.label
    : null].filter(Boolean).join('  ·  '),
  poster: poster.value,
  path: tourPath(tourId.value),
}))

/** Show the active stop's encyclopedia references alongside the official tour page. */
const wikiSources = computed(() => {
  const id = activeEntry.value?.performance.id
  if (!catalog.value || id === undefined) return []
  return catalog.value.performanceSetlistSources.filter(
    (source) =>
      source.performance_id === id &&
      source.url !== tour.value?.sourceUrl &&
      /^https:\/\/(?:w\.atwiki\.jp\/hmiku|(?:mzh|zh)\.moegirl\.org\.cn)\//.test(source.url),
  )
})

/** Breadcrumb: series → tour. */
const breadcrumb = computed(() => {
  const current = tour.value
  if (!current) return []
  const items: { label: string; to?: string }[] = []
  if (seriesView.value !== null && series.value) {
    items.push({ label: seriesView.value.primary, to: `/series/${series.value.id}` })
  }
  items.push({ label: tourTitle.value, to: tourPath(current.id) })
  return items
})

/**
 * Prev/next scope: same series only when the URL carries `?nav=series`
 * (set when opening the tour from a series page); otherwise all tours.
 */
const adjacentScope = computed(() => tourAdjacentScopeFromQuery(route.query))

/** Localized neighbor label, using the series name of the neighbor tour. */
const localizeNeighbor = (neighbor: TourNeighbor | null): TourNeighbor | null => {
  if (neighbor === null) return null
  const seriesId = tours.byId.get(neighbor.id)?.seriesId
  const seriesName = catalog.value?.series.find((row) => row.id === seriesId)?.name ?? ''
  return { ...neighbor, name: localizeTourName(neighbor.name, seriesName) }
}

/**
 * Previous/next tours matching the `/series` list order (newest last stop first,
 * previous = older, next = newer). Empty while loading or when the tour sits
 * alone in the active pool.
 */
const adjacentTours = computed(() => {
  const current = tour.value
  if (!catalog.value || !current) return { previous: null, next: null }
  const neighbors = resolveAdjacentTours(tours, current.id, catalog.value.performances, adjacentScope.value)
  return {
    previous: localizeNeighbor(neighbors.previous),
    next: localizeNeighbor(neighbors.next),
  }
})

useHead({
  title: computed(() => tourTitle.value || t('tour.notFound')),
  // Social preview points at the poster that is shown; a tour without a poster
  // emits no image tag at all, so no crawler sees an empty image URL.
  meta: computed(() => {
    const image = socialImageUrl.value
    if (image === null) return []
    return [
      { property: 'og:image', content: image },
      { name: 'twitter:image', content: image },
    ]
  }),
})
</script>

<template>
  <main class="space-y-8">
    <PageSkeleton v-if="pending" />
    <UAlert v-else-if="error" color="error" variant="subtle" icon="i-lucide-triangle-alert" :description="error" />
    <UEmpty
      v-else-if="catalog && !tour"
      icon="i-lucide-calendar-x"
      :title="t('tour.notFound')"
      :description="t('common.notFoundId')"
    />

    <template v-else-if="tour">
      <UBreadcrumb :items="breadcrumb" />

      <!--
        Wide: title/links + snake under them (left), poster spans right — less vertical gap.
        Narrow: title → poster → snake (DOM order keeps poster before the timeline).
      -->
      <header
        class="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(14rem,22rem)] md:items-start md:gap-x-10 md:gap-y-4"
      >
        <div class="min-w-0 space-y-3 md:col-start-1 md:row-start-1">
          <h1 class="text-2xl font-semibold tracking-tight text-highlighted sm:text-3xl">{{ tourTitle }}</h1>
          <p v-if="summaryLine" class="text-sm text-muted">{{ summaryLine }}</p>
          <p v-if="tour.performanceIds.some(isHourlyLoop)" class="text-sm text-muted">
            {{ t('tour.hourlyLoop') }}
          </p>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
            <NuxtLink
              v-if="seriesView && series"
              :to="`/series/${series.id}`"
              class="text-primary hover:underline"
            >
              {{ seriesView.primary }}
            </NuxtLink>
            <UButton
              v-if="tour.sourceUrl"
              :to="tour.sourceUrl"
              target="_blank"
              color="neutral"
              variant="ghost"
              size="xs"
              icon="i-lucide-external-link"
              class="-ms-1.5"
            >
              {{ t('tour.officialSource') }}
            </UButton>
            <UButton
              v-for="source in wikiSources"
              :key="source.url"
              :to="source.url"
              :title="source.title"
              target="_blank"
              color="neutral"
              variant="ghost"
              size="xs"
              icon="i-lucide-external-link"
            >
              {{ source.url.startsWith('https://w.atwiki.jp/') ? t('song.wiki') : '萌娘百科' }}
            </UButton>
          </div>
        </div>

        <aside
          class="min-w-0 md:col-start-2 md:row-span-2 md:row-start-1 md:sticky md:top-20"
        >
          <!--
            The trigger is disabled when no poster can be shown (none configured,
            or the file failed to load): the placeholder keeps the slot’s shape
            and the lightbox never opens with nothing to show.
          -->
          <button
            type="button"
            class="tour-poster-trigger block w-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="hasPosterImage ? 'cursor-pointer' : 'cursor-default'"
            :disabled="!hasPosterImage"
            :aria-label="hasPosterImage ? t('tour.posterExpand') : undefined"
            @click="openPosterLightbox"
          >
            <TourPosterImage
              :src="poster?.src ?? null"
              :alt="posterAlt"
              :name="tourTitle"
              :placeholder-label="t('tour.posterPlaceholder', { name: tourTitle })"
              image-class="tour-poster w-full object-contain object-top md:max-h-[28rem]"
              placeholder-class="w-full aspect-[3/4] md:max-h-[28rem]"
              @ready="onPosterReady"
              @failed="onPosterFailed"
            />
          </button>
          <div v-if="posters.length > 1" class="mt-3 flex flex-wrap justify-center gap-2">
            <button
              v-for="(item, index) in posters"
              :key="item.src"
              type="button"
              class="size-14 cursor-pointer rounded-md bg-elevated p-1 ring-primary transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :class="index === posterIndex ? 'ring-2' : 'opacity-75 hover:opacity-100'"
              :aria-label="t('tour.posterSelect', { n: index + 1, total: posters.length })"
              :aria-pressed="index === posterIndex"
              @click="posterIndex = index"
            >
              <TourPosterImage
                :src="item.src"
                :alt="''"
                :name="tourTitle"
                compact
                image-class="size-full object-contain"
                placeholder-class="size-full"
              />
            </button>
          </div>
          <!-- Poster provenance: where the image comes from, who drew it, and how it may be used. -->
          <p v-if="poster" class="mt-3 space-y-1 text-xs leading-relaxed text-muted">
            <span class="block">
              <span>{{ t('tour.posterSource') }}</span>
              <a
                v-if="sourceHref && sourceIsExternal"
                :href="sourceHref"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary hover:underline"
              >{{ sourceLabel }}</a>
              <NuxtLink
                v-else-if="sourceHref"
                :to="sourceHref"
                class="text-primary hover:underline"
              >{{ sourceLabel }}</NuxtLink>
              <span v-else>{{ sourceLabel }}</span>
            </span>
            <span v-if="poster.artistCredit" class="block">
              <span>{{ t('tour.posterArtist') }}</span>
              <span>{{ poster.artistCredit }}</span>
            </span>
            <span class="block">{{ poster.rightsNote }}</span>
          </p>
        </aside>

        <section
          v-if="timelineStops.length > 0"
          class="min-w-0 md:col-start-1 md:row-start-2"
        >
          <h2 class="sr-only">{{ t('tour.stopsHeading') }}</h2>
          <TourStopsTimeline
            :model-value="activeStopId"
            :stops="timelineStops"
            :active-performance-ids="activeSetlistGroup?.performanceIds ?? []"
            @update:model-value="(value) => selectStop(value)"
          />
        </section>
      </header>

      <!-- Lightweight poster lightbox: translucent scrim, click anywhere to dismiss. -->
      <Teleport to="body">
        <button
          v-if="hasPosterImage && posterLightboxOpen"
          type="button"
          class="tour-poster-lightbox fixed inset-0 z-50 flex cursor-default items-center justify-center bg-black/55 p-4 backdrop-blur-[2px] sm:p-8"
          :aria-label="t('tour.posterDismiss')"
          @click="closePosterLightbox"
        >
          <TourPosterImage
            :src="poster?.originalSrc || poster?.src || null"
            :alt="posterAlt"
            :name="tourTitle"
            image-class="max-h-[min(92dvh,100%)] max-w-full object-contain"
            placeholder-class="max-h-[min(92dvh,100%)] max-w-full aspect-[3/4]"
            :draggable="false"
          />
        </button>
      </Teleport>

      <section id="tour-setlist" class="space-y-4">
        <h2 class="sr-only">{{ t('tour.setlistHeading') }}</h2>

        <UAlert
          v-if="activeEntry?.statusNote && !(stopNotStarted && activeSetlistGroup === null)"
          :color="activeEntry.statusNote.status === 'cancelled' ? 'error' : 'warning'"
          variant="subtle"
          icon="i-lucide-calendar-x"
          :title="
            activeEntry.statusNote.status === 'cancelled'
              ? t('show.cancelled')
              : activeEntry.statusNote.status === 'postponed'
                ? t('show.postponed')
                : t('show.upcoming')
          "
          :description="activeEntry.statusNote.note ?? undefined"
        />

        <UTabs
          v-if="setlistView.useTabs"
          v-model="activeGroupValue"
          :items="setlistView.tabs"
          class="w-full"
          :content="false"
          :ui="{
            // Separate bordered chips (no shared pill tray) so programmes read as distinct choices.
            list: 'flex-wrap h-auto items-stretch gap-2 bg-transparent p-0 rounded-none',
            indicator: 'hidden',
            trigger:
              'grow-0 max-w-full border border-default bg-elevated px-2.5 py-1.5 shadow-none data-[state=inactive]:hover:border-muted data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-inverted data-[state=active]:shadow-xs',
            label: 'whitespace-normal text-start',
          }"
        />
        <UAlert
          v-if="activeSetlistGroup === null"
          :color="stopNotStarted ? 'info' : 'warning'"
          variant="subtle"
          icon="i-lucide-info"
          :title="stopNotStarted ? t('tour.stopNotStarted') : t('tour.noSetlistStops')"
          :description="stopNotStarted ? activeEntry?.statusNote?.note ?? undefined : undefined"
        />
        <ShowSetlistTable
          :share="shareInfo"
          v-else-if="catalog && tourProgramme !== null"
          :catalog="catalog"
          :rows="programmeRows"
          :shows="programmeShows"
          :title="t('setlist.mergedTitle')"
          :count="t('setlist.everyShow', { n: tourProgramme.slots.length })"
        />
        <ShowSetlistSection
          :share="shareInfo"
          v-else-if="catalog && setlistPerformanceId !== null"
          :catalog="catalog"
          :performance-id="setlistPerformanceId"
          :show-ensemble-cities="programmeCityCounts.size > 1"
          :reviewed-group="activeSetlistGroup?.showKeys ? activeSetlistGroup : undefined"
        />
      </section>

      <TourAdjacentNav
        :previous="adjacentTours.previous"
        :next="adjacentTours.next"
        :scope="adjacentScope"
      />
    </template>
  </main>
</template>
