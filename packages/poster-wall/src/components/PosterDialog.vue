<script setup lang="ts">
/**
 * The poster dialog: mounts on open, plays the shared-element flight, then shows the tour card.
 *
 * "Mounted means opening" keeps the choreography simple: `onMounted` focuses the scrim and
 * starts the entrance flight, and closing runs the exit flight before emitting `closed` so the
 * page can unmount it. The flight itself lives in `usePosterFlight`.
 */
import { ArrowRight, X } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { usePosterFlight } from '../composables/usePosterFlight'
import { t } from '../i18n'
import {
  displaySourceOf,
  tourCitiesOf,
  tourDatesOf,
  tourHasNoSetlist,
  tourHrefOf,
  tourIsCancelled,
  tourLabelOf,
  tourSeriesOf,
  tourShowsOf,
} from '../tour-info'
import type { DrawnPoster, SourceBox } from '../wall/types'
import LanguageMenu from './LanguageMenu.vue'

const props = defineProps<{
  /** Snapshot of the clicked cell; the renderer reuses its own records every frame. */
  item: DrawnPoster
}>()

const emit = defineEmits<{
  /** The poster landed back on the wall (or the flight could not run); unmount the dialog. */
  (event: 'closed'): void
}>()

const scrim = ref<HTMLElement | null>(null)
const surface = ref<HTMLElement | null>(null)
const copy = ref<HTMLElement | null>(null)
const poster = ref<HTMLImageElement | null>(null)
const flight = ref<HTMLImageElement | null>(null)

const { flightStyle, flightVisible, posterVisible, busy, playIn, playOut, cancel } = usePosterFlight(() => ({
  scrim: scrim.value,
  surface: surface.value,
  copy: copy.value,
  poster: poster.value,
  flight: flight.value,
}))

/** Where the poster sat on the wall, which is where the return flight ends. */
const sourceBox = computed<SourceBox>(() => ({
  centerX: props.item.centerX,
  centerY: props.item.centerY,
  width: props.item.width,
  height: props.item.height,
  angle: props.item.angle,
  radius: props.item.radius,
}))

/** Widest encode, since the card shows the artwork large. */
const imageSource = computed(() => displaySourceOf(props.item.poster))
const label = computed(() => tourLabelOf(props.item.poster))
const series = computed(() => tourSeriesOf(props.item.poster))
const dates = computed(() => tourDatesOf(props.item.poster))
const shows = computed(() => tourShowsOf(props.item.poster) ?? '—')
const cities = computed(() => tourCitiesOf(props.item.poster))
const href = computed(() => tourHrefOf(props.item.poster))
const cancelled = computed(() => tourIsCancelled(props.item.poster))
const noSetlist = computed(() => tourHasNoSetlist(props.item.poster))

const closing = ref(false)

/** Runs the exit flight, then asks the page to unmount the dialog. */
const requestClose = async (): Promise<void> => {
  if (closing.value || busy.value) return
  closing.value = true
  await playOut(sourceBox.value)
  emit('closed')
}

/** Stops trackpad pinch / ⌘-wheel from zooming the browser behind the dialog. */
const preventBrowserZoom = (event: WheelEvent): void => {
  if ((event.ctrlKey || event.metaKey) && event.cancelable) event.preventDefault()
}

onMounted(async () => {
  scrim.value?.focus()
  // A zero-size measurement (hidden tab, detached node) skips the flight rather than hanging.
  if (!(await playIn(sourceBox.value))) emit('closed')
})

onBeforeUnmount(cancel)
</script>

<template>
  <div
    ref="scrim"
    class="scrim"
    tabindex="-1"
    @pointerdown.stop
    @wheel="preventBrowserZoom"
    @click.self="requestClose"
    @keydown.esc="requestClose"
  >
    <section class="dialog" role="dialog" aria-modal="true" :aria-label="label" :style="{ '--poster-aspect': item.poster.aspect }">
      <div ref="surface" class="dialog-surface" aria-hidden="true" />
      <button type="button" class="dialog-close" :aria-label="t('poster.close')" @click="requestClose">
        <X :size="18" />
      </button>

      <div class="dialog-poster-wrap">
        <img
          ref="poster"
          class="dialog-poster"
          :class="{ visible: posterVisible }"
          :src="imageSource"
          :alt="label"
        />
      </div>

      <div ref="copy" class="dialog-copy">
        <!-- The facts stay optically centred in the column; the actions then sit on its bottom edge. -->
        <div class="dialog-copy-main">
          <p class="dialog-series">{{ series }}</p>
          <h2>{{ label }}</h2>

          <dl class="dialog-facts">
            <div><dt>{{ t('poster.date') }}</dt><dd class="tabular">{{ dates }}</dd></div>
            <div><dt>{{ t('poster.shows') }}</dt><dd class="tabular">{{ shows }}</dd></div>
            <div>
              <dt>{{ t('poster.locations') }}</dt>
              <dd class="dialog-cities">
                <span v-for="city in cities" :key="city">{{ city }}</span>
                <template v-if="cities.length === 0">—</template>
              </dd>
            </div>
          </dl>

          <div v-if="cancelled || noSetlist" class="dialog-badges">
            <span v-if="cancelled" class="dialog-badge is-error">{{ t('poster.cancelled') }}</span>
            <span v-if="noSetlist" class="dialog-badge">{{ t('poster.noSetlist') }}</span>
          </div>
        </div>

        <!--
          Secondary actions stay quiet and live at the bottom of the text column, not of the card
          and not beside the facts.
        -->
        <div class="dialog-copy-actions">
          <a v-if="href" class="dialog-tour-link" :href="href" target="_blank" rel="noopener">
            {{ t('poster.openTour') }}
            <ArrowRight :size="12" :stroke-width="1.5" />
          </a>
          <span v-else />
          <LanguageMenu />
        </div>
      </div>
    </section>
  </div>

  <img
    v-if="flightStyle !== undefined"
    ref="flight"
    class="flight-image"
    :class="{ visible: flightVisible }"
    :src="imageSource"
    alt=""
    :style="flightStyle"
  />
