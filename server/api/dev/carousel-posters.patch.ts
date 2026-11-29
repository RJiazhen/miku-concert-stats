import { patchDevCarouselPosterY } from '../../utils/dev-carousel-posters.ts'

type PatchBody = {
  tourId?: string
  posterIndex?: number
  carouselYPercent?: number
}

/** Persists one poster’s carousel Y percent into `data/tour-posters.json`. */
export default defineEventHandler(async (event) => {
  const body = await readBody<PatchBody>(event)
  const tourId = body.tourId?.trim()
  if (!tourId) {
    throw createError({ statusCode: 400, statusMessage: 'tourId is required' })
  }
  if (body.posterIndex == null || !Number.isInteger(body.posterIndex)) {
    throw createError({ statusCode: 400, statusMessage: 'posterIndex must be an integer' })
  }
  if (body.carouselYPercent == null) {
    throw createError({ statusCode: 400, statusMessage: 'carouselYPercent is required' })
  }
  const result = patchDevCarouselPosterY(tourId, body.posterIndex, body.carouselYPercent)
  return { tourId, posterIndex: body.posterIndex, ...result }
})
