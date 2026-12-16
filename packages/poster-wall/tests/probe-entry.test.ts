import { beforeAll, describe, expect, test } from 'vitest'
import { rebuildPosters, currentPlan, streamPostersOf } from '../src/lab/data/posters'
import { buildLabScene, cameraFor, computeFraming } from '../src/lab/scene'
import { normalizeOptions } from '../src/lab/shared/normalize'
import { readGeneratedPosters } from '../scripts/posters'
import { generateMosaic, planGeometry, planSlots } from '../scripts/mosaic'
import { MOSAIC_FIT } from '../src/wall/config'
import type { Poster } from '../src/wall/types'

describe('wall flyer entry (no lander soft-open)', () => {
  const viewport = { width: 1280, height: 720 }
  beforeAll(async () => {
    const mosaic = await generateMosaic(process.cwd())
    const slotPlan = planSlots(mosaic)
    const meta = planGeometry(mosaic)
    const posters = (await readGeneratedPosters(process.cwd())) as unknown as Poster[]
    const options = normalizeOptions()
    const scene = buildLabScene(posters, options, viewport)
    const picture = { rows: meta.rows, aspect: meta.aspect, share: { ...MOSAIC_FIT } }
    const framing = computeFraming(viewport, scene, options, picture)
    rebuildPosters({ scene, camera: cameraFor(framing, options, viewport), viewport, slotPlan, options })
  }, 240_000)

  test('wall flyers launch at 0; first arrive near assembleProgress', () => {
    const plan = currentPlan()!
    const options = normalizeOptions()
    const frameCount = Math.max(1, Math.ceil(plan.durationSeconds * 60) - 1)
    const stream = streamPostersOf()
    expect(stream.length).toBe(plan.slots.length)
    for (const record of stream.slice(0, 200)) {
      expect(record.launch).toBe(0)
    }
    const firstArrive = Math.min(...stream.map((record) => record.arrive))
    const assembleFrame = Math.round(options.assembleProgress * frameCount)
    const firstFrame = Math.round(firstArrive * frameCount)
    expect(firstFrame).toBeGreaterThanOrEqual(assembleFrame - 5)
    expect(firstFrame).toBeLessThanOrEqual(assembleFrame + 25)
  })
})