</template>

<style scoped>
.scrim {
  position: absolute; z-index: 5; inset: 0; display: grid; place-items: center;
  padding: 24px; background: #05060abf; opacity: 0;
}
.dialog {
  /*
   * Height comes from the content, not from a fixed share of the viewport: the card hugs the
   * artwork plus padding, so a landscape poster does not leave large empty bands above and
   * below it. `max-height` (plus `overflow-y`) only kicks in on very short viewports.
   */
  position: relative; display: grid; gap: clamp(18px, 4vw, 48px);
  width: 76vw; max-height: 90dvh; overflow-y: auto;
  padding: clamp(24px, 5vw, 56px);
  /* Landscape artwork is width-starved by a fixed share, so the poster column grows with the
     aspect ratio (portrait and square keep the original 36%). The width cap grows in step so
     the extra column space is actually used by the image. */
  --poster-share: clamp(36%, calc(36% + (var(--poster-aspect, 1) - 1) * 26%), 64%);
  --poster-cap: clamp(30rem, calc(30rem + (var(--poster-aspect, 1) - 1) * 20rem), 52rem);
  grid-template-columns: minmax(150px, var(--poster-share)) 1fr;
}
.dialog-surface {
  position: absolute; z-index: 0; inset: 0; border: 1px solid #ffffff24; border-radius: 8px;
  background: #151720; box-shadow: 0 35px 100px #0009; opacity: 0;
}
.dialog-poster-wrap {
  position: relative; z-index: 1; align-self: center;
  width: min(100%, var(--poster-cap), calc(60dvh * var(--poster-aspect)));
  aspect-ratio: var(--poster-aspect); overflow: hidden; border-radius: 8px;
}
.dialog-poster {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: contain; border-radius: 8px; opacity: 0;
}
.dialog-poster.visible { opacity: 1; }
/*
 * The text column stretches to the row height so its actions can sit on its own bottom edge
 * (not the card's). `dialog-copy-main` absorbs the leftover space with auto margins, which
 * keeps the facts optically centred while the actions stay pinned below them.
 */
.dialog-copy {
  position: relative; z-index: 1; display: flex; flex-direction: column;
  align-self: stretch; min-width: 0; opacity: 0;
}
.dialog-copy-main { margin-block: auto; }
.dialog-series {
  margin: 0; color: var(--mint); font: 10px var(--mono);
  letter-spacing: .16em; text-transform: uppercase;
}
.dialog-copy h2 { margin: 10px 0 0; font-size: clamp(20px, 2.4vw, 30px); line-height: 1.12; }
.dialog-facts { display: grid; gap: 10px; margin: 20px 0 0; font-size: 12px; }
.dialog-facts > div { display: flex; gap: 12px; }
.dialog-facts dt { flex: 0 0 4.5rem; color: var(--muted); }
.dialog-facts dd { min-width: 0; margin: 0; color: #e8e6e3; }
.dialog-facts dd.tabular { font-variant-numeric: tabular-nums; }
.dialog-cities { display: flex; flex-wrap: wrap; gap: 6px; }
.dialog-cities span { padding: 1px 7px; border-radius: 3px; background: #ffffff10; color: #dedcd8; font-size: 11px; }
.dialog-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.dialog-badge {
  padding: 3px 8px; border-radius: 999px; background: #ffffff12; color: #c9c8d2;
  font: 9px var(--mono); letter-spacing: .06em; text-transform: uppercase;
}
.dialog-badge.is-error { background: #ff5c7a1f; color: #ffb3c1; }
/*
 * Secondary actions close the text column: a hairline divider above, muted type, and no filled
 * accent button, so the artwork and the facts stay the focus.
 */
.dialog-copy-actions {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 10px; margin-top: 18px; padding-top: 12px; border-top: 1px solid #ffffff14;
}
.dialog-tour-link {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 0;
  color: #a6a5b0; font: 10px var(--mono); letter-spacing: .06em;
  text-decoration: none; text-underline-offset: 3px;
}
.dialog-tour-link:hover { color: #e9e7e4; text-decoration: underline; }
.dialog-close {
  position: absolute; z-index: 2; top: 10px; right: 12px; display: grid; place-items: center;
  width: 30px; height: 30px; padding: 0; border: 0; background: transparent;
  color: #eee; cursor: pointer;
}
.dialog-close:hover { color: #fff; }
/* The flying copy is laid out at dialog size and only moved by a transform. */
.flight-image {
  position: fixed; z-index: 8; transform-origin: center; object-fit: contain;
  opacity: 0; pointer-events: none;
}
.flight-image.visible { opacity: 1; }
@media (max-width: 620px) {
  .scrim { padding: 3dvh 3vw; }
  .dialog {
    grid-template-columns: 1fr; gap: 18px;
    width: 94vw; max-height: 94dvh; padding: 24px;
  }
  .dialog-poster-wrap { width: min(100%, calc(40dvh * var(--poster-aspect))); min-height: 0; }
  /* One column: the copy follows the artwork directly instead of stretching to a column height. */
  .dialog-copy { align-self: start; padding-bottom: 6px; }
  .dialog-copy-main { margin-block: 0; }
}
</style>
