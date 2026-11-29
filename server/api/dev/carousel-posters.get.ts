import { listDevCarouselPosters } from '../../utils/dev-carousel-posters.ts'

/** Lists every mapped tour poster for the carousel Y-offset tuner. */
export default defineEventHandler(() => {
  return { posters: listDevCarouselPosters() }
})
