<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SeriesPosterCard } from '~~/shared/series-poster-rows.ts'

const props = defineProps<{
  tours: readonly SeriesPosterCard[]
}>()

const emit = defineEmits<{
  /** Desktop/list click → navigate to tour detail (parent handles routing). */
  open: [tourId: string]
}>()

const listRef = ref<HTMLElement | null>(null)
/** Row opened by a tap on a touch screen (`null` = all rows closed). */
const tappedId = ref<string | null>(null)
/** Row opened under the pointer; fine pointers only. */
const hoveredId = ref<string | null>(null)
/** Row opened by keyboard focus; fine pointers only. */
const focusedId = ref<string | null>(null)
const isCoarse = ref(false)

/** Distance kept between a revealed row and the viewport edge, in pixels. */
const REVEAL_MARGIN = 12
/**
 * Delay before the final reveal read, in ms: slightly longer than the row's open
 * transition (220 ms), because until it ends the row is still growing.
 */
const REVEAL_SETTLE_DELAY = 260
/** Bumped on every tap, so a stale delayed reveal cannot move a later row. */
let revealToken = 0

/** The coarse-pointer query, kept so its listener can be removed on unmount. */
let coarseQuery: MediaQueryList | null = null

/** Finds the row element of a tour id inside this list. */
const rowElement = (id: string): HTMLElement | null => {
  const root = listRef.value
  if (root === null) return null
  for (const child of root.querySelectorAll<HTMLElement>('[data-tour-id]')) {
    if (child.dataset.tourId === id) return child
  }
  return null
}

/**
 * Reads a row's live position and scrolls the smallest amount that shows it whole.
 *
 * `behavior: 'instant'` is required: the page sets `scroll-behavior: smooth`, so
 * a plain `scrollBy` would animate and a second read could restart that animation
 * instead of landing the row.
 */
const revealStep = (id: string): void => {
  const row = rowElement(id)
  if (row === null) return
  const rect = row.getBoundingClientRect()
  const overflowBottom = rect.bottom - (window.innerHeight - REVEAL_MARGIN)
  const overflowTop = REVEAL_MARGIN - rect.top
  const delta = overflowTop > 0 ? -overflowTop : overflowBottom > 0 ? overflowBottom : 0
  if (delta !== 0 && typeof window.scrollBy === 'function') {
    window.scrollBy({ top: delta, behavior: 'instant' })
  }
}

/**
 * Scrolls the page just enough to keep a row that just opened whole.
 *
 * Opening a row grows it and collapses the previous one, and both move the rows
 * by the difference; this measures the live layout, so the enlarged poster, the
 * name, and the extra facts never land half outside the viewport. When the row
 * cannot fit at all its top wins, so the poster stays in view instead of pulling
 * the reader further down. It reads twice: once right away, for the rows that
 * already moved, and once after the row has finished growing — a single early
 * read measured the collapsed height and left the grown row hanging past the
 * bottom. A newer tap cancels the late read, so it cannot move another row.
 */
const revealRow = (id: string): void => {
  revealToken += 1
  const token = revealToken
  void nextTick(() => {
    requestAnimationFrame(() => {
      revealStep(id)
      window.setTimeout(() => {
        if (token !== revealToken || tappedId.value !== id) return
        revealStep(id)
      }, REVEAL_SETTLE_DELAY)
    })
  })
}

/**
 * Handles a click on a row.
 *
 * A fine pointer keeps its hover expansion, so the whole row opens the tour. A
 * touch screen has no hover, so the row is tapped instead: the text grows the
 * row in place, the poster still goes straight to the tour while that row is
 * closed, and once the row is open the whole row opens the tour.
 */
const onHit = (tour: SeriesPosterCard, event: MouseEvent): void => {
  if (!isCoarse.value) {
    emit('open', tour.id)
    return
  }
  if (tappedId.value === tour.id) {
    emit('open', tour.id)
    return
  }
  const target = event.target
  const onPoster = target instanceof Element && target.closest('.poster-list__thumb') !== null
  if (onPoster) {
    emit('open', tour.id)
    return
  }
  tappedId.value = tour.id
  revealRow(tour.id)
}

/** Whether a row shows the enlarged poster and its extra facts. */
const isExpanded = (id: string): boolean => {
  if (isCoarse.value) return tappedId.value === id
  return hoveredId.value === id || focusedId.value === id
}

/** Whether a row holds landscape art, so it can grow instead of letterboxing. */
const isLandscape = (tour: SeriesPosterCard): boolean =>
  (tour.posterAspect ?? 0) >= 1

