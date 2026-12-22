<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { carryTourPoster } from '~/utils/tour-poster-flight.ts'
import type { SeriesPosterCard } from '~~/shared/series-poster-rows.ts'
import type { PosterWallRect } from '~~/shared/poster-wall.ts'
import { LOCALES, localeSelfName, type Locale } from '~~/shared/i18n/index.ts'

const props = withDefaults(
  defineProps<{
    /** Selected tour card; null keeps the dialog empty. */
    tour: SeriesPosterCard | null
    /** Whether the dialog is mounted and visible. */
    open: boolean
    /** Clicked poster’s screen box: the dialog poster flies from/to it. */
    sourceRect?: PosterWallRect | null
    /**
     * Corner radius (px) the wall paints on the clicked poster, so the poster’s
     * corners can keep their on-screen size while it flies in and out.
     */
    sourceRadius?: number | null
    /** Skip the flight and the reveal delays (Apple HIG). */
    reducedMotion?: boolean
  }>(),
  { sourceRect: null, sourceRadius: null, reducedMotion: false },
)

const emit = defineEmits<{
  /** Requests the dialog close (scrim, or Escape). */
  close: []
  /** The decoded poster is ready to take over from the canvas. */
  lift: []
  /** The poster landed back in its wall slot; the wall may reveal it. */
  returned: []
  /** The overlay is fully gone (element removed). */
  closed: []
}>()

const { t, locale, setLocale } = useLocale()

const router = useRouter()
const modalPoster = ref<HTMLImageElement | null>(null)

/** Capture only successful same-tab tour visits before Vue removes the dialog. */
const stopNavigation = router.afterEach((to, _from, failure) => {
  const tour = props.tour
  if (failure || !props.open || props.reducedMotion || !tour || !modalPoster.value) return
  if (to.fullPath !== router.resolve(tour.href).fullPath) return
  carryTourPoster(router, tour.id, modalPoster.value)
})
onBeforeUnmount(stopNavigation)

/** The animated layers inside one dialog instance, queried from its root. */
type ModalParts = {
  scrim: HTMLElement | null
  /** Card background and shadow, kept apart from the content so the poster never fades. */
  surface: HTMLElement | null
  /** Poster slot: owns the resting corner radius the poster inherits. */
  wrap: HTMLElement | null
  poster: HTMLElement | null
  copy: HTMLElement | null
}

/**
 * Reads the animated layers from the transition root. Template refs are already
 * cleared when Vue runs the leave hook, so the element itself is the only
 * reliable source during both enter and leave.
 */
const partsOf = (el: Element): ModalParts => ({
  scrim: el.querySelector<HTMLElement>('.tour-modal__scrim'),
  surface: el.querySelector<HTMLElement>('.tour-modal__surface'),
  wrap: el.querySelector<HTMLElement>('.tour-modal__poster-wrap'),
  poster: el.querySelector<HTMLElement>('.tour-modal__poster'),
  copy: el.querySelector<HTMLElement>('.tour-modal__copy'),
})

/**
 * Motion for the tour dialog. Every duration and curve is here so the feel can
 * be retuned in one place; `prefers-reduced-motion` collapses them to ~1ms.
 */
const MOTION = {
  /** Fades (scrim, card surface, text): ease-in-out, so nothing starts or stops abruptly. */
  fadeEasing: 'cubic-bezier(0.4, 0, 0.2, 1)',
  /** Poster flight: a soft ease-in-out, accelerating out and settling in. */
  flightEasing: 'cubic-bezier(0.65, 0, 0.35, 1)',
  /**
   * Open: the poster alone flies from the wall into its dialog slot; only once
   * it has landed does the backdrop (page dimming + card surface) fade in, and
   * the text follows the backdrop. Raise this to hold the poster on the bare
   * wall longer; keep it at or above `flightIn` so the backdrop never appears
   * under a poster that is still travelling.
   */
  backdropInDelay: 300,
  /** Backdrop fade-in: the page dimming, then the card surface a touch later. */
  scrimIn: 240,
  surfaceIn: 280,
  /** Poster flight from the wall into its dialog slot. */
  flightIn: 600,
  /** Wait after the backdrop starts before the text appears, then its fade. */
  copyInDelay: 220,
  copyIn: 300,
  /** Close: text out, then card surface + scrim, then the poster flies home. */
  copyOut: 190,
  surfaceOut: 230,
  flightOut: 540,
} as const

