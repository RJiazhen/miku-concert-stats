/**
 * Pointer, wheel and keyboard input for the wall.
 *
 * Everything the wall can do with a pointer lives here, so the renderer stays a pure painting
 * function:
 * - one pointer drags the plane (pan);
 * - two pointers pinch to zoom;
 * - ⌘/Ctrl + wheel zooms, a plain wheel or trackpad two-finger swipe pans;
 * - moving without pressing reports a hover point for the title overlay;
 * - leaving the wall (or the window) clears that hover, so a title never stays pinned to a
 *   position the pointer has left.
 */

import type { Camera } from './camera'
import type { Point } from './types'

/** Distance a pointer must travel before the gesture counts as a drag, in CSS pixels. */
const DRAG_THRESHOLD = 6

/** The wall features the input controller drives. */
export type InputHost = {
  camera: Camera
  /** Requests a zoom through the host, which also fixes the canvas resolution and source tier. */
  requestZoom: (value: number) => void
  /** Schedules a repaint. */
  schedule: () => void
  /**
   * Sets the hover point (null clears the title overlay).
   *
   * @returns Whether a repaint is needed. The wall's titles are painted into the canvas, so moving
   * the pointer must repaint; the portrait has no titles, so it reports false and the loop stays
   * idle while the pointer travels across it.
   */
  setHover: (point: Point | null) => boolean
  /** Reports whether a client point is still inside the wall. */
  isInside: (x: number, y: number) => boolean
  /**
   * Opens a poster: the point under a click, or null for a keyboard request, which the host
   * resolves to the pointer position or the viewport centre.
   */
  onOpen: (point: Point | null) => void
}

export class WallInput {
  private readonly pointers = new Map<number, Point>()
  private gesture = { distance: 1, zoom: 1, x: 0, y: 0, panX: 0, panY: 0 }
  private dragged = false
  /** Ignore every click from a multi-pointer gesture or drag until a fresh press. */
  private suppressClick = false
  /** Whether the wall is showing a hover; only used to skip redundant repaints. */
  private hovering = false
  /** Whether a press is currently down, so the cursor can show `grabbing`. */
  private pressing = false

  constructor(private readonly element: HTMLCanvasElement, private readonly host: InputHost) {
    this.attach()
  }

  /** Restore canvas input only after the dialog has finished leaving. */
  private attach(): void {
    const element = this.element
    element.addEventListener('pointerdown', this.pointerDown)
    element.addEventListener('pointermove', this.pointerMove)
    element.addEventListener('pointerup', this.pointerUp)
    element.addEventListener('pointercancel', this.pointerUp)
    element.addEventListener('pointerleave', this.pointerLeave)
    element.addEventListener('click', this.click)
    element.addEventListener('keydown', this.keyDown)
    // A wheel over the wall must not scroll a page behind it.
    element.addEventListener('wheel', this.wheel, { passive: false })
  }

  private suspended = false

  /** Cancel captured gestures as well as preventing new ones behind the dialog. */
  setSuspended(value: boolean): void {
    if (value === this.suspended) return
    this.suspended = value
    if (!value) {
      this.attach()
      return
    }
    this.detach()
    this.clearHover()
  }

  /** Detach listeners and release any pointers still held by the canvas. */
  private detach(): void {
    for (const id of this.pointers.keys()) {
      if (this.element.hasPointerCapture(id)) this.element.releasePointerCapture(id)
    }
    this.pointers.clear()
    this.pressing = false
    this.dragged = false
    this.element.removeEventListener('pointerdown', this.pointerDown)
    this.element.removeEventListener('pointermove', this.pointerMove)
    this.element.removeEventListener('pointerup', this.pointerUp)
    this.element.removeEventListener('pointercancel', this.pointerUp)
    this.element.removeEventListener('pointerleave', this.pointerLeave)
    this.element.removeEventListener('click', this.click)
    this.element.removeEventListener('keydown', this.keyDown)
    this.element.removeEventListener('wheel', this.wheel)
  }

  /** Stop listening when the wall is removed. */
  destroy(): void {
    this.detach()
  }

  /** Drops the hover so no title stays pinned to the last visited point. */
  clearHover(): void {
    if (!this.hovering) return
    this.hovering = false
    // The wall paints its titles, so clearing one needs a repaint; the portrait does not.
    if (this.host.setHover(null)) this.host.schedule()
  }

