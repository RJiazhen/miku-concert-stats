<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  carouselPosterObjectPosition,
  DEFAULT_CAROUSEL_Y_PERCENT,
  homepageBannerStageAspectRatio,
} from '~~/shared/homepage-carousel.ts'
import {
  fetchDevCarouselPosters,
  patchDevCarouselPosterY,
  type DevCarouselPosterRow,
} from '~/composables/useDevCarouselPosters.ts'

useHead({ title: 'Carousel poster Y offset (dev)' })

const posters = ref<DevCarouselPosterRow[]>([])
const filter = ref('')
const selectedKey = ref('')
const draftY = ref(DEFAULT_CAROUSEL_Y_PERCENT)
const pending = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const saveMessage = ref<string | null>(null)

/**
 * Preview width÷height. Defaults to the homepage banner stage; can grow taller
 * toward the selected poster’s natural aspect (full-bleed height, no L/R crop).
 */
const previewAspect = ref(homepageBannerStageAspectRatio(1280))
/** Homepage banner aspect for the current viewport (shortest preview / carousel crop). */
const homepageAspect = ref(homepageBannerStageAspectRatio(1280))
/** Selected poster natural width÷height; null until the image loads. */
const posterAspect = ref<number | null>(null)
const previewStageEl = ref<HTMLElement | null>(null)

let resizeDrag: { startY: number; startHeightPx: number; stageWidthPx: number } | null = null
let posterImageLoadToken = 0

/** Stable list key for one tour poster. */
const rowKey = (row: DevCarouselPosterRow): string => `${row.tourId}#${row.posterIndex}`

/** Rows matching the free-text filter (tour id, name, or source label). */
const filteredPosters = computed((): DevCarouselPosterRow[] => {
  const q = filter.value.trim().toLowerCase()
  if (!q) return posters.value
  return posters.value.filter((row) => {
    const hay = `${row.tourId} ${row.tourName} ${row.sourceLabel}`.toLowerCase()
    return hay.includes(q)
  })
})

/** Currently selected poster row, or null when none. */
const selected = computed((): DevCarouselPosterRow | null => {
  return posters.value.find((row) => rowKey(row) === selectedKey.value) ?? null
})

/** Live CSS object-position for the preview frame. */
const previewObjectPosition = computed((): string =>
  carouselPosterObjectPosition({ carouselYPercent: draftY.value }),
)

/** True when the draft differs from the saved registry value. */
const dirty = computed((): boolean => {
  if (!selected.value) return false
  return draftY.value !== selected.value.carouselYPercent
})

/**
 * Shortest allowed preview (width÷height): the wider of homepage vs poster so
 * the box never asks for left/right cover crop beyond the poster itself.
 */
const minPreviewAspect = computed((): number => {
  if (posterAspect.value == null) return homepageAspect.value
  return Math.max(homepageAspect.value, posterAspect.value)
})

/**
 * Tallest allowed preview (smallest width÷height): the poster’s natural aspect,
 * so height can grow until the full poster fits with no vertical crop.
 */
const maxPreviewHeightAspect = computed((): number => {
  if (posterAspect.value == null) return homepageAspect.value
  return Math.min(homepageAspect.value, posterAspect.value)
})

/** Inline full-width preview stage with the current aspect. */
const previewStageStyle = computed((): Record<string, string> => ({
  width: '100%',
  aspectRatio: `${previewAspect.value}`,
}))

/** Readable aspect readout for the height controls. */
const previewAspectLabel = computed((): string => `${previewAspect.value.toFixed(3)} ∶ 1`)

/** Homepage banner aspect readout (carousel crop / shortest preview). */
const homepageAspectLabel = computed((): string => `${homepageAspect.value.toFixed(3)} ∶ 1`)

/** Poster natural aspect readout when known. */
const posterAspectLabel = computed((): string =>
  posterAspect.value == null ? '…' : `${posterAspect.value.toFixed(3)} ∶ 1`,
)

/** True when preview aspect differs from the homepage carousel stage. */
const aspectDirty = computed((): boolean => Math.abs(previewAspect.value - homepageAspect.value) > 0.001)

/** Slider is usable once poster natural size is known and differs from homepage. */
const aspectAdjustable = computed((): boolean => {
  if (posterAspect.value == null) return false
  return Math.abs(minPreviewAspect.value - maxPreviewHeightAspect.value) > 0.001
})