/** Poster art for the dialog: the same packaged file the wall shows. */
const posterSrc = computed(() => props.tour?.posterSrc ?? props.tour?.posterOriginalSrc ?? null)

/**
 * Language choices inside the dialog. The list keeps the switcher's fixed order
 * (never the active language first), so opening it after a switch shows every
 * entry in the same place — a reordered list reads as if the buttons moved.
 */
const languageItems = computed(() =>
  LOCALES.map((value) => ({
    value,
    label: localeSelfName(value),
    checked: value === locale.value,
  })),
)

/** Whether the dialog's language menu is unfolded. */
const languageOpen = ref(false)

/** Applies a language choice and folds the menu back up. */
const pickLocale = (next: Locale): void => {
  languageOpen.value = false
  if (next === locale.value) return
  setLocale(next)
}

/** Width ÷ height of the clicked poster, so the dialog slot keeps its shape. */
const posterAspect = computed(() => {
  const rect = props.sourceRect
  if (rect === null || rect.width <= 0 || rect.height <= 0) return 3 / 4
  return rect.width / rect.height
})

/** Feeds the aspect ratio into CSS as a custom property. */
const panelStyle = computed<Record<string, string>>(() => ({
  '--poster-aspect': String(posterAspect.value),
}))

/** Closes on Escape (Apple HIG: let people cancel / dismiss). */
const onKeyDown = (event: KeyboardEvent): void => {
  if (event.key !== 'Escape') return
  emit('close')
}

/** Locks page scroll while open and detaches listeners on close. */
const syncOpenState = (open: boolean): void => {
  if (typeof document === 'undefined') return
  if (open) {
    // A fresh dialog always starts with its language menu folded.
    languageOpen.value = false
    document.addEventListener('keydown', onKeyDown)
    document.documentElement.style.overflow = 'hidden'
    return
  }
  languageOpen.value = false
  document.removeEventListener('keydown', onKeyDown)
}

/** Keep native page scrolling locked until the last overlay frame has gone. */
const afterLeave = (): void => {
  if (props.open) return
  document.documentElement.style.overflow = ''
  emit('closed')
}

watch(() => props.open, syncOpenState, { immediate: true })

/**
 * Hides every animated layer before the element is inserted, so the first paint
 * never shows the dialog fully formed before the flight starts.
 */
const onBeforeEnter = (el: Element): void => {
  const parts = partsOf(el)
  for (const element of [parts.scrim, parts.surface, parts.copy, parts.poster]) {
    if (element !== null) element.style.opacity = '0'
  }
}

/** Translate/scale that maps a target box onto a source box (top-left origin). */
const flightOf = (
  target: DOMRect,
  source: PosterWallRect,
): { dx: number; dy: number; scale: number } | null => {
  if (target.width <= 0 || target.height <= 0 || source.width <= 0) return null
  return {
    dx: source.left - target.left,
    dy: source.top - target.top,
    scale: source.width / target.width,
  }
}

/**
 * Corner radius of the dialog poster at rest: it inherits the slot’s radius, and
 * the slot is never animated, so its computed value is the target of the flight.
 */
const restRadiusOf = (wrap: HTMLElement | null): string =>
  wrap === null ? '0px' : getComputedStyle(wrap).borderTopLeftRadius

/**
 * Corner radius the flying poster needs at the start of its flight.
 *
 * The poster is scaled down to the wall slot, and a transform scales the corners
 * with it, so the wall’s radius has to be divided by that scale to look the same
 * size on screen. Without this the corners snapped from the wall’s small radius
 * to the dialog’s larger one the moment the poster was lifted (and snapped back
 * on landing).
 */