/** Opens a row under the pointer; touch rows open by tap instead. */
const onEnter = (tourId: string): void => {
  if (isCoarse.value) return
  hoveredId.value = tourId
}

/** Closes the row the pointer left. */
const onLeave = (): void => {
  hoveredId.value = null
}

/**
 * Opens a row reached with the keyboard.
 *
 * Touch rows open by tap instead, so a stray focus (for example the browser
 * focusing the tapped button before navigation) does not open another row.
 */
const onFocus = (tourId: string): void => {
  if (isCoarse.value) return
  focusedId.value = tourId
}

/**
 * Detects a coarse pointer (touch): there the rows open by tap, while a fine
 * pointer keeps opening them under the cursor and on keyboard focus.
 */
const detectPointer = (): void => {
  isCoarse.value = window.matchMedia('(pointer: coarse)').matches
  tappedId.value = null
  if (isCoarse.value) {
    hoveredId.value = null
    focusedId.value = null
  }
}

/** Drops an open row that the new tour list no longer contains. */
watch(
  () => props.tours,
  (rows) => {
    const exists = (id: string | null): boolean => rows.some((row) => row.id === id)
    if (tappedId.value !== null && !exists(tappedId.value)) tappedId.value = null
    if (hoveredId.value !== null && !exists(hoveredId.value)) hoveredId.value = null
    if (focusedId.value !== null && !exists(focusedId.value)) focusedId.value = null
  },
)

onMounted(() => {
  coarseQuery = window.matchMedia('(pointer: coarse)')
  coarseQuery.addEventListener('change', detectPointer)
  detectPointer()
})

onBeforeUnmount(() => {
  coarseQuery?.removeEventListener('change', detectPointer)
  coarseQuery = null
})

const empty = computed(() => props.tours.length === 0)
</script>

<template>
  <div v-if="empty" class="rounded-lg border border-default/40 px-4 py-10 text-center text-sm text-muted">
    {{ $t('series.emptyTours') }}
  </div>
  <div
    v-else
    ref="listRef"
    class="poster-list"
    role="list"
  >
    <article
      v-for="tour in tours"
      :key="tour.id"
      role="listitem"
      class="poster-list__row"
      :class="{
        'poster-list__row--expanded': isExpanded(tour.id),
        'poster-list__row--landscape': isLandscape(tour),
      }"
      :style="{ '--poster-aspect': String(tour.posterAspect ?? 0.75) }"
      :data-tour-id="tour.id"
      @mouseenter="onEnter(tour.id)"
      @mouseleave="onLeave"
      @focusin="onFocus(tour.id)"
    >
      <button
        type="button"
        class="poster-list__hit"
        :aria-expanded="isExpanded(tour.id)"
        @click="onHit(tour, $event)"
      >
        <div class="poster-list__thumb" aria-hidden="true">
          <TourPosterImage
            :src="tour.posterSrc"
            :alt="tour.posterAlt"
            :name="tour.label"
            :subtitle="tour.seriesLabel"
            :placeholder-label="$t('series.posterPlaceholder', { name: tour.label })"
            compact
            image-class="poster-list__img"
            placeholder-class="poster-list__img"
          />
        </div>
        <div class="poster-list__body min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="truncate text-base font-semibold text-highlighted">{{ tour.label }}</h3>
            <UBadge
              v-if="tour.cancelled"
              color="error"
              variant="subtle"
              size="sm"
            >
              {{ $t('common.dateCancelled') }}
            </UBadge>
            <UBadge
              v-if="!tour.hasSetlist"
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ $t('series.noSetlist') }}
            </UBadge>
          </div>
          <p class="mt-0.5 truncate text-xs text-muted">
            <span class="tabular-nums">{{ tour.dates }}</span>
            <span v-if="tour.seriesLabel"> · {{ tour.seriesLabel }}</span>
          </p>
          <!--
            Always rendered so the extra facts can grow into place: `v-if` would
            insert the block at full height and the row would jump instead of
            easing open. The wrapper animates its grid row from `0fr` to `1fr`.
          -->
          <div
            class="poster-list__expand"
            :class="{ 'poster-list__expand--open': isExpanded(tour.id) }"
            :aria-hidden="isExpanded(tour.id) ? undefined : 'true'"
          >
            <div class="poster-list__expand-inner">
              <p class="text-sm text-muted">
                <span v-if="tour.locations !== '—'">{{ tour.locations }}</span>
                <span>{{ $t('series.showCountLine', { n: tour.shows }) }}</span>
              </p>
            </div>
          </div>
        </div>
      </button>
    </article>
  </div>
</template>

