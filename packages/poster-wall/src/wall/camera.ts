/**
 * Camera state and its easing.
 *
 * Zoom has two values on purpose: `targetZoom` is what the controls ask for, `zoom` is what
 * the screen currently shows. Every frame moves `zoom` a fraction of the way to the target,
 * which gives the smooth "settling" feel of a real camera instead of a jump cut. Painting
 * reads `zoom`; the control panel and the source-tier check read `targetZoom`.
 *
 * Pan works the same way, but only when something asks the camera to *go* somewhere (`easeTo`).
 * A pointer drag or a plain wheel owns the plane directly, so those paths cancel any eased pan
 * instead of fighting it.
 */

import { MAX_ZOOM, MIN_ZOOM } from './config'
import type { Point } from './types'

/** Distance below which easing snaps to the target so the loop can stop. */
const ZOOM_EPSILON = 0.001
/** World units below which an eased pan counts as arrived. */
const PAN_EPSILON = 0.5
/** Time constant of the exponential approach; smaller feels snappier. */
const ZOOM_RESPONSE_MS = 100
/** Longest frame the loop will integrate, so a background tab does not lurch on return. */
const MAX_FRAME_MS = 64

export class Camera {
  /** Zoom the controls asked for. */
  targetZoom = 1
  /** Eased zoom actually painted. */
  zoom = 1
  /** World-space pan of the wall plane. */
  pan: Point = { x: 0, y: 0 }
  /**
   * Lowest zoom the controls may ask for.
   *
   * The wall's floor keeps posters recognisable; the mosaic framing can need less than that on
   * a short viewport, because the portrait must fit the whole target image rather than a row.
   */
  minZoom = MIN_ZOOM
  /** Time constant of the next eased move, in milliseconds. */
  responseMs = ZOOM_RESPONSE_MS
  /** Pan the loop is easing toward, or null while the pointer owns the plane. */
  private panGoal: Point | null = null
  /** Clamps a requested zoom into the range currently allowed. */
  private clamp(value: number): number {
    return Math.max(this.minZoom, Math.min(MAX_ZOOM, value))
  }

  /** Requests a zoom; the painted value follows over the next few frames. */
  zoomTo(value: number): void {
    // A requested zoom is always the snappy default; only a scripted camera move (`easeTo`)
    // gets to slow the ramp down.
    this.responseMs = ZOOM_RESPONSE_MS
    this.targetZoom = this.clamp(value)
  }

  /** Moves the wall plane by a world-space delta, taking over from any eased move. */
  panBy(dx: number, dy: number): void {
    this.panGoal = null
    this.pan = { x: this.pan.x + dx, y: this.pan.y + dy }
  }

  /** Places the plane immediately (pointer drag) and cancels any eased move. */
  setPan(x: number, y: number): void {
    this.panGoal = null
    this.pan = { x, y }
  }

  /**
   * Sends the camera to a framing: both zoom and pan ease there over the next frames.
   *
   * Used by the mosaic transition, which needs the plane to travel as well as the zoom. The
   * response is per move so the pull-back can be slower and more deliberate than a gesture.
   */
  easeTo(zoom: number, pan: Point, responseMs = ZOOM_RESPONSE_MS): void {
    this.targetZoom = this.clamp(zoom)
    this.panGoal = { ...pan }
    this.responseMs = responseMs
  }

  /** Whether an eased pan is still travelling; the loop keeps running while it is. */
  get panning(): boolean {
    return this.panGoal !== null
  }

  /**
   * Advances one frame: eases the painted zoom and pan toward their targets and reports whether
   * the camera is still settling (the animation loop keeps running while it is).
   *
   * @param delta Milliseconds since the previous frame; clamped so a stalled tab does not jump.
   * @param immediate Skip easing (`prefers-reduced-motion`).
   */
  advance(delta: number, immediate: boolean): boolean {
    const step = Math.min(MAX_FRAME_MS, delta)
    const factor = immediate ? 1 : 1 - Math.exp(-step / this.responseMs)
    this.zoom += (this.targetZoom - this.zoom) * factor
    if (Math.abs(this.zoom - this.targetZoom) < ZOOM_EPSILON) this.zoom = this.targetZoom

    const goal = this.panGoal
    if (goal !== null) {
      this.pan = {
        x: this.pan.x + (goal.x - this.pan.x) * factor,
        y: this.pan.y + (goal.y - this.pan.y) * factor,
      }
      if (Math.hypot(goal.x - this.pan.x, goal.y - this.pan.y) < PAN_EPSILON) {
        this.pan = goal
        this.panGoal = null
      }
    }
    return Math.abs(this.zoom - this.targetZoom) >= ZOOM_EPSILON || this.panGoal !== null
  }
}
