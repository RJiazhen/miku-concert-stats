<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import toursFile from '~~/data/tours.json'
import { useCatalog } from '~/composables/useCatalog.ts'
import { placeNames } from '~/composables/usePlaceNames.ts'
import { useSeriesTitles } from '~/composables/useSeriesTitles.ts'
import { useTourTitles } from '~/composables/useTourTitles.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { buildCityIndex, cityLabel, matchCity } from '~~/shared/cities.ts'
import { performanceDateLabel } from '~~/shared/performance-date-label.ts'
import { setlistPerformanceIds, showCountsByPerformance } from '~~/shared/performance-setlists.ts'
import { reviewRotations } from '~~/shared/rotation.ts'
import { buildSeriesPosterRows, seriesPosterCards } from '~~/shared/series-poster-rows.ts'
import { SERIES_INDEX_PATH } from '~~/shared/homepage.ts'
import { parseTours } from '~~/shared/tours.ts'
import { POSTER_WALL_CONFIG, clampPosterWallZoom } from '~~/shared/poster-wall.ts'
import type { PosterWallPick } from '~~/shared/poster-wall.ts'
import { posterWallPlaceholders } from '~~/shared/poster-wall-placeholders.ts'
import type { PerformanceRow, PerformanceStatusValue } from '~~/shared/types.ts'

/** Chrome-free, full-viewport poster wall opened in its own tab from `/series`. */
definePageMeta({ layout: 'blank' })

const route = useRoute()
const { catalog, error, load } = useCatalog()
const { seriesTitle } = useSeriesTitles()
const { localizeTourName } = useTourTitles()
const { t, locale } = useLocale()

/** Parsed once: city matcher only depends on the static place list. */
const cityIndex = buildCityIndex(placeNames)
/** Hand registry of tours shown on the wall. */
const tours = parseTours(toursFile)

/** `?series=<id>` scopes the wall to one series (set by the series pages). */
const scopedSeriesId = computed(() => {
  const raw = route.query.series
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  return Number(value)
})

/** `?place=<venue>` keeps the series-index venue filter when the wall opens from it. */
const scopedPlace = computed(() => {
  const raw = route.query.place
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && value !== '' ? value : null
})

const review = computed(() => (catalog.value ? reviewRotations(catalog.value) : null))

/** 场次 count per 演出: the derived layer first, then the note-derived schedule. */
const showCounts = computed(() => {
  if (!catalog.value || !review.value) return new Map<number, number>()
  return showCountsByPerformance(catalog.value, review.value)
})

/** 演出 ids with a setlist (VocaDB or a derived wiki / curated one). */
const setlistIds = computed(() => (catalog.value ? setlistPerformanceIds(catalog.value) : new Set<number>()))

/** Localized series name for a series id; falls back to the id marker. */
const seriesLabelOf = (id: number): string => {
  const row = catalog.value?.series.find((series) => series.id === id)
  return row === undefined ? t('series.seriesFallback', { id }) : seriesTitle(row.name).primary
}

/** Registry series name, the anchor a localized tour name is built from. */
const seriesNameOf = (id: number): string =>
  catalog.value?.series.find((series) => series.id === id)?.name ?? ''

/** Tour name in the active language (series label and place names translated). */
const tourLabelOf = (name: string, seriesId: number): string =>
  localizeTourName(name, seriesNameOf(seriesId))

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

/** Wall cards for every tour (or one series / one venue when the URL scopes it). */
const cards = computed(() => {
  if (!catalog.value) return []
  const rows = buildSeriesPosterRows({
    tours: tours.tours,
    performances: catalog.value.performances,
    showCounts: showCounts.value,
    setlistIds: setlistIds.value,
    statuses: catalog.value.performanceStatus,
    seriesLabel: seriesLabelOf,
    cityLabel: cityNameOf,
    dateLabel: dateLabelOf,
    tourLabel: tourLabelOf,
    seriesId: scopedSeriesId.value,
  })
  const scoped =
    scopedPlace.value === null
      ? rows
      : rows.filter((row) => row.venues.some((venue) => venue === scopedPlace.value))
  return seriesPosterCards(scoped)
})