  /** Convert viewport coordinates to the CSS pixels used by the canvas painters. */
  private localPoint(event: MouseEvent): Point {
    const box = this.element.getBoundingClientRect()
    return {
      x: (event.clientX - box.left) * this.element.clientWidth / (box.width || 1),
      y: (event.clientY - box.top) * this.element.clientHeight / (box.height || 1),
    }
  }

  /** Starts a drag or pinch and captures the pointer so the canvas never loses it. */
  private pointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const point = this.localPoint(event)
    this.suppressClick = this.pointers.size > 0
    this.pointers.set(event.pointerId, point)
    this.element.setPointerCapture(event.pointerId)
    this.pressing = true
    if (this.pointers.size === 1) {
      this.dragged = false
      this.gesture = {
        ...this.gesture,
        x: point.x,
        y: point.y,
        panX: this.host.camera.pan.x,
        panY: this.host.camera.pan.y,
      }
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      this.gesture.distance = Math.hypot(b!.x - a!.x, b!.y - a!.y)
      this.gesture.zoom = this.host.camera.targetZoom
    }
  }

  /** Updates panning or pinch zoom and reports only one render for the whole gesture. */
  private pointerMove = (event: PointerEvent): void => {
    const point = this.localPoint(event)
    if (!this.pointers.has(event.pointerId)) {
      this.hovering = true
      if (this.host.setHover(point)) this.host.schedule()
      return
    }
    this.pointers.set(event.pointerId, point)
    if (this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()]
      const distance = Math.hypot(b!.x - a!.x, b!.y - a!.y)
      this.host.requestZoom(this.gesture.zoom * distance / Math.max(1, this.gesture.distance))
      return
    }
    const dx = point.x - this.gesture.x
    const dy = point.y - this.gesture.y
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      this.dragged = true
      this.suppressClick = true
      this.hovering = false
      this.host.setHover(null)
    }
    if (this.dragged) {
      // Pan is stored in world units, so divide the screen delta by the painted zoom.
      const zoom = this.host.camera.zoom
      this.host.camera.setPan(
        this.gesture.panX + dx / zoom,
        this.gesture.panY + dy / zoom,
      )
      this.host.schedule()
    }
  }

  /** Ends a gesture and restores the pointer to whichever button is left. */
  private pointerUp = (event: PointerEvent): void => {
    if (event.type === 'pointercancel') this.suppressClick = true
    this.pointers.delete(event.pointerId)
    if (this.pointers.size === 1) {
      const [remaining] = [...this.pointers.values()]
      if (remaining) {
        this.gesture = { ...this.gesture, x: remaining.x, y: remaining.y, panX: this.host.camera.pan.x, panY: this.host.camera.pan.y }
      }
      this.dragged = false
    }
    if (this.pointers.size === 0) {
      this.pressing = false
      // A release outside the wall leaves no cursor to hover, so keep the last inside point only.
      const inside = this.host.isInside(event.clientX, event.clientY)
      this.hovering = inside
      this.host.setHover(inside ? this.localPoint(event) : null)
      // The camera may already be stationary with its final quality pass still pending.
      this.host.schedule()
      return
    }
    this.host.schedule()
  }

  /** Clears the hover when the pointer leaves the wall, canceling any stale title overlay. */
  private pointerLeave = (event: PointerEvent): void => {
    if (this.pointers.has(event.pointerId)) return
    this.clearHover()
  }

  /** Opens the poster under the click, ignoring clicks synthesized after a pinch or drag. */
  private click = (event: MouseEvent): void => {
    if (this.suppressClick) return
    this.host.onOpen(this.localPoint(event))
  }

  /** Lets keyboard users open the poster under the pointer or nearest the centre. */
  private keyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    this.host.onOpen(null)
  }

  /** Trackpad/⌘-wheel zooms; a plain wheel moves the wall plane. */
  private wheel = (event: WheelEvent): void => {
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) {
      this.host.requestZoom(this.host.camera.targetZoom * Math.exp(-event.deltaY * 0.002))
      return
    }
    const zoom = this.host.camera.zoom
    this.host.camera.panBy(-event.deltaX / zoom, -event.deltaY / zoom)
    this.host.schedule()
  }

  /** Whether a press is down, so the cursor can be reset correctly after a drag. */
  get dragging(): boolean {
    return this.pressing
  }
}