const flightRadiusOf = (sourceRadius: number | null, scale: number): string | null => {
  if (sourceRadius === null || sourceRadius <= 0) return null
  const radius = scale > 0 ? sourceRadius / scale : sourceRadius
  return `${radius.toFixed(2)}px`
}

/**
 * Jumps any in-flight enter animation to its end. Closing while the poster is
 * still flying would otherwise measure the poster mid-flight and return it to
 * the wrong box; settling first makes the close always start from the slot.
 */
const settle = (element: HTMLElement | null): void => {
  if (element === null) return
  for (const animation of element.getAnimations()) {
    if (animation.playState === 'running') animation.finish()
  }
}

/**
 * Open choreography: the clicked poster flies from the wall into its dialog
 * slot first, on the bare wall. Once it lands, the backdrop (page dimming and
 * card surface) fades in around it, and only then does the basic info fade and
 * expand in.
 */
const onEnter = async (el: Element, done: () => void): Promise<void> => {
  const { scrim, surface, wrap, poster, copy } = partsOf(el)
  // The canvas uses ImageBitmap, so the dialog's separate image may still need decoding.
  // Vue cancels this enter hook on close. A late decode must not lift a new selection.
  if (poster instanceof HTMLImageElement) {
    await poster.decode().catch(() => undefined)
    if (!props.open || !el.isConnected) return
  }
  emit('lift')
  const reduced = props.reducedMotion
  const running: Animation[] = []

  // Measure the flight before anything animates: it decides when the rest of
  // the dialog appears. Without a source box there is no flight, so the
  // backdrop starts at once instead of waiting on an animation that never runs.
  const source = props.sourceRect
  const flight =
    poster === null || source === null ? null : flightOf(poster.getBoundingClientRect(), source)
  const backdropDelay = reduced || flight === null ? 0 : MOTION.backdropInDelay

  if (scrim !== null) {
    scrim.style.opacity = ''
    running.push(
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: reduced ? 1 : MOTION.scrimIn,
        delay: backdropDelay,
        easing: MOTION.fadeEasing,
        // `both` keeps the scrim invisible during the delay, after the flight.
        fill: 'both',
      }),
    )
  }
  if (surface !== null) {
    surface.style.opacity = ''
    running.push(
      surface.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: reduced ? 1 : MOTION.surfaceIn,
        delay: backdropDelay,
        easing: MOTION.fadeEasing,
        fill: 'both',
      }),
    )
  }
  if (poster !== null) {
    poster.style.opacity = ''
    if (flight !== null) {
      poster.style.transformOrigin = 'top left'
      // The corners travel with the poster: from the wall's radius (scaled to
      // look the same on screen) to the dialog slot's radius.
      const restRadius = restRadiusOf(wrap)
      const startRadius = reduced ? null : flightRadiusOf(props.sourceRadius, flight.scale)
      running.push(
        poster.animate(
          [
            {
              transform: `translate(${flight.dx}px, ${flight.dy}px) scale(${flight.scale})`,
              ...(startRadius === null ? {} : { borderRadius: startRadius }),
            },
            { transform: 'translate(0, 0) scale(1)', ...(startRadius === null ? {} : { borderRadius: restRadius }) },
          ],
          {
            duration: reduced ? 1 : MOTION.flightIn,
            easing: MOTION.flightEasing,
            fill: 'both',
          },
        ),
      )
    }
  }
  if (copy !== null) {
    copy.style.opacity = ''
    running.push(
      copy.animate(
        [
          { opacity: 0, transform: 'translateY(12px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        {
          duration: reduced ? 1 : MOTION.copyIn,
          // Timed from the backdrop, so the text never shows on the bare wall.
          delay: reduced ? 0 : backdropDelay + MOTION.copyInDelay,
          easing: MOTION.fadeEasing,
          // `both` keeps the info hidden until its delay has passed.
          fill: 'both',
        },
      ),
    )
  }
  Promise.all(running.map((animation) => animation.finished.catch(() => undefined))).then(done)
}

