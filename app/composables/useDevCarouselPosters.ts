/** One poster row from `/api/dev/carousel-posters`. */
export type DevCarouselPosterRow = {
  tourId: string
  tourName: string
  posterIndex: number
  src: string
  originalSrc: string
  sourceLabel: string
  carouselYPercent: number
  /** Newest catalog/planned stop date; used for newest-first ordering. */
  sortDate: string
}

/** Loads every mapped tour poster for the Y-offset tuner. */
export const fetchDevCarouselPosters = async (): Promise<DevCarouselPosterRow[]> => {
  const response = await $fetch<{ posters: DevCarouselPosterRow[] }>('/api/dev/carousel-posters')
  return response.posters
}

/**
 * Saves one poster’s carousel Y percent to `data/tour-posters.json` via the
 * dev-only API and returns the clamped value that was written.
 */
export const patchDevCarouselPosterY = async (
  tourId: string,
  posterIndex: number,
  carouselYPercent: number,
): Promise<number> => {
  const response = await $fetch<{ carouselYPercent: number }>('/api/dev/carousel-posters', {
    method: 'PATCH',
    body: { tourId, posterIndex, carouselYPercent },
  })
  return response.carouselYPercent
}
