/**
 * Shape of the data the wall paints.
 *
 * These are plain records, not classes: the renderer reads them every frame and the
 * click hit-test reuses the records it just produced, so allocating once per painted copy
 * keeps a 60 fps loop free of garbage.
 */

/** One artwork as the build wrote it into `generated/posters.json`. */
export type Poster = {
  id: string
  /** Content identity shared by separate tours using the same artwork. */
  posterKey?: string
  /** Poster title from the file name; the tour label replaces it when one exists. */
  title: string
  /** 900 px encode used by the wall at normal zoom. */
  src: string
  /** 1800 px encode, present only when the original had more pixels than the wall file. */
  srcHigh?: string
  /** Width ÷ height of the served file, so the cell and the dialog share one ratio. */
  aspect: number
  /**
   * Average colour of the artwork (0–255), when known.
   *
   * Lab farthest LOD paints this solid instead of a thumb; mosaic plans always carry it.
   */
  fill?: [number, number, number]
}

/** Which family a row belongs to; the two families alternate down the wall. */
export type RowKind = 'portrait' | 'landscape'

/** One poster placed inside its row, with the x offset and width the row gave it. */
export type RowPoster = Poster & { x: number; width: number }

/**
 * One horizontally repeating row.
 *
 * The row's sequence repeats forever with `period` as the world-space length of one
 * full cycle, which is what lets the painter draw an infinite wall from a finite list.
 */
export type Row = {
  index: number
  kind: RowKind
  posters: RowPoster[]
  /** World-space length of one repeat: the sum of cell widths plus the gaps. */
  period: number
  /** Drift speed in world units per second, before alternate directions are applied. */
  speed: number
  /** Widest cell in the row, used to bound the visible copies. */
  maxPosterWidth: number
  /** Centre of the first cell in row-local x, used to bound the visible copies. */
  minCellCenter: number
  /** Centre of the last cell in row-local x, used to bound the visible copies. */
  maxCellCenter: number
}

/**
 * One painted copy of a poster, in screen space.
 *
 * The renderer rebuilds these every frame, **in place**: one record object per painted slot is
 * reused and rewritten. Anything that keeps a record past the current frame (the dialog keeps
 * the clicked one for the whole flight) must copy it first — see `snapshotPoster`.
 */
export type DrawnPoster = {
  poster: Poster
  /** Row index, so opening a poster can freeze just that row. */
  row: number
  /** Unique key of this copy (`tile:row:copy:poster`), used to hide one lifted cell. */
  key: string
  centerX: number
  centerY: number
  width: number
  height: number
  /** Screen-space tilt in radians, so hit-testing can un-rotate the point. */
  angle: number
  radius: number
}

/** The part of a painted copy the flight needs: where and how big the clicked cell was. */
export type SourceBox = Pick<DrawnPoster, 'centerX' | 'centerY' | 'width' | 'height' | 'angle' | 'radius'>

/** Layout box of the flying image; it rests on the dialog box and is transformed from there. */
export type FlightBox = { left: number; top: number; width: number; height: number; radius: number }

/** A point in CSS pixels, relative to the viewport. */
export type Point = { x: number; y: number }

/** CSS size of the wall viewport. */
export type ViewportSize = { width: number; height: number }

/** Which encode the wall draws from: the 900 px wall file or the 1800 px detail file. */
export type SourceTier = 'standard' | 'detail'

/** The three values the control panel owns. */
export type WallSettings = { rowCount: number; speed: number; tilt: number }

/**
 * One band of the portrait, as the build wrote it.
 *
 * The portrait is packed as horizontal bands of complete posters. A band knows its own geometry,
 * and each block inside it is just "which poster" and "where it starts" — the width follows from
 * the poster's aspect, so it is not stored. That keeps the plan small enough to ship even at high
 * density: a block is two numbers instead of six.
 */
export type MosaicBand = {
  /** Top edge of the band, in target pixels. */
  top: number
  /** Height of the band, in target pixels; the same for every block in it. */
  height: number
  /** One entry per block: poster index, then its left edge in target pixels. */
  blocks: [poster: number, left: number][]
}

/** One poster as the plan refers to it. */
export type MosaicPoster = {
  id: string
  /** Width ÷ height of the served encode, so a block's width follows its band's height. */
  aspect: number
  /**
   * Average colour of the artwork, 0–255.
   *
   * Used while the poster is still decoding, so the portrait is never a hole. Nothing is ever
   * painted *over* artwork that has decoded — an earlier version blended the target colour over
   * every block, which made zoomed-in artwork the wrong colour.
   */
  fill: [number, number, number]
}

/** The whole generated plan behind the mosaic. */
export type MosaicSource = {
  /** Size of the target the plan was packed against, in plan pixels. */
  size: [width: number, height: number]
  /** Every poster the plan can refer to, indexed by the numbers in `bands`. */
  posters: MosaicPoster[]
  /** Bands top to bottom; together they cover the target. */
  bands: MosaicBand[]
}

/** One block resolved against the poster list and placed in world space. */
export type MosaicBlock = {
  /** Poster index in the plan, kept so a hit can be matched back to the plan. */
  index: number
  /** Left edge in plan pixels, kept so a block can be identified across frames. */
  left: number
  top: number
  poster: Poster
  /** The artwork's average colour, used as the placeholder while it decodes. */
  fill: [number, number, number]
  /** World-space left edge and top edge. */
  x: number
  y: number
  width: number
  height: number
}

/** The mosaic resolved into the world the camera looks at, centred on the world origin. */
export type Mosaic = {
  /** World width and height of the whole arrangement. */
  width: number
  height: number
  blocks: MosaicBlock[]
}

/** One detail tile of the portrait, as the build published it. */
export type PortraitTileSource = {
  /** Resolved asset URL. */
  url: string
  /** Rectangle in the high-resolution level's own pixels. */
  x: number
  y: number
  width: number
  height: number
}

/** The prerendered portrait, its recorded flights, and the detail tiles. */
export type PortraitAssets = {
  /** Average-fill layer for the far end of the assembly. */
  solid: string
  /** The whole portrait at low resolution, transparent where the target is transparent. */
  image: string
  /** The recorded flight into the portrait, played once. */
  intro: string
  /** High-resolution tiles, fetched only when the view needs them. */
  tiles: PortraitTileSource[]
  /** Length of the recorded entrance, in milliseconds, as it was encoded. */
  introMs: number
  /** How much wider the animation's frame is than the portrait. */
  margin: number
}