/**
 * Close choreography, in three beats: the basic info collapses first, then the
 * card surface and the scrim clear away, and only once the dialog is visually
 * gone does the poster fly back into its (frozen) wall slot. The poster keeps
 * full opacity the whole way. `returned` fires on landing so the wall can
 * reveal the slot at the exact moment the flying copy arrives.
 */
const onLeave = (el: Element, done: () => void): void => {
  const { scrim, surface, wrap, copy, poster } = partsOf(el)
  // Closing during decode leaves the poster in its original slot, with no flight to reverse.
  if (poster?.style.opacity === '0') {
    emit('returned')
    done()
    return
  }
  settle(scrim)
  settle(surface)
  settle(copy)
  settle(poster)
  const reduced = props.reducedMotion
  const running: Animation[] = []
  let returned = false

  /** Announces the landing exactly once (also when there was no flight). */
  const announceReturn = (): void => {
    if (returned) return
    returned = true
    emit('returned')
  }

  // Beat 1: the text leaves.
  if (copy !== null) {
    running.push(
      copy.animate(
        [
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(8px)' },
        ],
        { duration: reduced ? 1 : MOTION.copyOut, easing: MOTION.fadeEasing, fill: 'forwards' },
      ),
    )
  }
  // Beat 2: the card background (and the page dimming) clear, so the poster is
  // left alone on screen before it starts moving.
  const surfaceDelay = reduced ? 0 : MOTION.copyOut
  if (surface !== null) {
    running.push(
      surface.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: reduced ? 1 : MOTION.surfaceOut,
        delay: surfaceDelay,
        easing: MOTION.fadeEasing,
        fill: 'forwards',
      }),
    )
  }
  if (scrim !== null) {
    running.push(
      scrim.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: reduced ? 1 : MOTION.surfaceOut,
        delay: surfaceDelay,
        easing: MOTION.fadeEasing,
        fill: 'forwards',
      }),
    )
  }
  // Beat 3: the poster flies home.
  const flightDelay = reduced ? 0 : MOTION.copyOut + MOTION.surfaceOut
  if (poster !== null) {
    const source = props.sourceRect
    const flight = source === null ? null : flightOf(poster.getBoundingClientRect(), source)
    if (flight !== null) {
      poster.style.transformOrigin = 'top left'
      // Mirror the open flight: the corners shrink back to the wall's radius,
      // so the returning copy lands on a slot with identical corners.
      const restRadius = restRadiusOf(wrap)
      const startRadius = reduced ? null : flightRadiusOf(props.sourceRadius, flight.scale)
      const landing = poster.animate(
        [
          { transform: 'translate(0, 0) scale(1)', ...(startRadius === null ? {} : { borderRadius: restRadius }) },
          {
            transform: `translate(${flight.dx}px, ${flight.dy}px) scale(${flight.scale})`,
            ...(startRadius === null ? {} : { borderRadius: startRadius }),
          },
        ],
        {
          duration: reduced ? 1 : MOTION.flightOut,
          delay: flightDelay,
          easing: MOTION.flightEasing,
          fill: 'forwards',
        },
      )
      running.push(landing)
      landing.finished.then(announceReturn).catch(() => undefined)
    }
  }
  Promise.all(running.map((animation) => animation.finished.catch(() => undefined))).then(() => {
    announceReturn()
    done()
  })
}

