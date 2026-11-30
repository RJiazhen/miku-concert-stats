<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { SeriesPosterCard } from '~~/shared/series-poster-rows.ts'

const props = defineProps<{
  tours: readonly SeriesPosterCard[]
}>()

const emit = defineEmits<{
  /** Desktop/list click → navigate to tour detail (parent handles routing). */
  open: [tourId: string]
}>()

const listRef = ref<HTMLElement | null>(null)
const focusedId = ref<string | null>(null)
const hoveredId = ref<string | null>(null)
const isCoarse = ref(false)

/** Detects coarse pointer (touch) so mobile uses swipe-focused rows. */
const detectPointer = (): void => {
  isCoarse.value = window.matchMedia('(pointer: coarse)').matches
}

onMounted(() => {
  detectPointer()
  window.matchMedia('(pointer: coarse)').addEventListener('change', detectPointer)
})

/**
 * Keeps the focused row valid when the list changes, but never highlights a row
 * on its own: the list starts at the default row height until the visitor
 * hovers, focuses, or swipes.
 */
watch(
  () => props.tours,
  (rows) => {
    if (rows.length === 0) {
      focusedId.value = null
      return
    }
    if (focusedId.value !== null && !rows.some((row) => row.id === focusedId.value)) {
      focusedId.value = null
    }
  },
)

/** Whether a row should show the expanded poster + basic facts. */
const isExpanded = (id: string): boolean => {
  if (isCoarse.value) return focusedId.value === id
  return hoveredId.value === id || focusedId.value === id
}

/** Opens the tour detail page (list mode does not use the overlay). */
const onActivate = (tourId: string): void => {
  emit('open', tourId)
}

/** Tracks hover expand on fine pointers. */
const onEnter = (tourId: string): void => {
  if (isCoarse.value) return
  hoveredId.value = tourId
}

/** Clears hover expand. */
const onLeave = (): void => {
  hoveredId.value = null
}

/** Whether a row holds landscape art, so it can grow instead of letterboxing. */
const isLandscape = (tour: SeriesPosterCard): boolean =>
  (tour.posterAspect ?? 0) >= 1

/**
 * On mobile, syncs the focused row to whichever item is closest to the list
 * mid-line while the user swipes (Apple Watch list glanceability).
 */
const onScroll = (): void => {
  if (!isCoarse.value || listRef.value === null) return
  const root = listRef.value
  const mid = root.scrollTop + root.clientHeight / 2
  let bestId: string | null = null
  let bestDist = Infinity
  for (const child of root.querySelectorAll<HTMLElement>('[data-tour-id]')) {
    const id = child.dataset.tourId
    if (id === undefined) continue
    const center = child.offsetTop + child.offsetHeight / 2
    const dist = Math.abs(center - mid)
    if (dist < bestDist) {
      bestDist = dist
      bestId = id
    }
  }
  if (bestId !== null) focusedId.value = bestId
}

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
    :class="{ 'poster-list--coarse': isCoarse }"
    role="list"
    @scroll.passive="onScroll"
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
      @focusin="focusedId = tour.id"
    >
      <button
        type="button"
        class="poster-list__hit"
        :aria-expanded="isExpanded(tour.id)"
        @click="onActivate(tour.id)"
        @focus="focusedId = tour.id"
      >
        <div class="poster-list__thumb" aria-hidden="true">
          <img
            v-if="tour.posterSrc"
            :src="tour.posterSrc"
            alt=""
            class="poster-list__img"
            loading="lazy"
          >
          <span v-else class="poster-list__img poster-list__img--empty" />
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

.poster-list--coarse {
  max-height: min(70vh, 36rem);
  overflow-y: auto;
  scroll-snap-type: y mandatory;
  padding-block: 30%;
  -webkit-overflow-scrolling: touch;
}

.poster-list__row {
  scroll-snap-align: center;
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
  cursor: pointer;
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

.poster-list__img--empty {
  background: color-mix(in oklab, var(--ui-bg-elevated) 80%, var(--color-miku-600));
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
