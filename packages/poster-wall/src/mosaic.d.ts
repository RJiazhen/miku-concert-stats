/**
 * Types for the `virtual:mosaic` module.
 *
 * Hand-written and committed for the same reason as `virtual:posters`: the module only exists
 * while Vite runs, so a fresh clone — where nothing has been generated yet — would otherwise
 * fail type checking. The plugin only has to satisfy this contract.
 */
declare module 'virtual:mosaic' {
  import type { MosaicSource, PortraitTileSource } from './wall/types'
  /** The portrait plan, generated from `mosaic-source/` and the poster artwork. */
  export const mosaic: MosaicSource
  /** The low-resolution portrait, transparent where the target is transparent. */
  export const portraitImage: string
  export const portraitSolid: string
  /** The recorded flight into the portrait, played once. */
  export const portraitIntro: string
  /** Detail tiles covering the portrait at high resolution, fetched on demand. */
  export const portraitTiles: PortraitTileSource[]
  /** Length of the recorded entrance, in milliseconds. */
  export const portraitIntroMs: number
  /** How much wider the animation's frame is than the portrait. */
  export const portraitMargin: number
}
