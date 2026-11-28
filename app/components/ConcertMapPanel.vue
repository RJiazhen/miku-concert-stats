<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocale } from '~/composables/useLocale.ts'
import { usePlaceNames } from '~/composables/usePlaceNames.ts'
import {
  projectEquirectangular,
  type ConcertMapMarker,
} from '~~/shared/concert-map.ts'

const props = defineProps<{
  markers: ConcertMapMarker[]
}>()

const { t, locale } = useLocale()
const { localizePlace } = usePlaceNames()

/** SVG viewBox size for the equirectangular stage. */
const MAP_WIDTH = 960
const MAP_HEIGHT = 480

/** Currently highlighted stop (timeline ↔ map). */
const selectedId = ref<number | null>(null)

/** Keep selection on the newest marker when the list changes. */
const syncSelection = (): void => {
  if (props.markers.length === 0) {
    selectedId.value = null
    return
  }
  if (selectedId.value !== null && props.markers.some((row) => row.id === selectedId.value)) return
  selectedId.value = props.markers[0]?.id ?? null
}
watch(() => props.markers, syncSelection, { immediate: true })

/** Selects a stop from the timeline or a map pin. */
const selectStop = (id: number): void => {
  selectedId.value = id
}

/** Projected pin positions with label text. */
const pins = computed(() =>
  props.markers.map((marker) => {
    const point = projectEquirectangular(marker.lat, marker.lng, MAP_WIDTH, MAP_HEIGHT)
    return {
      ...marker,
      x: point.x,
      y: point.y,
      label: localizePlace(marker.city),
      selected: marker.id === selectedId.value,
    }
  }),
)

/** Date line for a marker (range when end differs). */
const dateLabel = (marker: ConcertMapMarker): string => {
  if (marker.endDate && marker.endDate !== marker.startDate) {
    return `${marker.startDate} – ${marker.endDate}`
  }
  return marker.startDate
}

/** Localized venue when present. */
const venueOf = (marker: ConcertMapMarker): string | null =>
  marker.venue ? localizePlace(marker.venue) : null

/** Forces locale reactivity for place labels. */
const localeToken = computed(() => locale.value)
</script>

