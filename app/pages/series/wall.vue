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
import { reviewRotationsAsync } from '~~/shared/rotation.ts'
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

/** Wall cards, filled after the catalog review yields between slices. */
const cards = ref<ReturnType<typeof seriesPosterCards>>([])
/** True after the current catalog has produced its wall cards. */
const cardsReady = ref(false)
/** Ignores a card build that finished after the catalog or filters changed. */
let cardsGeneration = 0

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

/**
 * Builds wall cards after the catalog arrives, pausing between review slices
 * so the scrolling rows keep painting while poster images start loading.
 */
const rebuildCards = async (): Promise<void> => {
  const current = catalog.value
  const generation = ++cardsGeneration
  cardsReady.value = false
  if (current === null) {
    cards.value = []
    return
  }
  const reviewed = await reviewRotationsAsync(current)
  if (generation !== cardsGeneration || catalog.value !== current) return
  const rows = buildSeriesPosterRows({
    tours: tours.tours,
    performances: current.performances,
    showCounts: showCountsByPerformance(current, reviewed),
    setlistIds: setlistPerformanceIds(current),
    statuses: current.performanceStatus,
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
  cards.value = seriesPosterCards(scoped)
  cardsReady.value = true
}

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

watch(
  [catalog, locale, scopedSeriesId, scopedPlace],
  () => {
    void rebuildCards()
  },
  { immediate: true },
)

/** Opens the dialog for one clicked poster, remembering its slot for the morph. */
const openModal = (pick: PosterWallPick): void => {
  if (selection.value) return
  selection.value = pick
  // Freeze the row immediately, but keep painting the slot until the dialog image is ready.
  slotReleased.value = true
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

/** Canvas wall, used to control assembly and the portrait camera. */
const wallView = ref<{ playAssembly: () => Promise<boolean>; exitAssembly: () => void; resetCamera: () => void } | null>(null)
/** True while the wall is assembling or showing the portrait. */
const assemblyActive = ref(false)
const assemblyReady = ref(false)
/** True while the assembly plan is being prepared after the play press. */
const assemblyBusy = ref(false)

/** Starts the assembly animation, or returns from it to the scrolling wall. */
const toggleAssembly = async (): Promise<void> => {
  const wall = wallView.value
  if (selection.value || wall === null || assemblyBusy.value) return
  if (assemblyActive.value) {
    wall.exitAssembly()
    assemblyActive.value = false
    return
  }
  if (!assemblyReady.value) return
  assemblyBusy.value = true
  try {
    assemblyActive.value = await wall.playAssembly()
  } finally {
    assemblyBusy.value = false
  }
}

/** Page zoom for the whole wall, clamped into the configured bounds. */
const zoom = ref(1)
/** The whole portrait can fit below the normal wall's minimum scale. */
const portraitFit = ref<number | null>(null)
const playing = computed(() => assemblyBusy.value || (assemblyActive.value && portraitFit.value === null))
const minZoom = computed(() => portraitFit.value ?? POSTER_WALL_CONFIG.zoomMin)

/** Keep the exact fit scale so the page never zooms the camera back in after reset. */
const setZoom = (value: number): void => {
  zoom.value = portraitFit.value === null
    ? clampPosterWallZoom(value)
    : Math.max(portraitFit.value, Math.min(POSTER_WALL_CONFIG.zoomMax, value))
}

/** Applies one zoom step (from the buttons, the keyboard, or a pinch). */
const applyZoom = (delta: number): void => {
  // Four decimals instead of whole percent: a pinch emits small, continuous
  // deltas, and rounding each step to 0.01 would stall a slow pinch.
  setZoom(Number((zoom.value + delta).toFixed(4)))
}

/** Restores the wall to 100% (icon-only control, no text label). */
const resetZoom = (): void => {
  zoom.value = 1
}

/** Follows the visitor's theme choice, defaulting to the system preference. */
const colorMode = useColorMode()

/** Whether the dark theme is painted right now; drives the appearance switch. */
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
  if (selection.value) return
  barVisible.value = true
  restartIdleTimer()
}

// Give the newly available play action a full idle interval, even after a slow load.
watch(assemblyReady, (ready) => {
  if (ready && !playing.value && !assemblyActive.value) noteActivity()
})

watch(playing, (active) => {
  if (active) collapseBar()
  else noteActivity()
})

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
  if (selection.value) return
  noteActivity()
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
    if (portraitFit.value !== null) wallView.value?.resetCamera()
    else resetZoom()
  }
}

if (import.meta.client) void load()

onMounted(() => {
  void load()
  if (typeof window === 'undefined') return
  reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncReducedMotion()
  reducedMotionMql.addEventListener('change', syncReducedMotion)
  window.addEventListener('pointermove', noteActivity, { passive: true })
  window.addEventListener('wheel', noteActivity, { passive: true })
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
  window.removeEventListener('wheel', noteActivity)
  window.removeEventListener('pointerdown', noteActivity)
  window.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('keydown', onKeyDown)
})

// The dialog teleports to body. Keep the wall inert through its return animation.
watch(selection, (pick) => {
  if (pick) {
    collapseBar()
    barVisible.value = false
  } else noteActivity()
})

useHead({
  title: computed(() => wallTitle.value),
  meta: [{ name: 'robots', content: 'noindex' }],
})
</script>