/** Heading shown in the floating control strip. */
const wallTitle = computed(() =>
  scopedSeriesId.value === null
    ? t('series.wallPageTitle')
    : seriesLabelOf(scopedSeriesId.value),
)

/**
 * Skeleton slots for the first paint. They come from committed tour and poster
 * JSON (with the precomputed aspect index), so the wall can drift before the
 * catalog arrives instead of showing a loading sentence.
 */
const placeholders = computed(() => posterWallPlaceholders(scopedSeriesId.value))

/** Back link: the scoped series page when one is selected, otherwise the series index. */
const backHref = computed(() =>
  scopedSeriesId.value === null ? SERIES_INDEX_PATH : `${SERIES_INDEX_PATH}/${scopedSeriesId.value}`,
)

/** Poster currently morphed into the dialog; null closes it. */
const selection = ref<PosterWallPick | null>(null)
/** Whether the dialog is mounted/visible (false while it plays its close flight). */
const modalOpen = ref(false)
/** True once the poster landed back in its wall slot: reveals it and resumes drift. */
const slotReleased = ref(true)
const modalTour = computed(
  () => cards.value.find((card) => card.id === selection.value?.tourId) ?? null,
)

/** Opens the dialog for one clicked poster, remembering its slot for the morph. */
const openModal = (pick: PosterWallPick): void => {
  selection.value = pick
  slotReleased.value = false
  modalOpen.value = true
}

/** Starts the close flight; the overlay stays until the poster is back. */
const closeModal = (): void => {
  modalOpen.value = false
}

/** Reveals the wall slot and resumes the row as soon as the poster lands. */
const onModalReturned = (): void => {
  slotReleased.value = true
}

/** Drops the selection once the overlay is fully gone. */
const onModalClosed = (): void => {
  selection.value = null
  slotReleased.value = true
}

/** Rendered copy kept hidden in the wall while the dialog owns it. */
const liftedKey = computed(() => (slotReleased.value ? null : selection.value?.key ?? null))

/**
 * Row frozen from the click until the overlay is fully gone. The slot must stay
 * put while the poster flies back, so the row only resumes after `closed`.
 */
const pausedRow = computed(() => selection.value?.rowIndex ?? null)

/** Page zoom for the whole wall, clamped into the configured bounds. */
const zoom = ref(1)

/** Applies one zoom step (from the buttons, the keyboard, or a pinch). */
const applyZoom = (delta: number): void => {
  // Four decimals instead of whole percent: a pinch emits small, continuous
  // deltas, and rounding each step to 0.01 would stall a slow pinch.
  zoom.value = clampPosterWallZoom(Number((zoom.value + delta).toFixed(4)))
}

/** Restores the wall to 100% (icon-only control, no text label). */
const resetZoom = (): void => {
  zoom.value = 1
}

/** Follows the visitor's theme choice, defaulting to the system preference. */
const colorMode = useColorMode()

/** Whether the dark theme is painted right now; drives the switch's thumb icon. */
const isDark = computed(() => colorMode.value === 'dark')

/** Switches between light and dark; an explicit choice replaces the system preference. */
const setDark = (next: boolean): void => {
  colorMode.preference = next ? 'dark' : 'light'
}

/** Collapses the expanded menu back to its hamburger, keeping the bar visible. */
const collapseBar = (): void => {
  if (!barExpanded.value) return
  barExpanded.value = false
}

/** Collapses the menu from its own close button, leaving activity tracking alone. */
const closeBar = (): void => {
  barExpanded.value = false
  noteActivity()
}

/** Control bar state: collapsed to a hamburger by default, and hidden after idle time. */
const barExpanded = ref(false)
const barVisible = ref(true)
/** The floating bar itself, so a press anywhere else can collapse the menu. */
const barRef = ref<HTMLElement | null>(null)
let collapseTimer = 0
let idleTimer = 0

/**
 * Restarts both countdowns: the expanded menu folds back to its hamburger after
 * `barCollapseMs`, and the whole bar disappears after `barIdleMs`. Collapsing
 * first means an idle visitor never loses the bar without warning; the bar only
 * hides once the menu has already been closed.
 */
