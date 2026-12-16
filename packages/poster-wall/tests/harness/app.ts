/**
 * Mounting helpers for the browser tests.
 *
 * The page the tests run in belongs to the Vitest runner, so it cannot be navigated (doing so
 * disconnects the runner). Instead the app is mounted into a container the harness owns and
 * unmounted afterwards, which gives each test a fresh wall without touching the runner.
 */
import { vi } from 'vitest'
import { createApp, type App as VueApp } from 'vue'
import WallApp from '../../src/App.vue'
import { setLocale } from '../../src/i18n'
import '../../src/style.css'

let app: VueApp<Element> | null = null
let root: HTMLElement | null = null

/** Resolves after `ms`, letting the wall paint and images decode. */
export const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Mounts the app and resolves once the wall has painted at least one poster.
 *
 * The interface language is pinned to English first. Tests in one file share a page, and with it
 * the module-level locale ref, so a test that switches language would otherwise leave every later
 * test reading Japanese labels.
 */
export const mountApp = async (): Promise<void> => {
  setLocale('en')
  root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  app = createApp(WallApp)
  app.mount(root)
  // The first paint needs the catalog rows plus one decoded image; 800 ms is comfortably over
  // the measured ~120 ms and keeps the tests from racing the canvas.
  await settle(800)
}

/** Unmounts the app so the next test starts from an empty page. */
export const unmountApp = (): void => {
  app?.unmount()
  app = null
  root?.remove()
  root = null
}

/** The wall canvas. */
export const canvas = (): HTMLCanvasElement => {
  const element = document.querySelector<HTMLCanvasElement>('.wall-canvas')
  if (element === null) throw new Error('the wall canvas is not mounted')
  return element
}

/** The element the wall sets its cursor on, used as a cheap readout of the hover state. */
export const viewport = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>('.viewport')
  if (element === null) throw new Error('the wall viewport is not mounted')
  return element
}

/** A dev-only readout written by the renderer; empty in a production build. */
export const readout = (key: string): string => canvas().dataset[key] ?? ''

/** Number of poster copies the last frame painted. */
export const drawnCount = (): number => Number(readout('performancePosters') || -1)

/** Waits until the wall has painted something, so a test never measures an empty canvas. */
export const waitForWall = async (): Promise<void> => {
  await vi.waitFor(() => {
    if (drawnCount() <= 0) throw new Error('the wall has not painted yet')
  }, { timeout: 10_000, interval: 50 })
}

/** True while the rows are drifting; the play/pause button reflects it as `active`. */
export const isMoving = (): boolean => {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.control-actions button')
  return buttons[3]?.classList.contains('active') === true
}

/** A point in client coordinates. */
export type Point = { x: number; y: number }

/** Moves the hover to a client point, as a real pointer would. */
export const moveTo = (point: Point): void => {
  canvas().dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true,
    clientX: point.x,
    clientY: point.y,
    pointerId: 1,
    pointerType: 'mouse',
  }))
}

/**
 * Finds a client point that is over a poster.
 *
 * Which points land on artwork depends on the row layout, so scanning is steadier than picking a
 * constant: the point is proven by the wall reporting `pointer` for it.
 */
export const pointOnPoster = async (): Promise<Point> => {
  const box = canvas().getBoundingClientRect()
  for (let row = 1; row <= 7; row += 1) {
    for (let column = 1; column <= 7; column += 1) {
      const point = { x: box.left + (box.width * column) / 8, y: box.top + (box.height * row) / 8 }
      moveTo(point)
      await settle(40)
      if (viewport().style.cursor === 'pointer') return point
    }
  }
  throw new Error('no poster under any sampled point')
}

/** The open dialog, or null when none is mounted. */
export const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('[role=dialog]')

/** Focuses the wall and opens the poster under the keyboard cursor (view centre). */
export const openWithKeyboard = async (): Promise<void> => {
  canvas().focus()
  canvas().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await vi.waitFor(() => {
    if (dialog() === null) throw new Error('the dialog did not open')
  }, { timeout: 10_000, interval: 50 })
}

/** Waits for the dialog to finish its entrance choreography (flight + fades). */
export const waitForDialogSettled = (): Promise<void> => settle(1200)

/** Clicks the dialog's close button and waits for it to be gone. */
export const closeDialog = async (): Promise<void> => {
  const button = document.querySelector<HTMLButtonElement>('.dialog-close')
  if (button === null) throw new Error('the dialog is not open')
  button.click()
  await vi.waitFor(() => {
    if (dialog() !== null) throw new Error('the dialog did not close')
  }, { timeout: 10_000, interval: 50 })
}

/** Stops the row drift so the poster under a point cannot move away mid-test. */
export const pause = async (): Promise<void> => {
  if (!isMoving()) return
  const button = document.querySelectorAll<HTMLButtonElement>('.control-actions button')[3]
  button?.click()
  await settle(120)
}