/** Clamps preview aspect into [poster natural … homepage carousel] (order-safe). */
const clampPreviewAspect = (value: number): number => {
  const lo = maxPreviewHeightAspect.value
  const hi = minPreviewAspect.value
  return Math.min(hi, Math.max(lo, value))
}

/** Refreshes the homepage-banner aspect for the current viewport. */
const syncHomepageAspect = (applyToPreview = false): void => {
  if (!import.meta.client) return
  const remPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const viewportWidth = document.documentElement.clientWidth
  homepageAspect.value = homepageBannerStageAspectRatio(viewportWidth, remPx)
  if (applyToPreview) {
    previewAspect.value = clampPreviewAspect(homepageAspect.value)
    return
  }
  previewAspect.value = clampPreviewAspect(previewAspect.value)
}

/**
 * Loads the selected poster’s natural width÷height so the tallest preview can
 * match the full image (carousel only crops vertically for these assets).
 */
const loadPosterNaturalAspect = (src: string): void => {
  const token = ++posterImageLoadToken
  posterAspect.value = null
  const image = new Image()
  image.onload = () => {
    if (token !== posterImageLoadToken) return
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) return
    posterAspect.value = image.naturalWidth / image.naturalHeight
    previewAspect.value = clampPreviewAspect(previewAspect.value)
  }
  image.onerror = () => {
    if (token !== posterImageLoadToken) return
    posterAspect.value = null
  }
  image.src = src
}