const restartIdleTimer = (): void => {
  if (typeof window === 'undefined') return
  window.clearTimeout(collapseTimer)
  window.clearTimeout(idleTimer)
  collapseTimer = window.setTimeout(collapseBar, POSTER_WALL_CONFIG.barCollapseMs)
  idleTimer = window.setTimeout(() => {
    barVisible.value = false
    barExpanded.value = false
  }, POSTER_WALL_CONFIG.barIdleMs)
}

/** Reveals the bar again on any activity, then restarts the countdown. */
const noteActivity = (): void => {
  barVisible.value = true
  restartIdleTimer()
}

/** Expands or collapses the bar on click (hamburger → back button, zoom, theme). */
const toggleBar = (): void => {
  noteActivity()
  barExpanded.value = !barExpanded.value
}

/**
 * A press outside the bar closes its expanded menu, the same way a popover
 * closes. Presses inside are left to the buttons themselves.
 */
const onDocumentPointerDown = (event: PointerEvent): void => {
  const bar = barRef.value
  if (bar === null || !barExpanded.value) return
  if (event.target instanceof Node && bar.contains(event.target)) return
  collapseBar()
}

/** Prefer reduced motion for the wall’s drift (Apple HIG). */
const reducedMotion = ref(false)
let reducedMotionMql: MediaQueryList | null = null

/** Syncs `reducedMotion` from the system preference. */
const syncReducedMotion = (): void => {
  reducedMotion.value = reducedMotionMql?.matches ?? false
}

/** Keyboard: +/- zoom the wall while no dialog is open. */
const onKeyDown = (event: KeyboardEvent): void => {
  noteActivity()
  if (modalOpen.value) return
  if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    applyZoom(POSTER_WALL_CONFIG.zoomStep)
    return
  }
  if (event.key === '-' || event.key === '_') {
    event.preventDefault()
    applyZoom(-POSTER_WALL_CONFIG.zoomStep)
    return
  }
  if (event.key === '0') {
    event.preventDefault()
    zoom.value = 1
  }
}

onMounted(() => {
  void load()
  if (typeof window === 'undefined') return
  reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncReducedMotion()
  reducedMotionMql.addEventListener('change', syncReducedMotion)
  window.addEventListener('pointermove', noteActivity, { passive: true })
  window.addEventListener('pointerdown', noteActivity, { passive: true })
  window.addEventListener('pointerdown', onDocumentPointerDown, { passive: true })
  window.addEventListener('keydown', onKeyDown)
  restartIdleTimer()
})

onBeforeUnmount(() => {
  reducedMotionMql?.removeEventListener('change', syncReducedMotion)
  reducedMotionMql = null
  window.clearTimeout(collapseTimer)
  window.clearTimeout(idleTimer)
  window.removeEventListener('pointermove', noteActivity)
  window.removeEventListener('pointerdown', noteActivity)
  window.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('keydown', onKeyDown)
})

watch(modalOpen, (open) => {
  if (open) barVisible.value = false
  else restartIdleTimer()
})

useHead({
  title: computed(() => wallTitle.value),
  meta: [{ name: 'robots', content: 'noindex' }],
})
</script>