onBeforeUnmount(() => {
  if (typeof document === 'undefined') return
  document.removeEventListener('keydown', onKeyDown)
  document.documentElement.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition
      :css="false"
      @before-enter="onBeforeEnter"
      @enter="onEnter"
      @leave="onLeave"
      @after-leave="afterLeave"
    >
      <div
        v-if="open && tour"
        class="tour-modal"
        role="dialog"
        @wheel.prevent
        @gesturestart.prevent
        @gesturechange.prevent
        aria-modal="true"
        :aria-label="tour.label"
      >
        <button
          type="button"
          class="tour-modal__scrim"
          :aria-label="t('series.overlayClose')"
          @click="emit('close')"
        />

        <div class="tour-modal__panel" :style="panelStyle">
          <!-- Card background + shadow live on their own layer, so the poster never fades with them. -->
          <div class="tour-modal__surface">
            <button
              type="button"
              class="tour-modal__close"
              :aria-label="t('series.overlayClose')"
              @click="emit('close')"
            >
              <UIcon name="i-lucide-x" class="size-4" aria-hidden="true" />
            </button>
          </div>

          <div class="tour-modal__poster-wrap">
            <img
              v-if="posterSrc"
              ref="modalPoster"
              :src="posterSrc"
              :alt="tour.posterAlt"
              class="tour-modal__poster"
              draggable="false"
            >
            <div v-else class="tour-modal__poster tour-modal__poster--empty">
              {{ tour.label }}
            </div>
          </div>

          <div class="tour-modal__copy min-w-0">
            <p class="text-xs font-medium tracking-[0.18em] text-primary uppercase">
              {{ tour.seriesLabel }}
            </p>
            <h2 class="mt-1.5 text-lg font-semibold tracking-tight text-highlighted sm:text-xl lg:text-2xl">
              {{ tour.label }}
            </h2>

            <dl class="mt-4 space-y-2.5 text-sm lg:mt-5 lg:space-y-3 lg:text-base">
              <div class="flex gap-3">
                <dt class="w-16 shrink-0 text-muted">{{ t('col.date') }}</dt>
                <dd class="tabular-nums text-highlighted">{{ tour.dates }}</dd>
              </div>
              <div class="flex gap-3">
                <dt class="w-16 shrink-0 text-muted">{{ t('col.shows') }}</dt>
                <dd class="tabular-nums text-highlighted">{{ tour.shows }}</dd>
              </div>
              <div class="flex gap-3">
                <dt class="w-16 shrink-0 text-muted">{{ t('col.locations') }}</dt>
                <dd class="min-w-0 text-highlighted">
                  <span v-if="tour.locationList.length === 0">—</span>
                  <span v-else class="-ms-2 flex flex-wrap gap-1.5">
                    <span
                      v-for="city in tour.locationList"
                      :key="city"
                      class="rounded bg-elevated/80 px-2 py-0.5 text-xs lg:text-sm"
                    >{{ city }}</span>
                  </span>
                </dd>
              </div>
            </dl>

            <div class="mt-3 flex flex-wrap gap-2 lg:mt-4">
              <UBadge v-if="tour.cancelled" color="error" variant="subtle" size="sm">
                {{ t('common.dateCancelled') }}
              </UBadge>
              <UBadge v-if="!tour.hasSetlist" color="neutral" variant="subtle" size="sm">
                {{ t('series.noSetlist') }}
              </UBadge>
            </div>

            <!--
              Action row: the tour link on the left, the language switch pinned to
              the right edge of the same row. The menu is teleported to <body>, so
              opening it never changes the dialog's size; it carries
              `tour-modal__language-menu` so the shared popup rule can lift it
              above this dialog (popups normally sit at z-70, the dialog at z-80).
            -->
            <div class="mt-5 flex items-center justify-between gap-3 lg:mt-6">
              <UButton
                :to="tour.href"
                color="primary"
                variant="soft"
                size="sm"
                trailing-icon="i-lucide-arrow-right"
                :label="t('series.overlayOpenTour')"
              />
              <UPopover
                v-model:open="languageOpen"
                :content="{ align: 'end', sideOffset: 6, collisionPadding: 8 }"
              >
                <UButton
                  icon="i-lucide-languages"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  :aria-label="t('nav.language')"
                  aria-haspopup="menu"
                  :aria-expanded="languageOpen"
                />
                <template #content>
                  <div
                    class="tour-modal__language-menu flex w-48 flex-col gap-1 p-1.5"
                    role="group"
                    :aria-label="t('nav.language')"
                  >
                    <UButton
                      v-for="item in languageItems"
                      :key="item.value"
                      color="neutral"
                      :variant="item.checked ? 'soft' : 'ghost'"
                      size="sm"
                      class="justify-between"
                      :label="item.label"
                      :trailing-icon="item.checked ? 'i-lucide-check' : undefined"
                      @click="pickLocale(item.value)"
                    />
                  </div>
                </template>
              </UPopover>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.tour-modal {
  touch-action: none;
  overscroll-behavior: contain;
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.tour-modal__scrim {
  position: absolute;
  inset: 0;
  border: 0;
  background: color-mix(in oklab, black 62%, transparent);
  backdrop-filter: blur(6px);
  cursor: var(--site-link-cursor, pointer);
}

/*
 * Keep the panel unclipped so the poster can fly in from the wall.
 *
 * Poster box sizing knobs (see `.tour-modal__poster-wrap`):
 * `--poster-max-height` caps how tall the image may get, so a tall portrait
 * poster no longer dominates the card; `--poster-max-width` caps a wide
 * landscape one. Both are overridden per breakpoint below.
 */
.tour-modal__panel {
  --poster-max-height: min(34dvh, 18rem);
  --poster-max-width: calc(100% - 5rem);
  position: relative;
  z-index: 1;
  display: grid;
  gap: 1.1rem;
  width: min(100%, 34rem);
  padding: 1.1rem;
  border-radius: 1.1rem;
}

/* Background and shadow on their own layer so the poster can stay fully opaque. */
.tour-modal__surface {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  background: color-mix(in oklab, var(--ui-bg) 97%, black);
  box-shadow:
    0 0 0 1px color-mix(in oklab, white 8%, transparent),
    0 28px 70px color-mix(in oklab, black 65%, transparent);
}

.tour-modal__close {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  width: 2.75rem;
  height: 2.75rem;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ui-text-muted);
  cursor: var(--site-link-cursor, pointer);
}

.tour-modal__close:hover,
.tour-modal__close:focus-visible {
  color: var(--ui-text-highlighted);
}

.tour-modal__poster-wrap,
.tour-modal__copy {
  position: relative;
  z-index: 1;
}

@media (min-width: 640px) {
  .tour-modal__copy {
    margin-inline-end: 2.5rem;
  }

  .tour-modal__panel {
    --poster-max-height: min(38dvh, 21rem);
    --poster-max-width: 19rem;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 1.8rem;
    width: min(100%, 48rem);
    padding: 1.5rem 1.7rem;
  }
}

/* Wide screens: a larger card, but the poster height stays capped. */
@media (min-width: 1024px) {
  .tour-modal__panel {
    --poster-max-height: min(42dvh, 23rem);
    --poster-max-width: 24rem;
    gap: 2.4rem;
    width: min(100%, 60rem);
    padding: 2rem 2.2rem;
    border-radius: 1.4rem;
  }
}

/*
 * Keeps the clicked poster’s aspect ratio. Width comes from the height cap
 * scaled by the artwork ratio, so a portrait poster is shortened by
 * `--poster-max-height` instead of growing to a full-height column.
 */
.tour-modal__poster-wrap {
  aspect-ratio: var(--poster-aspect, 0.75);
  width: min(var(--poster-max-width), calc(var(--poster-max-height) * var(--poster-aspect, 0.75)));
  margin-inline: auto;
  /* Same radius as the wall poster (no breakpoint override), so the corners never
     change while the poster flies in or out. */
  border-radius: var(--poster-radius);
}

@media (min-width: 640px) {
  .tour-modal__poster-wrap {
    margin-inline: 0;
  }
}

.tour-modal__poster {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  object-fit: cover;
  object-position: center;
  /* A shadow rather than a filter: the poster keeps repainting during the flight. */
  box-shadow: 0 12px 26px color-mix(in oklab, black 45%, transparent);
}

.tour-modal__poster--empty {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  text-align: center;
  color: var(--ui-text-muted);
  background: color-mix(in oklab, var(--ui-bg-elevated) 84%, black);
}

/* Short viewports: tighten the card and the poster so the info still fits. */
@media (max-height: 620px) {
  .tour-modal__panel {
    --poster-max-height: min(30dvh, 15rem);
    gap: 0.9rem;
    padding: 0.9rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tour-modal__scrim {
    backdrop-filter: none;
  }
}
</style>
