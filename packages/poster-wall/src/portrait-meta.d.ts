/**
 * Types for the `virtual:portrait-meta` module.
 *
 * Hand-written and committed for the same reason as `virtual:posters`: the module only exists while
 * Vite runs, so type checking a fresh clone still needs the contract.
 */
declare module 'virtual:portrait-meta' {
  /**
   * Geometry of the portrait plan, without any of its rendered assets.
   *
   * `bandHeight` is the height of one band — i.e. of one poster — in the plan's own pixels, and
   * `rows` is how many of them stack over the picture. That pair is what tells the animation lab
   * how big a poster is inside the finished picture.
   */
  export const meta: {
    /** Plan size in its own pixels. */
    width: number
    height: number
    /** Height of one poster band, in plan pixels. */
    bandHeight: number
    /** Posters stacked over the picture's height. */
    rows: number
    /** Picture width ÷ height. */
    aspect: number
    /** Bands in the plan; equal to `rows` unless the last band was rounded. */
    bands: number
  }
}
