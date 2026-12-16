/**
 * Shared-element flight between a wall cell and the dialog's poster box (FLIP).
 *
 * The trick: the flying `<img>` is laid out at the **dialog's** poster box from the very first
 * frame and is only ever moved by a transform. That means the layout box never changes, so the
 * artwork's aspect ratio cannot shift mid-flight, and the end state (identity transform on the
 * dialog's own box) is pixel-identical to the dialog image underneath — handing over costs
 * nothing visually.
 *
 * The choreography is three beats both ways:
 * - open: poster flies in (600 ms) → scrim + card surface fade (after 300 ms) → copy fades in
 *   (`copyInDelay` later);
 * - close: copy out → surfaces out → poster flies home.
 * `prefers-reduced-motion` collapses every duration to ~1 ms.
 */

import { computed, ref } from 'vue'
import { DIALOG_RADIUS, MOTION } from '../wall/config'
import type { FlightBox, SourceBox } from '../wall/types'

/** The layers the flight animates. Any of them may be missing for a frame during teardown. */
export type FlightParts = {
  scrim: HTMLElement | null
  surface: HTMLElement | null
  copy: HTMLElement | null
  /** Dialog poster image; it is the box the flight starts and ends on. */
  poster: HTMLElement | null
  /** The flying copy, positioned with `flightStyle`. */
  flight: HTMLElement | null
}

/** Whether the visitor asked for reduced motion. */
const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Resolves after the browser has laid out the next frame. */
const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

/** Inverse transform that maps the dialog box onto the clicked wall cell. */
const geometryOf = (source: SourceBox, target: DOMRect) => {
  const scale = source.width / Math.max(1, target.width)
  return {
    scale,
    dx: source.centerX - (target.left + target.width / 2),
    dy: source.centerY - (target.top + target.height / 2),
    // The element is laid out at dialog size, so the cell's radius is divided by the scale.
    sourceRadius: source.radius / scale,
  }
}

/** Reports whether a measured box is usable; a hidden dialog measures as zero. */
const isMeasurable = (box: DOMRect | undefined): box is DOMRect =>
  box !== undefined && box.width > 0 && box.height > 0

export const usePosterFlight = (parts: () => FlightParts) => {
  /** Box the flying copy rests on this instant. */
  const box = ref<FlightBox | null>(null)
  const flightVisible = ref(false)
  const posterVisible = ref(false)
  const busy = ref(false)
  let running: Animation[] = []

  /** Inline style that parks the flying copy on `box`. */
  const flightStyle = computed(() => {
    const current = box.value
    if (current === null) return {}
    return {
      left: `${current.left}px`,
      top: `${current.top}px`,
      width: `${current.width}px`,
      height: `${current.height}px`,
      borderRadius: `${current.radius}px`,
    }
  })

  /** Jumps any earlier animation to its end so a new one always starts from a known state. */
  const settle = (): void => {
    for (const animation of running) if (animation.playState === 'running') animation.finish()
    running = []
  }

  /** Starts every animation at once and resolves when all of them finished. */
  const play = async (animations: (Animation | undefined)[]): Promise<void> => {
    running = animations.filter((animation): animation is Animation => animation !== undefined)
    await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)))
    running = []
  }

  /** Flies the poster from the clicked cell into the dialog. Returns false if it could not. */
  const playIn = async (source: SourceBox): Promise<boolean> => {
    if (busy.value) return false
    settle()
    busy.value = true
    const layers = parts()
    // Rest on the wall cell for the frame before the dialog box can be measured.
    box.value = { left: source.centerX - source.width / 2, top: source.centerY - source.height / 2, width: source.width, height: source.height, radius: source.radius }
    posterVisible.value = false
    flightVisible.value = true
    await nextFrame()
    const target = layers.poster?.getBoundingClientRect()
    if (!isMeasurable(target) || layers.flight === null) {
      busy.value = false
      return false
    }
    box.value = { left: target.left, top: target.top, width: target.width, height: target.height, radius: DIALOG_RADIUS }
    const geometry = geometryOf(source, target)
    const reduced = prefersReducedMotion()
    const delay = reduced ? 0 : MOTION.backdropInDelay
    // One uniform scale keeps the artwork's aspect ratio fixed for the whole move.
    const start = `translate(${geometry.dx}px, ${geometry.dy}px) scale(${geometry.scale}) rotate(${source.angle}rad)`
    const flight = layers.flight.animate(
      [
        { transform: start, borderRadius: `${geometry.sourceRadius}px` },
        { transform: 'rotate(0deg) scale(1)', borderRadius: `${DIALOG_RADIUS}px` },
      ],
      { duration: reduced ? 1 : MOTION.flightIn, easing: MOTION.flightEasing, fill: 'forwards' },
    )
    await play([
      flight,
      layers.scrim?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 1 : MOTION.scrimIn, delay, easing: MOTION.fadeEasing, fill: 'both' }),
      layers.surface?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 1 : MOTION.surfaceIn, delay, easing: MOTION.fadeEasing, fill: 'both' }),
      layers.copy?.animate(
        [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: reduced ? 1 : MOTION.copyIn, delay: reduced ? 0 : delay + MOTION.copyInDelay, easing: MOTION.fadeEasing, fill: 'both' },
      ),
    ])
    flightVisible.value = false
    posterVisible.value = true
    // Drop the finished flight so the dialog box itself becomes the resting state for the return.
    flight.cancel()
    busy.value = false
    return true
  }

  /** Flies the poster home. Returns false when the dialog was already gone. */
  const playOut = async (source: SourceBox): Promise<boolean> => {
    if (busy.value) return false
    settle()
    busy.value = true
    const layers = parts()
    await nextFrame()
    const target = layers.poster?.getBoundingClientRect()
    if (!isMeasurable(target) || layers.flight === null) {
      busy.value = false
      return false
    }
    box.value = { left: target.left, top: target.top, width: target.width, height: target.height, radius: DIALOG_RADIUS }
    posterVisible.value = false
    flightVisible.value = true
    const geometry = geometryOf(source, target)
    const reduced = prefersReducedMotion()
    await play([
      layers.copy?.animate(
        [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(8px)' }],
        { duration: reduced ? 1 : MOTION.copyOut, easing: MOTION.fadeEasing, fill: 'forwards' },
      ),
      layers.surface?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : MOTION.surfaceOut, delay: reduced ? 0 : MOTION.copyOut, easing: MOTION.fadeEasing, fill: 'forwards' }),
      layers.scrim?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : MOTION.surfaceOut, delay: reduced ? 0 : MOTION.copyOut, easing: MOTION.fadeEasing, fill: 'forwards' }),
    ])
    const home = layers.flight.animate(
      [
        { transform: 'rotate(0deg) scale(1)', borderRadius: `${DIALOG_RADIUS}px` },
        { transform: `translate(${geometry.dx}px, ${geometry.dy}px) scale(${geometry.scale}) rotate(${source.angle}rad)`, borderRadius: `${geometry.sourceRadius}px` },
      ],
      { duration: reduced ? 1 : MOTION.flightOut, easing: MOTION.flightEasing, fill: 'forwards' },
    )
    running = [home]
    await home.finished.catch(() => undefined)
    running = []
    flightVisible.value = false
    busy.value = false
    return true
  }

  /** Cancels everything (teardown or a failed measurement). */
  const cancel = (): void => {
    for (const animation of running) animation.cancel()
    running = []
    busy.value = false
  }

  return { flightVisible, posterVisible, busy, flightStyle, playIn, playOut, cancel }
}
