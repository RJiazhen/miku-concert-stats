/**
 * Every tunable number of the wall, in one place.
 *
 * The motion values are the ones the original Vue demo used, so the flight and the fade
 * choreography keep their feel. Rendering knobs explain *why* they have the value they do;
 * changing one without reading its comment usually costs sharpness or frames.
 */

/** Corner radius painted on every wall poster, in world units. */
export const POSTER_RADIUS = 8
/** Corner radius of the dialog poster box. */
export const DIALOG_RADIUS = 8
/** Fill of a cell whose artwork has not decoded yet, so a loading wall shows cards, not holes. */
export const POSTER_FILL = '#30343e'
/**
 * Corner radius, in *device* pixels, below which a cell is painted square.
 *
 * A rounded corner needs two or three device pixels to read as a curve; below that it is a
 * one-pixel notch that still costs a path, a clip and a fill for every copy on screen. At the
 * minimum zoom that is ~1600 cells, where the extra path work measured 15.7 ms per frame
 * against 5.9 ms for a plain draw — the single largest cost in that zoom range. A square cell
 * cannot be told apart from a 1.4 px corner at these sizes.
 *
 * Expressed in device pixels rather than zoom because that is what decides whether the curve
 * survives rasterisation: a 3x screen keeps its corners at the same zoom a 1x screen drops them.
 */
export const SQUARE_CORNER_BELOW_DEVICE_PX = 2
/** Vertical space between rows, in world units. */
export const ROW_GAP = 12
/** Horizontal space between posters inside a row, in world units. */
export const POSTER_GAP = 14

/** How far the camera may zoom out; below this posters get too small to recognise. */
export const MIN_ZOOM = 0.6
export const DEFAULT_WALL_ROWS = 8
/** Horizontal drift in world units per second. */
export const WALL_DRIFT = 16
/** How far the camera may zoom in. */
export const MAX_ZOOM = 3.6
/** Lowest and highest row counts the control panel offers (even numbers only). */
export const MIN_ROWS = 4
export const MAX_ROWS = 18

/**
 * Highest canvas backing ratio. A 3× phone reports `devicePixelRatio = 3`, and drawing below
 * that makes the browser upscale the whole canvas, which is what makes a wall look soft.
 */
export const MAX_CANVAS_PIXEL_RATIO = 3

/**
 * Width of the wall encode, written by `scripts/posters.ts`. Enough for the whole wall at normal
 * zoom on a 2× screen. Kept here rather than in the build script so the encode width and the
 * "when does the wall need a sharper file" threshold cannot drift apart.
 */
export const STANDARD_SOURCE_WIDTH = 900
/** Width of the detail encode; only written when a source is actually wider than this. */
export const DETAIL_SOURCE_WIDTH = 1800
/**
 * Below this many device pixels per cell the wall drops back to the wall encode. The gap to
 * `STANDARD_SOURCE_WIDTH` is hysteresis: a slow zoom must not reload the wall twice.
 */
export const DETAIL_SOURCE_EXIT = 780

/** Every duration and curve of the dialog choreography, in milliseconds. */
export const MOTION = {
  /** Fades (scrim, card surface, text) ease in and out so nothing starts or stops abruptly. */
  fadeEasing: 'cubic-bezier(0.4, 0, 0.2, 1)',
  /** Poster flight: a soft ease-in-out, accelerating out of the wall and settling into the card. */
  flightEasing: 'cubic-bezier(0.65, 0, 0.35, 1)',
  /** Hold on the bare wall after the flight starts before the backdrop fades in. */
  backdropInDelay: 300,
  scrimIn: 240,
  surfaceIn: 280,
  flightIn: 600,
  /** Wait after the backdrop before the copy appears, then its fade. */
  copyInDelay: 220,
  copyIn: 300,
  /** Close: copy out, then surfaces out, then the poster flies home. */
  copyOut: 190,
  surfaceOut: 230,
  flightOut: 540,
} as const

/**
 * Canvas backing ratio for the idle wall.
 *
 * Always the device density (capped). Zoom no longer drops the backing store: reallocating the
 * canvas when crossing 0.60× / 0.35× re-rasterises the wall and hitches, and canvas painting
 * already stays within budget at the lower zoom floor.
 *
 * @param _zoom Unused; kept so call sites stay stable.
 * @param devicePixelRatio Screen density
 */
export const canvasPixelRatioForZoom = (_zoom: number, devicePixelRatio: number): number =>
  fullCanvasPixelRatio(devicePixelRatio)

