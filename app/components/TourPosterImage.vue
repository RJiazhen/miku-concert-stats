<script setup lang="ts">
import { ref, watch } from 'vue'

/**
 * Poster image with one unified placeholder fallback.
 *
 * A tour can have no poster at all, and a packaged preview can fail to load.
 * Both cases render the same placeholder — the tour (or series) name on a muted
 * panel — so the slot keeps its shape, no broken-image icon appears, and the
 * caller can drop the lightbox entry that would have had nothing to show.
 */
const props = withDefaults(
  defineProps<{
    /** Packaged poster path; `null` when the tour has no poster. */
    src: string | null
    /** Alt text of the poster image. */
    alt: string
    /** Name printed on the placeholder. */
    name: string
    /** Second line on the placeholder (the series name). */
    subtitle?: string
    /** Accessible name of the placeholder; the name is used when empty. */
    placeholderLabel?: string
    /** Small variant for narrow slots (series rows, poster switcher). */
    compact?: boolean
    /** Classes for the image element. */
    imageClass?: string
    /** Classes for the placeholder panel. */
    placeholderClass?: string
    /** Load the image right away instead of lazily. */
    eager?: boolean
    /** Whether the browser may drag the image (off in the fullscreen lightbox). */
    draggable?: boolean
  }>(),
  {
    subtitle: '',
    placeholderLabel: '',
    compact: false,
    imageClass: '',
    placeholderClass: '',
    eager: false,
    draggable: true,
  },
)

const emit = defineEmits<{
  /** The poster image is in the DOM; the wall-to-tour flight targets it. */
  ready: [image: HTMLImageElement]
  /** The image failed to load, so the placeholder took over. */
  failed: []
}>()

/** True once the image failed; the placeholder replaces it. */
const failed = ref(false)

/** The rendered image element. */
const image = ref<HTMLImageElement | null>(null)

/** A new poster starts clean: the failure belonged to the previous file. */
watch(
  () => props.src,
  () => {
    failed.value = false
  },
)

/** Hands the image element to the parent once it is in the DOM. */
watch(
  image,
  (element) => {
    if (element !== null) emit('ready', element)
  },
  { flush: 'post' },
)

/** Swaps the broken image for the placeholder. */
const onError = (): void => {
  if (failed.value) return
  failed.value = true
  emit('failed')
}
</script>

<template>
  <img
    v-if="src && !failed"
    ref="image"
    :src="src"
    :alt="alt"
    :loading="eager ? 'eager' : 'lazy'"
    :draggable="draggable"
    :class="imageClass"
    @error="onError"
  >
  <div
    v-else
    :class="['poster-placeholder', { 'poster-placeholder--compact': compact }, placeholderClass]"
    role="img"
    :aria-label="placeholderLabel || name"
  >
    <span class="poster-placeholder__name">{{ name }}</span>
    <span v-if="subtitle" class="poster-placeholder__subtitle">{{ subtitle }}</span>
  </div>
</template>

<style scoped>
.poster-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  width: 100%;
  height: 100%;
  min-height: 1.5rem;
  padding: var(--poster-placeholder-padding, 0.75rem);
  overflow: hidden;
  text-align: center;
  color: var(--ui-text-muted);
  background: linear-gradient(
    140deg,
    color-mix(in oklab, var(--ui-bg-elevated) 72%, var(--color-miku-500)) 0%,
    color-mix(in oklab, var(--ui-bg-elevated) 92%, var(--color-miku-700)) 100%
  );
}

.poster-placeholder--compact {
  --poster-placeholder-padding: 0.15rem;
  gap: 0.1rem;
}

.poster-placeholder__name {
  font-size: var(--poster-placeholder-name-size, 0.875rem);
  font-weight: 500;
  line-height: 1.25;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
}

.poster-placeholder--compact .poster-placeholder__name {
  --poster-placeholder-name-size: 0.5rem;
  -webkit-line-clamp: 4;
  line-clamp: 4;
}

.poster-placeholder__subtitle {
  font-size: var(--poster-placeholder-subtitle-size, 0.6875rem);
  line-height: 1.2;
  opacity: 0.75;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.poster-placeholder--compact .poster-placeholder__subtitle {
  --poster-placeholder-subtitle-size: 0.4375rem;
}
</style>