/** Loads the poster list and selects the first row when empty. */
const loadPosters = async (): Promise<void> => {
  pending.value = true
  error.value = null
  try {
    posters.value = await fetchDevCarouselPosters()
    if (!selectedKey.value && posters.value[0]) {
      selectedKey.value = rowKey(posters.value[0])
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    pending.value = false
  }
}

/** Selects a list row and syncs the draft slider to its saved Y percent. */
const selectRow = (row: DevCarouselPosterRow): void => {
  selectedKey.value = rowKey(row)
  saveMessage.value = null
}

/** Persists the draft Y percent for the selected poster. */
const saveSelected = async (): Promise<void> => {
  const row = selected.value
  if (!row) return
  saving.value = true
  error.value = null
  saveMessage.value = null
  try {
    const saved = await patchDevCarouselPosterY(row.tourId, row.posterIndex, draftY.value)
    draftY.value = saved
    posters.value = posters.value.map((entry) =>
      rowKey(entry) === rowKey(row) ? { ...entry, carouselYPercent: saved } : entry,
    )
    saveMessage.value = `Saved ${row.tourId}#${row.posterIndex + 1} → ${saved}%`
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    saving.value = false
  }
}

/** Resets the draft slider to the default top crop without saving. */
const resetDraftToDefault = (): void => {
  draftY.value = DEFAULT_CAROUSEL_Y_PERCENT
  saveMessage.value = null
}

/** Restores the preview to the homepage carousel stage aspect (shortest height). */
const resetPreviewAspectToHomepage = (): void => {
  syncHomepageAspect(true)
}

/**
 * Starts a bottom-edge drag that changes preview height only (aspect), within
 * homepage … poster natural bounds. Width stays full column.
 */
const onResizePointerDown = (event: PointerEvent): void => {
  const stage = previewStageEl.value
  if (!stage) return
  event.preventDefault()
  const rect = stage.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  resizeDrag = {
    startY: event.clientY,
    startHeightPx: rect.height,
    stageWidthPx: rect.width,
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

/** Updates preview height/aspect while a bottom-edge drag is active. */
const onResizePointerMove = (event: PointerEvent): void => {
  if (!resizeDrag) return
  const nextHeightPx = Math.max(80, resizeDrag.startHeightPx + (event.clientY - resizeDrag.startY))
  previewAspect.value = clampPreviewAspect(resizeDrag.stageWidthPx / nextHeightPx)
}

/** Ends a bottom-edge drag resize. */
const onResizePointerUp = (event: PointerEvent): void => {
  if (!resizeDrag) return
  resizeDrag = null
  try {
    ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  } catch {
    // Capture may already be released.
  }
}

watch(selected, (row) => {
  if (!row) return
  draftY.value = row.carouselYPercent
  loadPosterNaturalAspect(row.src)
})

/** Window resize handler that refreshes the homepage aspect reference. */
const onWindowResize = (): void => {
  syncHomepageAspect(false)
}

onMounted(() => {
  syncHomepageAspect(true)
  window.addEventListener('resize', onWindowResize)
  void loadPosters()
})

onUnmounted(() => {
  window.removeEventListener('resize', onWindowResize)
})
</script>

<template>
  <div class="mx-auto flex w-full max-w-body flex-col gap-6 px-4 py-8 sm:px-6">
    <header class="space-y-2">
      <p class="text-xs font-medium tracking-[0.2em] text-primary uppercase">
        Dev only
      </p>
      <h1 class="text-2xl font-semibold tracking-tight">
        Carousel poster Y offset
      </h1>
      <p class="max-w-3xl text-sm text-muted">
        Homepage banner posters use
        <code class="rounded bg-muted/40 px-1 py-0.5 text-xs">object-fit: cover</code>
        with a per-poster Y percent (
        <code class="rounded bg-muted/40 px-1 py-0.5 text-xs">object-position: 50% Y%</code>
        ). Default
        <strong>{{ DEFAULT_CAROUSEL_Y_PERCENT }}%</strong>
        is top — raise Y to reveal lower artwork when a partial poster crops poorly.
        Preview is full width; height ranges from the homepage carousel crop
        ({{ homepageAspectLabel }}) up to the poster’s natural aspect
        ({{ posterAspectLabel }}) — the carousel does not crop left/right.
        Saves write
        <code class="rounded bg-muted/40 px-1 py-0.5 text-xs">carouselYPercent</code>
        into
        <code class="rounded bg-muted/40 px-1 py-0.5 text-xs">data/tour-posters.json</code>.
      </p>
    </header>

    <p v-if="error" class="rounded-md bg-error/10 px-3 py-2 text-sm text-error" role="alert">
      {{ error }}
    </p>
    <p v-else-if="saveMessage" class="rounded-md bg-success/10 px-3 py-2 text-sm text-success">
      {{ saveMessage }}
    </p>
    <p v-if="pending" class="text-sm text-muted">
      Loading posters…
    </p>

    <div v-else class="grid gap-6 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <aside class="flex min-h-0 flex-col gap-3">
        <label class="flex flex-col gap-1 text-sm">
          <span class="font-medium">Filter</span>
          <input
            v-model="filter"
            type="search"
            class="rounded-md border border-default bg-default px-3 py-2"
            placeholder="Tour id, name, or source…"
          >
        </label>
        <ul
          class="max-h-[70vh] overflow-y-auto rounded-md border border-default divide-y divide-default"
          role="listbox"
          aria-label="Tour posters"
        >
          <li v-for="row in filteredPosters" :key="rowKey(row)">
            <button
              type="button"
              class="flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm transition-colors hover:bg-elevated"
              :class="rowKey(row) === selectedKey ? 'bg-elevated' : ''"
              role="option"
              :aria-selected="rowKey(row) === selectedKey ? 'true' : 'false'"
              @click="selectRow(row)"
            >
              <span class="font-medium">{{ row.tourName }}</span>
              <span class="text-xs text-muted">
                <template v-if="row.sortDate">
                  {{ row.sortDate }} ·
                </template>
                {{ row.tourId }}
                <template v-if="row.posterIndex > 0">
                  · poster {{ row.posterIndex + 1 }}
                </template>
                · {{ Math.round(row.carouselYPercent) }}%
              </span>
            </button>
          </li>
          <li v-if="filteredPosters.length === 0" class="px-3 py-4 text-sm text-muted">
            No posters match.
          </li>
        </ul>
      </aside>

      <section v-if="selected" class="flex min-w-0 flex-col gap-4">
        <div class="space-y-1">
          <h2 class="text-lg font-semibold">
            {{ selected.tourName }}
          </h2>
          <p class="text-sm text-muted">
            {{ selected.tourId }}
            · {{ selected.sourceLabel }}
            · preview uses packaged
            <code class="text-xs">{{ selected.src }}</code>
          </p>
        </div>

        <div class="flex flex-col gap-3">
          <label class="flex flex-col gap-2 text-sm">
            <span class="flex items-center justify-between gap-3 font-medium">
              <span>Preview height (aspect width ÷ height)</span>
              <span class="tabular-nums text-muted">{{ previewAspectLabel }}</span>
            </span>
            <input
              v-model.number="previewAspect"
              type="range"
              :min="maxPreviewHeightAspect"
              :max="minPreviewAspect"
              step="0.01"
              class="w-full"
              :disabled="!aspectAdjustable"
              :style="{ direction: 'rtl' }"
            >
            <span class="flex justify-between text-xs text-muted">
              <span>Carousel {{ homepageAspectLabel }}</span>
              <span>Poster {{ posterAspectLabel }}</span>
            </span>
          </label>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center justify-center rounded-md border border-default px-3 py-2 text-sm font-medium disabled:opacity-50"
              :disabled="!aspectDirty"
              @click="resetPreviewAspectToHomepage"
            >
              Reset height to homepage carousel
            </button>
            <span v-if="aspectDirty" class="text-xs text-muted">
              Taller than carousel — useful to see the full poster while tuning Y
            </span>
            <span v-else-if="!aspectAdjustable && posterAspect != null" class="text-xs text-muted">
              Poster aspect matches or is wider than the carousel; height is fixed
            </span>
          </div>

          <div class="preview-host w-full">
            <div
              ref="previewStageEl"
              class="preview-stage relative overflow-hidden rounded-md"
              :style="previewStageStyle"
              aria-label="Carousel crop preview"
            >
              <img
                :src="selected.src"
                :alt="`Preview for ${selected.tourName}`"
                class="absolute inset-0 size-full object-cover"
                :style="{ objectPosition: previewObjectPosition }"
              >
              <div class="preview-readability-mask pointer-events-none absolute inset-0" aria-hidden="true" />
              <div class="absolute inset-x-0 bottom-0 z-10 space-y-1 px-5 py-6 sm:px-8 sm:py-8">
                <p class="max-w-3xl text-xl font-semibold leading-tight tracking-tight text-white text-balance sm:text-2xl">
                  {{ selected.tourName }}
                </p>
                <p class="text-sm font-medium text-white/90">
                  Full-width preview — height up to poster aspect
                </p>
              </div>
              <button
                type="button"
                class="preview-resize-handle absolute inset-x-0 bottom-0 z-20 flex h-4 cursor-ns-resize items-end justify-center pb-0.5 text-white/80"
                aria-label="Drag to change preview height"
                :disabled="!aspectAdjustable"
                @pointerdown="onResizePointerDown"
                @pointermove="onResizePointerMove"
                @pointerup="onResizePointerUp"
                @pointercancel="onResizePointerUp"
              >
                <span class="block h-0.5 w-8 rounded-full bg-current" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div class="flex flex-col gap-3 rounded-md border border-default p-4">
          <label class="flex flex-col gap-2 text-sm">
            <span class="flex items-center justify-between gap-3 font-medium">
              <span>Y percent (object-position)</span>
              <span class="tabular-nums text-muted">{{ Math.round(draftY) }}%</span>
            </span>
            <input
              v-model.number="draftY"
              type="range"
              min="0"
              max="100"
              step="1"
              class="w-full"
            >
            <span class="flex justify-between text-xs text-muted">
              <span>0% top</span>
              <span>50% center</span>
              <span>100% bottom</span>
            </span>
          </label>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center justify-center rounded-md bg-primary px-3 py-2 text-sm font-medium text-inverted disabled:opacity-50"
              :disabled="saving || !dirty"
              @click="saveSelected"
            >
              {{ saving ? 'Saving…' : 'Save to tour-posters.json' }}
            </button>
            <button
              type="button"
              class="inline-flex items-center justify-center rounded-md border border-default px-3 py-2 text-sm font-medium disabled:opacity-50"
              :disabled="draftY === DEFAULT_CAROUSEL_Y_PERCENT"
              @click="resetDraftToDefault"
            >
              Reset draft to {{ DEFAULT_CAROUSEL_Y_PERCENT }}%
            </button>
            <span v-if="dirty" class="text-xs text-muted">
              Unsaved — homepage still uses {{ Math.round(selected.carouselYPercent) }}% until save
            </span>
          </div>
        </div>
      </section>

      <p v-else class="text-sm text-muted">
        Select a poster to preview.
      </p>
    </div>
  </div>
</template>

<style scoped>
.preview-stage {
  background-color: #05070d;
  max-width: 100%;
}

.preview-readability-mask {
  background-image: linear-gradient(
    to top,
    color-mix(in oklab, #05070d 90%, transparent) 0%,
    color-mix(in oklab, #05070d 48%, transparent) 42%,
    transparent 78%
  );
}

.preview-resize-handle {
  touch-action: none;
}

.preview-resize-handle:disabled {
  cursor: default;
  opacity: 0.35;
}
</style>
