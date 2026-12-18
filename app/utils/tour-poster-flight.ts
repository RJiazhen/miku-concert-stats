import type { Router } from 'vue-router'

/** Only the confirmed wall-to-tour navigation owns a floating poster. */
let flight: {
  id: string
  image: HTMLImageElement
  target?: HTMLImageElement
  finish: () => void
} | null = null

/** Keep the decoded artwork in viewport coordinates across the layout change. */
export const carryTourPoster = (router: Router, id: string, source: HTMLImageElement) => {
  flight?.finish()
  const box = source.getBoundingClientRect()
  if (!source.naturalWidth || !box.width || !box.height) return

  const image = new Image()
  image.src = source.currentSrc || source.src
  image.alt = ''
  const style = getComputedStyle(source)
  Object.assign(image.style, {
    position: 'fixed',
    pointerEvents: 'none',
    zIndex: '81',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    maxWidth: 'none',
    transformOrigin: 'top left',
    objectFit: 'cover',
    borderRadius: style.borderRadius,
    boxShadow: style.boxShadow,
  })
  document.body.append(image)

  /** Release the overlay on arrival, interrupted navigation, or a missing destination. */
  const finish = () => {
    if (flight?.image !== image) return
    const { target } = flight
    flight = null
    clearTimeout(timeout)
    unregister()
    image.remove()
    source.style.visibility = ''
    if (target) target.style.visibility = ''
  }

  source.style.visibility = 'hidden'
  const timeout = window.setTimeout(finish, 3000)
  const unregister = router.afterEach(finish)
  flight = { id, image, finish }
}

/** Reserve the detail slot before first paint, then land on the object-contain artwork. */
export const landTourPoster = async (id: string, target: HTMLImageElement) => {
  const current = flight
  if (!current || current.id !== id) return
  const { image, finish } = current
  current.target = target
  target.style.visibility = 'hidden'
  target.loading = 'eager'
  try {
    await target.decode()
    if (flight !== current || !target.isConnected) return

    const from = image.getBoundingClientRect()
    const box = target.getBoundingClientRect()
    if (!box.width || !box.height) return
    // object-top centers horizontally when the desktop height cap limits the poster.
    const width = Math.min(box.width, (box.height * target.naturalWidth) / target.naturalHeight)
    const height = (width * target.naturalHeight) / target.naturalWidth
    const x = box.left + (box.width - width) / 2 - from.left
    const y = box.top - from.top
    await image.animate(
      [
        { transform: 'none' },
        {
          transform: `translate(${x}px, ${y}px) scale(${width / from.width}, ${height / from.height})`,
          borderRadius: getComputedStyle(target).borderRadius,
          boxShadow: 'none',
        },
      ],
      { duration: 600, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' },
    ).finished
  } catch {
    // Failed image decoding or cancelled animation falls back to the normal detail page.
  } finally {
    finish()
  }
}