<template>
  <div class="concert-map-panel grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]">
    <section class="map-stage" :aria-label="t('map.title')">
      <svg
        class="map-svg"
        :viewBox="`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`"
        role="img"
        :aria-label="t('map.markerCount', { n: markers.length })"
      >
        <defs>
          <radialGradient id="map-glow" cx="50%" cy="40%" r="65%">
            <stop offset="0%" stop-color="#39c5bb" stop-opacity="0.16" />
            <stop offset="55%" stop-color="#e12885" stop-opacity="0.06" />
            <stop offset="100%" stop-color="#05070d" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="100%" height="100%" fill="#070b14" />
        <rect width="100%" height="100%" fill="url(#map-glow)" />
        <!-- Equirectangular grid: city-level context only. -->
        <g class="map-grid" aria-hidden="true">
          <line
            v-for="i in 12"
            :key="`v-${i}`"
            :x1="(i * MAP_WIDTH) / 12"
            y1="0"
            :x2="(i * MAP_WIDTH) / 12"
            :y2="MAP_HEIGHT"
          />
          <line
            v-for="i in 6"
            :key="`h-${i}`"
            x1="0"
            :y1="(i * MAP_HEIGHT) / 6"
            :x2="MAP_WIDTH"
            :y2="(i * MAP_HEIGHT) / 6"
          />
          <line
            class="map-equator"
            x1="0"
            :y1="MAP_HEIGHT / 2"
            :x2="MAP_WIDTH"
            :y2="MAP_HEIGHT / 2"
          />
        </g>
        <g v-for="pin in pins" :key="`${pin.id}-${localeToken}`">
          <circle
            class="map-pin"
            :class="{ 'is-selected': pin.selected }"
            :cx="pin.x"
            :cy="pin.y"
            :r="pin.selected ? 7 : 4.5"
            role="button"
            tabindex="0"
            :aria-label="t('map.selectStop', { name: pin.name })"
            @click="selectStop(pin.id)"
            @keydown.enter.prevent="selectStop(pin.id)"
            @keydown.space.prevent="selectStop(pin.id)"
          />
          <text
            v-if="pin.selected"
            class="map-label"
            :x="pin.x"
            :y="pin.y - 14"
            text-anchor="middle"
          >
            {{ pin.label }}
          </text>
        </g>
      </svg>
      <p class="mt-2 text-xs text-muted">{{ t('map.attribution') }}</p>
    </section>

    <section class="timeline-rail" aria-labelledby="map-timeline-heading">
      <h2 id="map-timeline-heading" class="text-lg font-semibold tracking-tight text-highlighted">
        {{ t('map.timelineTitle') }}
      </h2>
      <ol class="mt-3 max-h-[28rem] space-y-1 overflow-y-auto pr-1">
        <li v-for="marker in markers" :key="marker.id">
          <button
            type="button"
            class="timeline-item"
            :class="{ 'is-selected': marker.id === selectedId }"
            :aria-pressed="marker.id === selectedId"
            @click="selectStop(marker.id)"
          >
            <span class="timeline-date tabular-nums">{{ dateLabel(marker) }}</span>
            <span class="timeline-name">{{ marker.name }}</span>
            <span class="timeline-meta">
              {{ localizePlace(marker.city) }}
              <template v-if="venueOf(marker)"> · {{ venueOf(marker) }}</template>
            </span>
          </button>
          <NuxtLink
            v-if="marker.id === selectedId"
            :to="marker.href"
            class="timeline-detail text-primary"
          >
            {{ t('map.viewDetails') }}
          </NuxtLink>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.map-stage {
  min-width: 0;
}

.map-svg {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 0.5rem;
  box-shadow: inset 0 0 0 1px color-mix(in oklab, #39c5bb 18%, transparent);
}

.map-grid line {
  stroke: color-mix(in oklab, #39c5bb 12%, transparent);
  stroke-width: 1;
}

.map-equator {
  stroke: color-mix(in oklab, #e12885 22%, transparent) !important;
  stroke-dasharray: 4 6;
}

.map-pin {
  fill: #39c5bb;
  stroke: #05070d;
  stroke-width: 1.5;
  cursor: pointer;
  outline: none;
  transition: r 160ms ease, fill 160ms ease;
}

.map-pin.is-selected {
  fill: #e12885;
}

.map-label {
  fill: color-mix(in oklab, #fff 90%, #39c5bb);
  font-size: 11px;
  font-weight: 600;
  paint-order: stroke;
  stroke: #05070d;
  stroke-width: 3px;
  pointer-events: none;
}

.timeline-item {
  display: grid;
  width: 100%;
  gap: 0.15rem;
  padding: 0.65rem 0.75rem;
  text-align: left;
  border-radius: 0.5rem;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.timeline-item:hover {
  background: color-mix(in oklab, var(--color-miku-400) 8%, transparent);
}

.timeline-item.is-selected {
  border-color: color-mix(in oklab, #e12885 45%, transparent);
  background: color-mix(in oklab, #e12885 10%, transparent);
}

.timeline-date {
  font-size: 0.75rem;
  color: var(--color-neutral-500);
}

:global(.dark) .timeline-date {
  color: var(--color-neutral-400);
}

.timeline-name {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ui-text-highlighted, inherit);
}

.timeline-meta {
  font-size: 0.75rem;
  color: var(--color-neutral-500);
}

.timeline-detail {
  display: inline-block;
  margin: 0.15rem 0 0.5rem 0.75rem;
  font-size: 0.8rem;
  text-decoration: underline;
}

@media (prefers-reduced-motion: reduce) {
  .map-pin {
    transition: none;
  }
}
</style>
