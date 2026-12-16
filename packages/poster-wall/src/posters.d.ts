/**
 * Types for the `virtual:posters` module.
 *
 * Hand-written and committed on purpose. The module itself only exists while Vite runs, so a
 * fresh clone — where `src/generated/` has not been produced yet — would otherwise fail type
 * checking with "Cannot find module 'virtual:posters'". This file is the contract; the plugin
 * only has to satisfy it.
 */
declare module 'virtual:posters' {
  import type { Poster } from './wall/types'
  /** Wall poster kinds shared with the site poster wall. */
  export const posters: Poster[]
  /** Mosaic artwork used to paint filled slots. */
  export const mosaicPosters: Poster[]
}
