<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useElementWidth } from '~/composables/useElementWidth.ts'
import { useLocale } from '~/composables/useLocale.ts'

export type TourTimelineStop = {
  performanceId: number
  /** Localized city (or fallback) shown on the node. */
  cityLabel: string
  /** Compact date label (prefer short `M/D`). */
  dates: string
  /** Full date label shown in hover details. */
  detailDates: string
  /** Venue name shown in the hover detail panel. */
  venue: string | null
  showCount: number
  hasSetlist: boolean
  /** Soft status marker when cancelled / postponed / upcoming. */
  status: 'cancelled' | 'postponed' | 'upcoming' | null
}

const props = defineProps<{
  stops: readonly TourTimelineStop[]
  modelValue: string
  /**
   * Performance ids that share the active setlist programme — every matching
   * node is highlighted when the city tabs switch programmes.
   */
  activePerformanceIds?: readonly number[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { t } = useLocale()

/** Ids in the active programme, for O(1) highlight checks. */
const activeIdSet = computed(() => {
  const ids = props.activePerformanceIds
  if (ids !== undefined && ids.length > 0) return new Set(ids)
  const selected = Number(props.modelValue)
  return Number.isFinite(selected) ? new Set([selected]) : new Set<number>()
})

/** Whether this stop belongs to the active setlist programme. */
const isProgrammeStop = (performanceId: number): boolean => activeIdSet.value.has(performanceId)

/**
 * Discrete section-width tiers → column count (before the stop-count cap).
 * Wider tiers step up in jumps so the row count does not flicker on every pixel.
 */
const COLUMN_WIDTH_TIERS: readonly { minWidth: number; columns: number }[] = [
  { minWidth: 0, columns: 2 },
  { minWidth: 320, columns: 3 },
  { minWidth: 440, columns: 4 },
  { minWidth: 560, columns: 5 },
]

const { widthAnchor, elementWidth } = useElementWidth()

/**
 * `md` and up: left-align with the title. Below that: center the snake.
 * Defaults to center for SSR / first paint on narrow screens.
 */
const alignStart = ref(false)

/** `md` media query; set on mount so SSR stays center-aligned. */
let alignMedia: MediaQueryList | null = null

/** Syncs `alignStart` with the Tailwind `md` breakpoint. */
const syncAlignStart = (): void => {
  alignStart.value = alignMedia?.matches ?? false
}

onMounted(() => {
  alignMedia = window.matchMedia('(min-width: 768px)')
  syncAlignStart()
  alignMedia.addEventListener('change', syncAlignStart)
})

onUnmounted(() => {
  alignMedia?.removeEventListener('change', syncAlignStart)
  alignMedia = null
})

/**
 * Picks the column tier for a measured section width (SSR / pre-measure → 3).
 */
const columnsForWidth = (width: number): number => {
  if (width <= 0) return 3
  let columns = COLUMN_WIDTH_TIERS[0]!.columns
  for (const tier of COLUMN_WIDTH_TIERS) {
    if (width < tier.minWidth) break
    columns = tier.columns
  }
  return columns
}

/**
 * Stable column count from the section’s width tier, capped by stop count.
 */
const columns = computed(() => {
  const count = props.stops.length
  if (count === 0) return 1
  return Math.min(count, columnsForWidth(elementWidth.value))
})

/** Stop plus its 1-based tour order. */
type OrderedStop = TourTimelineStop & { order: number }

/** One gapped stroke between adjacent stop centers. */
type RailSegment = {
  style: Record<string, string>
}

/** One snake row with layout metadata for rails and U-turns. */
type SnakeRow = {
  stops: OrderedStop[]
  reversed: boolean
  /** Gapped horizontal strokes between this row’s nodes. */
  segments: RailSegment[]
  /** Column index (0 = left) for the U-turn into the next row. */
  turnCol: number | null
}

/**
 * Builds serpentine rows, order indexes, gapped rail segments, and turn stubs
 * (odd rows run right→left). Horizontal and vertical strokes both stop short
 * of the numbered dots — one connector language.
 */
const rows = computed((): SnakeRow[] => {
  const cols = columns.value
  const total = props.stops.length
  const result: SnakeRow[] = []
  for (let index = 0; index < total; index += cols) {
    const chunk = props.stops.slice(index, index + cols).map((stop, offset) => ({
      ...stop,
      order: index + offset + 1,
    }))
    const reversed = result.length % 2 === 1
    const count = chunk.length
    const cell = 100 / cols
    /** Visual column for chunk slot `slot` (RTL packs incomplete rows to the right). */
    const colOf = (slot: number): number => (reversed ? cols - 1 - slot : slot)
    const segments: RailSegment[] = []
    for (let slot = 0; slot < count - 1; slot += 1) {
      const leftCol = Math.min(colOf(slot), colOf(slot + 1))
      // Narrow: rails through cell centers. Wide: rails through left-aligned dots.
      const railStart = alignStart.value
        ? `calc(${leftCol * cell}% + var(--tour-snake-dot-x) + var(--tour-snake-rail-inset))`
        : `calc(${(leftCol + 0.5) * cell}% + var(--tour-snake-rail-inset))`
      segments.push({
        style: {
          left: railStart,
          width: `calc(${cell}% - (2 * var(--tour-snake-rail-inset)))`,
        },
      })
    }
    const isLastRow = index + cols >= total
    const turnCol = isLastRow || count === 0 ? null : colOf(count - 1)
    result.push({ stops: chunk, reversed, segments, turnCol })
  }
  return result
})

/** Selects one stop node. */
const selectStop = (performanceId: number): void => {
  emit('update:modelValue', String(performanceId))
}

/** Accessible label including stop order, dates, and venue. */
const stopAriaLabel = (stop: OrderedStop): string =>
  [`${stop.order}. ${stop.cityLabel}`, stop.detailDates, stop.venue?.trim() || null]
    .filter((part): part is string => part !== null && part !== '')
    .join(', ')

/** Localized status label for the hover panel, when the stop has one. */
const statusLabelOf = (status: TourTimelineStop['status']): string | null => {
  if (status === 'cancelled') return t('show.cancelled')
  if (status === 'postponed') return t('show.postponed')
  if (status === 'upcoming') return t('show.upcoming')
  return null
}
</script>

<template>
  <!-- Fills the parent section; column count tracks measured width. -->
  <div
    ref="widthAnchor"
    class="tour-snake flex w-full flex-col gap-y-[var(--tour-snake-row-gap,1.25rem)]"
    :class="alignStart ? 'tour-snake--start' : 'tour-snake--center'"
    role="list"
  >
    <div
      v-for="(row, rowIndex) in rows"
      :key="rowIndex"
      class="tour-snake-row relative grid w-full items-start"
      :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }"
    >
      <!--
        Overlays must pin to the single row track; otherwise grid auto-placement
        treats them as items and staircases reverse-order stops onto new rows.
      -->
      <div
        v-for="(segment, segmentIndex) in row.segments"
        :key="`rail-${segmentIndex}`"
        class="tour-snake-rail-track pointer-events-none absolute top-[11px] h-0.5"
        :style="{ ...segment.style, gridColumn: '1 / -1', gridRow: '1' }"
        aria-hidden="true"
      />

      <!-- U-turn stub: same gap-before-dot language as the horizontal segments. -->
      <div
        v-if="row.turnCol !== null"
        class="tour-snake-turn pointer-events-none absolute"
        :style="{
          left: `${(row.turnCol * 100) / columns}%`,
          width: `${100 / columns}%`,
          gridColumn: '1 / -1',
          gridRow: '1',
        }"
        aria-hidden="true"
      />

      <!--
        Equal grid tracks avoid flex pe-2 skew. Explicit gridRow keeps every
        stop on one line when RTL columns are assigned high→low.
      -->
      <button
        v-for="(stop, slot) in row.stops"
        :key="stop.performanceId"
        type="button"
        role="listitem"
        class="tour-snake-node relative z-[1] flex min-w-0 rounded-md py-1 transition-colors"
        :class="[
          alignStart ? 'items-start justify-start pe-2 text-start' : 'items-center justify-center px-1 text-center',
          isProgrammeStop(stop.performanceId) ? 'text-primary' : 'text-muted',
        ]"
        :style="{
          gridColumn: row.reversed ? columns - slot : slot + 1,
          gridRow: 1,
        }"
        :aria-label="stopAriaLabel(stop)"
        :aria-current="String(stop.performanceId) === modelValue ? 'true' : undefined"
        @click="selectStop(stop.performanceId)"
      >
        <!--
          Hover target is only the compact node content, not the full grid cell
          (so the rail between stops does not open the detail panel).
        -->
        <span
          class="tour-snake-node-hit group relative inline-flex max-w-full flex-col gap-1"
          :class="[
            alignStart ? 'items-start' : 'items-center',
            isProgrammeStop(stop.performanceId) ? '' : 'hover:text-highlighted',
          ]"
        >
          <span
            class="tour-snake-dot flex size-5 shrink-0 items-center justify-center rounded-full border-2 text-[0.625rem] font-semibold leading-none tabular-nums transition-colors"
            :class="
              isProgrammeStop(stop.performanceId)
                ? 'border-primary bg-primary text-inverted'
                : stop.status === 'cancelled'
                  ? 'border-error text-error'
                  : 'border-muted bg-default text-muted group-hover:border-primary group-hover:text-primary'
            "
          >
            {{ stop.order }}
          </span>
          <span class="max-w-full truncate text-xs font-medium leading-tight text-highlighted">
            {{ stop.cityLabel }}
          </span>
          <span class="truncate text-[0.65rem] leading-tight text-muted tabular-nums">
            {{ stop.dates }}
          </span>

          <span
            class="tour-snake-detail pointer-events-none absolute bottom-[calc(100%+0.35rem)] z-20 w-max max-w-52 rounded-md border border-default bg-elevated px-2.5 py-1.5 text-start text-xs leading-snug shadow-sm opacity-0 transition-opacity duration-100 group-hover:opacity-100"
            :class="alignStart ? 'start-0' : 'left-1/2 -translate-x-1/2'"
            aria-hidden="true"
          >
            <span class="block font-medium text-highlighted">{{ stop.cityLabel }}</span>
            <span class="mt-0.5 block tabular-nums text-muted">{{ stop.detailDates }}</span>
            <span v-if="stop.venue?.trim()" class="mt-0.5 block text-highlighted">{{ stop.venue }}</span>
            <span class="mt-0.5 block text-muted">{{ t('tour.timelineShowCount', { n: stop.showCount }) }}</span>
            <span v-if="!stop.hasSetlist" class="mt-0.5 block text-muted">{{ t('tour.timelineNoSetlist') }}</span>
            <span v-if="statusLabelOf(stop.status)" class="mt-0.5 block text-muted">{{ statusLabelOf(stop.status) }}</span>
          </span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/*
 * Theme utilities like `bg-muted-foreground` are not defined here and compile
 * to transparent. Horizontal and vertical strokes share one gapped style.
 */
