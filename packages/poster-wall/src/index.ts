/**
 * Public surface of the poster-wall package.
 *
 * The Nuxt wall and the debug server both import from here so scrolling,
 * painting, and assembly stay one implementation.
 */

export { PosterWall, type WallHost } from './wall/wall'
export { paintWall, paintPosterCell } from './wall/renderer'
export { buildRows, clampRowCount, stackPeriodOf } from './wall/layout'
export { PosterImages } from './wall/images'
export { snapshotPoster } from './wall/geometry'
export type { DrawnPoster, Poster, Row, WallSettings } from './wall/types'
export { setupFrame, renderFrame, clearFilledTierCache } from './lab/render/frame'
