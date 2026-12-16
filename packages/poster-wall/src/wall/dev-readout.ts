/**
 * Dev-only frame readout for the Playwright suite.
 *
 * Two numbers are written to the canvas: the frame counter and how long the paint took. Neither
 * can be observed from outside the page — a test can drive the wall and watch pixels, but not
 * time its own canvas work — so they are the only instrumentation the engine carries.
 *
 * Everything else the suite needs is derived from real behaviour instead of internal flags:
 * the backing ratio from `canvas.width / canvas.clientWidth`, the encode in use from the
 * network requests, and the hovered poster from the viewport cursor.
 *
 * The call site is `if (import.meta.env.DEV)`, so a production build replaces the condition
 * with `false` and this module is dropped from the bundle entirely.
 */

/** What the wall reports after each painted frame. */
export type FrameReadout = {
  /** Number of poster copies painted in this frame. */
  drawnCount: number
  /** Milliseconds spent inside `paintWall`. */
  paintMs: number
  /** Canvas backing pixels per CSS pixel. */
  pixelRatio: number
}

/** Prefix every attribute shares, so a test can find them under one name. */
const PREFIX = 'performance'

/** Writes the frame readout onto the canvas as `data-performance-*` attributes. */
export const writeFrameReadout = (canvas: HTMLCanvasElement, readout: FrameReadout): void => {
  canvas.dataset[`${PREFIX}Posters`] = String(readout.drawnCount)
  canvas.dataset[`${PREFIX}PaintMs`] = String(Math.round(readout.paintMs * 100) / 100)
  canvas.dataset[`${PREFIX}PixelRatio`] = String(Math.round(readout.pixelRatio * 1000) / 1000)
  // The frame counter doubles as a change signal: a test can poll it to know a paint happened.
  canvas.dataset[`${PREFIX}Frame`] = String((Number(canvas.dataset[`${PREFIX}Frame`]) || 0) + 1)
}