<template>
  <div class="wall-page">
    <SeriesPosterWall
      class="wall-page__wall"
      fullscreen
      :tours="cards"
      :placeholders="placeholders"
      :zoom="zoom"
      :reduced-motion="reducedMotion"
      :lifted-key="liftedKey"
      :paused-row="pausedRow"
      @select="openModal"
      @zoom="applyZoom"
    />

    <!--
      Control bar: a hamburger by default; clicking it reveals the close button,
      the series link, the icon-only zoom controls, and the language menu. Every
      button is icon-only, so each one carries a hover tooltip naming its action
      (the same text as its accessible label). It hides after `barIdleMs` of
      inactivity.
    -->
    <div
      ref="barRef"
      class="wall-page__bar"
      :class="{
        'wall-page__bar--expanded': barExpanded,
        'wall-page__bar--hidden': !barVisible,
      }"
      @focusin="noteActivity"
    >
      <UTooltip v-if="!barExpanded" :text="t('series.wallMenu')">
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-menu"
          :aria-label="t('series.wallMenu')"
          @click="toggleBar"
        />
      </UTooltip>
      <template v-else>
        <!-- Leftmost: collapses the menu, so it can never be confused with navigation. -->
        <UTooltip :text="t('series.wallMenuClose')">
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-x"
            :aria-label="t('series.wallMenuClose')"
            @click="closeBar"
          />
        </UTooltip>
        <!-- Leaves the wall for its series page; the list icon reads as a destination. -->
        <UTooltip :text="t('series.wallBack')">
          <UButton
            :to="backHref"
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-layout-list"
            :aria-label="t('series.wallBack')"
            @click="noteActivity"
          />
        </UTooltip>
        <span class="wall-page__divider" aria-hidden="true" />
        <UTooltip :text="t('series.wallZoomOut')">
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-minus"
            :aria-label="t('series.wallZoomOut')"
            :disabled="zoom <= POSTER_WALL_CONFIG.zoomMin"
            @click="applyZoom(-POSTER_WALL_CONFIG.zoomStep)"
          />
        </UTooltip>
        <UTooltip :text="t('series.wallZoomReset')">
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-focus"
            :aria-label="t('series.wallZoomReset')"
            @click="resetZoom"
          />
        </UTooltip>
        <UTooltip :text="t('series.wallZoomIn')">
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-plus"
            :aria-label="t('series.wallZoomIn')"
            :disabled="zoom >= POSTER_WALL_CONFIG.zoomMax"
            @click="applyZoom(POSTER_WALL_CONFIG.zoomStep)"
          />
        </UTooltip>
        <span class="wall-page__divider" aria-hidden="true" />
        <!-- Light / dark: an explicit choice replaces the system preference. -->
        <UTooltip :text="t('nav.appearance')">
          <USwitch
            :model-value="isDark"
            checked-icon="i-tabler:moon-filled"
            unchecked-icon="i-tabler:sun-filled"
            :aria-label="t('nav.appearance')"
            size="sm"
            class="mx-0.5"
            @update:model-value="setDark"
          />
        </UTooltip>
      </template>
    </div>

    <p v-if="error" class="wall-page__status">{{ error }}</p>
    <p v-else-if="catalog && cards.length === 0" class="wall-page__status">
      {{ t('series.emptyTours') }}
    </p>

    <SeriesTourModal
      :open="modalOpen"
      :tour="modalTour"
      :source-rect="selection?.rect ?? null"
      :source-radius="selection?.radius ?? null"
      :reduced-motion="reducedMotion"
      @close="closeModal"
      @returned="onModalReturned"
      @closed="onModalClosed"
    />
  </div>
</template>

<style scoped>
.wall-page {
  position: relative;
  min-height: 100dvh;
}

.wall-page__wall {
  min-height: 100dvh;
}

/* Floating control bar: one compact button that expands on demand. */
.wall-page__bar {
  position: fixed;
  top: max(0.75rem, env(safe-area-inset-top));
  left: max(0.75rem, env(safe-area-inset-left));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem;
  border-radius: 999px;
  background: color-mix(in oklab, var(--ui-bg) 82%, transparent);
  backdrop-filter: blur(10px);
  box-shadow: 0 6px 20px color-mix(in oklab, black 35%, transparent);
  opacity: 1;
  transition:
    opacity 260ms var(--ease-out),
    transform 260ms var(--ease-out);
}

.wall-page__bar--expanded {
  padding-right: 0.6rem;
}

/* Fully hidden after the idle timeout; any activity brings it back. */
.wall-page__bar--hidden {
  opacity: 0;
  transform: translateY(-6px);
  pointer-events: none;
}

/* Expanded controls appear with a short fade so the click reads as an expansion. */
.wall-page__bar--expanded > * {
  animation: wall-bar-item 180ms var(--ease-out) both;
}

@keyframes wall-bar-item {
  from {
    opacity: 0;
    transform: translateY(-2px);
  }
}

.wall-page__divider {
  width: 1px;
  height: 1rem;
  margin-inline: 0.15rem;
  background: var(--ui-border);
}

.wall-page__status {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  font-size: 0.9rem;
  color: var(--ui-text-muted);
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .wall-page__bar {
    transition: none;
  }

  .wall-page__bar--expanded > * {
    animation: none;
  }
}
</style>