<style scoped>
.poster-list {
  display: flex;
  flex-direction: column;
  /* Tight row gap: the rows are content-driven now, so a large gap between them
     is what made short (landscape) rows look empty above and below. */
  gap: 0.125rem;
}

.poster-list__row {
  border-radius: 0.65rem;
}

/* No backing board behind the row: the expanded row only reveals the extra
   facts, it never paints a panel behind the poster and text. */
.poster-list__hit {
  display: grid;
  grid-template-columns: 3.25rem minmax(0, 1fr);
  gap: 0.85rem;
  width: 100%;
  padding: 0.65rem 0.75rem;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: var(--site-link-cursor, pointer);
  border-radius: inherit;
  /* The expanded row widens the poster column and its vertical padding; ease
     both so the row grows into place instead of snapping. The expand facts
     below animate their own height in step with these. */
  transition:
    grid-template-columns 220ms var(--ease-out),
    padding 220ms var(--ease-out);
}

.poster-list__row--expanded .poster-list__hit {
  grid-template-columns: 7.5rem minmax(0, 1fr);
  padding-block: 0.9rem;
}

/*
 * Landscape art gets a wider column once the row expands, and a slot that
 * stretches to the row's full height instead of the portrait 3:4 box. The
 * poster then fills that height, so an expanded landscape row has no large
 * empty band under the artwork.
 */
.poster-list__row--expanded.poster-list__row--landscape .poster-list__hit {
  grid-template-columns: 12rem minmax(0, 1fr);
}

.poster-list__row--expanded.poster-list__row--landscape .poster-list__thumb {
  align-self: stretch;
  aspect-ratio: auto;
  min-height: 5.5rem;
}

/*
 * Collapsed landscape rows: the slot now takes the poster's own (wide) aspect,
 * so the row is short and there is no empty band. A small top margin nudges the
 * artwork down to keep the row's visual weight centred; a margin (not padding)
 * moves it without shrinking the poster inside the slot. Vertical art and the
 * expanded row are untouched.
 */
.poster-list__row--landscape:not(.poster-list__row--expanded) .poster-list__thumb {
  margin-top: 0.25rem;
}

.poster-list__thumb {
  /*
   * The slot takes the poster's own aspect (`--poster-aspect`, set per row), so
   * the row's height comes from the artwork and the text instead of a fixed
   * portrait box. A landscape poster therefore no longer leaves a tall empty
   * band under it, and nothing is cropped (`object-fit: contain` below).
   */
  position: relative;
  align-self: start;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  aspect-ratio: var(--poster-aspect, 3 / 4);
  min-height: 2rem;
  /*
   * Thumbnail corners match the search-result poster row (`rounded-sm` = 4px),
   * all four corners, rather than the larger `--poster-radius` the wall and the
   * tour dialog use.
   */
  border-radius: 0.25rem;
  overflow: hidden;
  /* The expanded landscape row stretches this slot and drops its padding; ease
     those so the poster resizes with the row instead of jumping. */
  transition:
    min-height 220ms var(--ease-out),
    padding 220ms var(--ease-out);
}

.poster-list__img {
  display: block;
  width: 100%;
  height: 100%;
  /* Whole poster, never cropped. */
  object-fit: contain;
  /*
   * Pin the contained poster to the top of its slot. The slot is always 3:4, so
   * a landscape poster leaves empty space below it; centring that space pushed
   * the poster down and left a gap between its top edge and the tour name.
   */
  object-position: center top;
  /* Matches the slot above and the search-result poster row (`rounded-sm`). */
  border-radius: 0.25rem;
  /* Quick to settle back when the pointer leaves; the expanded state below
     eases the slight scale-up in more gently. */
  transition: transform 120ms var(--ease-out);
}

.poster-list__row--expanded .poster-list__img {
  transform: scale(1.02);
  transition-duration: 240ms;
}

/*
 * The extra facts open by animating a grid row from `0fr` to `1fr`, which is the
 * only way to ease an auto height in CSS. `overflow: hidden` on the inner box
 * clips the text while it unfolds, and the fade keeps it from looking squeezed.
 */
.poster-list__expand {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows 220ms var(--ease-out),
    opacity 160ms var(--ease-out);
}

.poster-list__expand--open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.poster-list__expand-inner {
  overflow: hidden;
  min-height: 0;
}

.poster-list__expand-inner > p {
  padding-top: 0.55rem;
}

@media (prefers-reduced-motion: reduce) {
  .poster-list__row,
  .poster-list__img,
  .poster-list__hit,
  .poster-list__expand,
  .poster-list__thumb {
    transition: none;
  }
}
</style>