/**
 * Row height for a viewport: tall enough to read a poster, capped so a wide desktop does not
 * turn each row into a billboard. Three constraints resolve to the smallest one.
 */
export const rowHeightFor = (size: { width: number; height: number }): number =>
  Math.max(78, Math.min(176, size.width * 0.105, size.height * 0.19))

/** Canvas backing ratio at full device density (idle wall and mosaic). */
export const fullCanvasPixelRatio = (devicePixelRatio: number): number =>
  Math.min(MAX_CANVAS_PIXEL_RATIO, Math.max(1, devicePixelRatio || 1))

/**
 * Geometry of the mosaic in world units.
 *
 * The world height is fixed so the camera framing does not depend on the plan: the width follows
 * the target's aspect. Blocks are butted together — no gap between them and no corner radius —
 * which is what makes the portrait read as one image rather than a grid of cards.
 */
export const MOSAIC_WORLD_HEIGHT = 6400
/**
 * Share of the viewport the finished portrait fills. Fixed on purpose: the camera pulls back to
 * the same framing whatever the zoom was when the visitor pressed the button.
 */
export const MOSAIC_FIT = { width: 0.66, height: 0.76 } as const
/**
 * Width of the low-resolution portrait, in pixels.
 *
 * The whole portrait, used while the visitor is looking at the figure as a whole. The same file
 * backs the downloaded PNG, so one number keeps the export identical to the screen. At 4096 px
 * across 4 131 world units it is 1:1 on a 2× screen up to zoom ≈ 0.50.
 */
export const PORTRAIT_IMAGE_WIDTH = 4096
/**
 * Width of the tiled high-resolution portrait, in pixels.
 *
 * Zoomed in, the whole portrait is never on screen, so the detail lives in tiles: only the tiles
 * under the viewport are drawn and, more importantly, only those are downloaded. At 8 192 px across
 * 4 131 world units this is 2 px per world unit — 1:1 on a 2× screen at zoom 1.0, and about 1.6×
 * upscaled where the per-block tier takes over.
 *
 * Twice this level (12 288) was tried and abandoned: the build takes minutes, the tiles total
 * ~36 MB, and a single zoom step could pull in 10 MB of them.
 */
export const PORTRAIT_TILE_LEVEL_WIDTH = 8192
/** Grid the high-resolution level is cut into: columns, then rows. */
export const PORTRAIT_TILE_GRID = { columns: 2, rows: 3 } as const
/**
 * Zoom at which the low-resolution portrait hands over to the tiled one.
 *
 * At 4096 px the whole-portrait image is 1:1 around zoom 0.50; the tiles are 3 px per world unit,
 * so they stay sharp (downscaled, in fact) far past that. Switching at 0.75 keeps the single image
 * inside ~1.5× upscale and means the first tiles fetched are only the few under the viewport.
 */
export const PORTRAIT_IMAGE_MAX_ZOOM = 0.75
/** Zoom below which the single image is used again; the gap is hysteresis. */
export const PORTRAIT_IMAGE_EXIT_ZOOM = 0.62
/**
 * Zoom at which tiles hand over to painting blocks.
 *
 * Tiles are 2 px per world unit, so past ~1.6 they start to show. By then about three thousand
 * blocks are on screen, which is what makes the per-block path affordable again: its cost grows with
 * visible area over block area, so it is expensive at moderate zoom (thousands of small tiles) and
 * cheap here. This is the tier that stays sharp at the new maximum zoom.
 */
export const PORTRAIT_TILE_MAX_ZOOM = 1.6
/** Zoom below which tiles are used again; the gap is hysteresis. */
export const PORTRAIT_TILE_EXIT_ZOOM = 1.35
/** Portrait playback rate and transition timings (milliseconds). */
export const MOSAIC_MOTION = {
  /** Shared playback and compiled flight rate. Export sampling stays independent. */
  playbackFps: 60,
  /** Default assembly duration in seconds and rim density relative to the opening wall. */
  fillSeconds: 9.39,
  flightEdgeDensity: 0.0039,
  /** How long the live wall keeps showing under the entrance's first frames. */
  wallFade: 280,
  /** Leaving the portrait is a fade back to the wall, not a reversed assembly. */
  exitOut: 420,
  /**
   * Time constant of the camera's eased pull-back. Much slower than the wall's own zoom
   * response: the brief is that the view *gradually* becomes the fixed mosaic framing.
   */
  zoomResponse: 320,
  exitZoomResponse: 240,
} as const

