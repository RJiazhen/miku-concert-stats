<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '~/composables/useLocale.ts'
import type { EntranceCover } from '~~/shared/entrance.ts'

const props = defineProps<{
  cover: EntranceCover | null
  active: boolean
}>()

const { t } = useLocale()

/** Accessible name for the loading stage. */
const label = computed(() => t('home.entranceLoading'))

/** Poster path when a mapped official cover is available. */
const posterSrc = computed(() => props.cover?.poster.src ?? null)

/** Alt text names the concert; decorative while loading. */
const posterAlt = computed(() =>
  props.cover === null ? '' : t('home.carouselPosterAlt', { name: props.cover.name }),
)
</script>

<template>
  <div
    class="entrance-overlay"
    :class="{ 'is-active': active, 'is-leaving': !active }"
    role="status"
    :aria-busy="active"
    :aria-label="label"
    :aria-hidden="!active"
  >
    <div class="entrance-stage" aria-hidden="true">
      <div v-if="posterSrc" class="entrance-cover-frame">
        <img
          class="entrance-cover"
          :src="posterSrc"
          :alt="posterAlt"
          width="720"
          height="1080"
          decoding="async"
        >
        <div class="entrance-cover-veil" />
      </div>
      <div v-else class="entrance-cover-fallback" />

      <div class="entrance-chrome">
        <img
          class="entrance-mark"
          src="/logo.png"
          :alt="t('common.appName')"
          width="40"
          height="40"
        >
        <p class="entrance-title">{{ t('common.appName') }}</p>
        <div class="entrance-progress" role="presentation">
          <span class="entrance-progress-bar" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.entrance-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  background: #05070d;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 380ms ease, visibility 380ms ease;
}

.entrance-overlay.is-active {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

.entrance-overlay.is-leaving {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}

.entrance-stage {
  position: relative;
  display: flex;
  width: min(100vw, 42rem);
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  padding: 1.5rem;
}

.entrance-cover-frame {
  position: relative;
  width: min(72vw, 18rem);
  overflow: hidden;
  border-radius: 0.25rem;
  aspect-ratio: 2 / 3;
  box-shadow: 0 0 0 1px color-mix(in oklab, #39c5bb 28%, transparent);
}

.entrance-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
}

.entrance-cover-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to top,
    #05070d 0%,
    color-mix(in oklab, #05070d 35%, transparent) 42%,
    transparent 72%
  );
  pointer-events: none;
}

.entrance-cover-fallback {
  width: min(72vw, 18rem);
  aspect-ratio: 2 / 3;
  border-radius: 0.25rem;
  background:
    radial-gradient(ellipse at 50% 20%, color-mix(in oklab, #39c5bb 28%, transparent), transparent 55%),
    radial-gradient(ellipse at 80% 80%, color-mix(in oklab, #e12885 18%, transparent), transparent 50%),
    #0a0e16;
}

.entrance-chrome {
  display: flex;
  width: 100%;
  max-width: 18rem;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.entrance-mark {
  width: 2.5rem;
  height: 2.5rem;
  object-fit: contain;
}

.entrance-title {
  margin: 0;
  text-align: center;
  font-size: 0.95rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: color-mix(in oklab, #fff 88%, #39c5bb);
}

.entrance-progress {
  width: 100%;
  height: 2px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in oklab, #39c5bb 18%, #12161f);
}

.entrance-progress-bar {
  display: block;
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #39c5bb, #e12885);
}

.entrance-overlay.is-active .entrance-progress-bar {
  animation: entrance-progress 1.5s cubic-bezier(0.33, 0, 0.2, 1) forwards;
}

.entrance-overlay.is-active .entrance-cover-frame,
.entrance-overlay.is-active .entrance-cover-fallback,
.entrance-overlay.is-active .entrance-chrome {
  animation: entrance-rise 700ms cubic-bezier(0.33, 0, 0.2, 1) both;
}

@keyframes entrance-progress {
  from {
    width: 0%;
  }
  to {
    width: 100%;
  }
}

@keyframes entrance-rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .entrance-overlay,
  .entrance-overlay.is-active .entrance-progress-bar,
  .entrance-overlay.is-active .entrance-cover-frame,
  .entrance-overlay.is-active .entrance-cover-fallback,
  .entrance-overlay.is-active .entrance-chrome {
    animation: none !important;
    transition: none !important;
  }
}
</style>