<template>
  <div class="wall-page" :inert="selection !== null">
    <SeriesPosterWall
      ref="wallView"
      class="wall-page__wall"
      fullscreen
      :tours="cards"
      :placeholders="placeholders"
      :zoom="zoom"
      :reduced-motion="reducedMotion"
      :lifted-key="liftedKey"
      :paused-row="pausedRow"
      @select="openModal"
      @zoom="setZoom"
      @assembly-ready="assemblyReady = $event"
      @portrait-fit="portraitFit = $event"
    />

    <div
      v-if="!playing"
      ref="barRef"
      class="wall-page__controls"
      :class="{ 'wall-page__controls--hidden': !barVisible || selection !== null }"
      @focusin="noteActivity"
    >
      <div class="wall-page__bar">
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          class="wall-page__toggle"
          :icon="barExpanded ? 'i-lucide-x' : 'i-lucide-menu'"
          :aria-label="barExpanded ? t('series.wallMenuClose') : t('series.wallMenu')"
          :aria-expanded="barExpanded"
          @click="toggleBar"
        />
        <div v-if="barExpanded" class="wall-page__menu">
          <UButton
            :to="backHref"
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-arrow-left"
            :label="t('series.wallBack')"
            @click="noteActivity"
          />
          <span class="wall-page__divider" aria-hidden="true" />
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-minus"
            :label="t('series.wallZoomOut')"
            :disabled="zoom <= minZoom"
            @click="applyZoom(-POSTER_WALL_CONFIG.zoomStep)"
          />
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-focus"
            :label="t('series.wallZoomReset')"
            @click="resetZoom"
          />
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-plus"
            :label="t('series.wallZoomIn')"
            :disabled="zoom >= POSTER_WALL_CONFIG.zoomMax"
            @click="applyZoom(POSTER_WALL_CONFIG.zoomStep)"
          />
          <span class="wall-page__divider" aria-hidden="true" />
          <USwitch
            :model-value="isDark"
            checked-icon="i-tabler:moon-filled"
            unchecked-icon="i-tabler:sun-filled"
            :aria-label="t('nav.appearance')"
            size="sm"
            class="px-2.5 py-2"
            @update:model-value="setDark"
          />
        </div>
      </div>
      <UButton
        v-if="assemblyActive || assemblyReady"
        color="neutral"
        variant="ghost"
        size="sm"
        class="wall-page__assembly"
        :class="{ 'wall-page__assembly--play': !assemblyActive }"
        :icon="assemblyActive ? 'i-lucide-undo-2' : 'i-tabler:player-play-filled'"
        :label="assemblyActive ? undefined : 'MIKU!'"
        :aria-label="assemblyActive ? t('series.wallAssemblyBack') : `MIKU! ${t('series.wallAssemblyPlay')}`"
        :loading="assemblyBusy"
        @click="toggleAssembly"
      />
      <UTooltip v-if="portraitFit !== null" :text="t('series.wallCameraReset')">
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          class="wall-page__reset-camera"
          icon="i-lucide-scan"
          :aria-label="t('series.wallCameraReset')"
          @click="wallView?.resetCamera()"
        />
      </UTooltip>
    </div>

    <p v-if="error" class="wall-page__status">{{ error }}</p>
    <p v-else-if="catalog && cardsReady && cards.length === 0" class="wall-page__status">
      {{ t('series.emptyTours') }}
    </p>

    <SeriesTourModal
      :open="modalOpen"
      :tour="modalTour"
      :source-rect="selection?.rect ?? null"
      :source-radius="selection?.radius ?? null"
      :reduced-motion="reducedMotion"
      @close="closeModal"
      @lift="slotReleased = false"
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

.wall-page__controls {
  position: fixed;
  bottom: max(0.75rem, env(safe-area-inset-bottom));
  left: max(0.75rem, env(safe-area-inset-left));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: calc(100vw - 1.5rem);
  opacity: 1;
  transition: opacity 260ms var(--ease-out, ease-out);
}

.wall-page__assembly {
  animation: wall-bar-item 260ms var(--ease-out, ease-out);
}

.wall-page__bar {
  position: relative;
}

.wall-page__toggle,
.wall-page__assembly,
.wall-page__reset-camera {
  flex: none;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border-radius: 999px;
  color: var(--ui-text-highlighted);
  background: color-mix(in oklab, var(--ui-bg) 90%, transparent);
  backdrop-filter: blur(10px);
  box-shadow: 0 3px 12px rgb(0 0 0 / 22%);
}

.wall-page__assembly--play {
  width: auto;
  padding-inline: 1.125rem;
  gap: 0.375rem;
  background: var(--color-miku-400);
  color: var(--color-miku-950);
  font-size: 1rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  border: 1px solid var(--color-miku-100);
}

@media (hover: hover) {
  .wall-page__toggle:hover,
  .wall-page__assembly:hover,
  .wall-page__reset-camera:hover {
    background: var(--ui-bg);
  }

  .wall-page__assembly--play:hover {
    background: var(--color-miku-300);
  }
}

.wall-page__assembly--play:active {
  background: var(--color-miku-500);
}

.wall-page__menu {
  position: absolute;
  bottom: calc(100% + 0.5rem);
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  width: max-content;
  max-width: calc(100vw - 1.5rem);
  max-height: calc(100dvh - 5rem - env(safe-area-inset-top) - env(safe-area-inset-bottom));
  overflow-y: auto;
  padding: 0.375rem;
  border-radius: 1rem;
  background: var(--ui-bg);
  box-shadow: 0 6px 20px color-mix(in oklab, black 24%, transparent);
  animation: wall-bar-item 180ms var(--ease-out) both;
}

.wall-page__menu > * {
  flex-shrink: 0;
  justify-content: flex-start;
}

/* Fully hidden after the idle timeout; any activity brings it back. */
.wall-page__controls--hidden {
  opacity: 0;
  pointer-events: none;
}

@keyframes wall-bar-item {
  from {
    opacity: 0;
  }
}

.wall-page__divider {
  height: 1px;
  margin: 0.25rem 0.5rem;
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
  .wall-page__controls {
    transition: none;
  }

  .wall-page__assembly,
  .wall-page__menu {
    animation: none;
  }
}
</style>