.tour-snake {
  /* Half of size-5 dot — left-aligned nodes share the title’s left edge. */
  --tour-snake-dot-x: 0.625rem;
  --tour-snake-rail-inset: 0.85rem;
  --tour-snake-rail: color-mix(in oklab, var(--ui-text-muted, #9ca3af) 70%, transparent);
}

.tour-snake-rail-track {
  background-color: var(--tour-snake-rail);
}

.tour-snake-turn {
  /* Start below the current dot; end above the next row’s dot. */
  top: calc(11px + var(--tour-snake-rail-inset));
  height: calc(
    100% + var(--tour-snake-row-gap, 1.25rem) - (2 * var(--tour-snake-rail-inset))
  );
}

.tour-snake-turn::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background-color: var(--tour-snake-rail);
  border-radius: 1px;
}

.tour-snake--center .tour-snake-turn::before {
  left: 50%;
}

.tour-snake--start .tour-snake-turn::before {
  left: var(--tour-snake-dot-x);
}

/* Keep the hover panel above neighboring nodes / rails. */
.tour-snake-node-hit:hover,
.tour-snake-node:focus-visible .tour-snake-node-hit {
  z-index: 5;
}

/* Keyboard focus still reveals details even though hover is hit-target only. */
.tour-snake-node:focus-visible .tour-snake-detail {
  opacity: 1;
}
</style>
