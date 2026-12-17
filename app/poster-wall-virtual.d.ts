/**
 * Virtual modules produced by the poster-wall Vite plugin.
 *
 * Declared here so the Nuxt app typechecks before generated assets exist.
 */

declare module 'virtual:mosaic' {
  import type { MosaicSource, PortraitTileSource } from '../packages/poster-wall/src/wall/types'
  export const mosaic: MosaicSource
  export const portraitImage: string
  export const portraitSolid: string
  export const portraitIntro: string
  export const portraitTiles: PortraitTileSource[]
  export const portraitIntroMs: number
  export const portraitMargin: number
}

declare module 'virtual:portrait-slots' {
  export const slots: unknown
}

declare module 'virtual:portrait-meta' {
  export const meta: {
    width: number
    height: number
    bandHeight: number
    rows: number
    aspect: number
    bands: number
  }
}

declare module 'virtual:assembly-cache-key' {
  export const assemblyCacheSchema: number
  export const assemblyContentFingerprint: string
}

declare module 'virtual:posters' {
  import type { Poster } from '../packages/poster-wall/src/wall/types'
  export const posters: Poster[]
  export const mosaicPosters: Poster[]
}
