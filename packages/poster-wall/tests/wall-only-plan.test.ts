import { beforeAll, describe, expect, test } from 'vitest'
import { rebuildPosters, currentPlan, streamPostersOf } from '../src/lab/data/posters'
import { buildLabScene, cameraFor, computeFraming } from '../src/lab/scene'
import { normalizeOptions } from '../src/lab/shared/normalize'
import { readGeneratedPosters } from '../scripts/posters'
import { generateMosaic, planGeometry, planSlots } from '../scripts/mosaic'
import { MOSAIC_FIT } from '../src/wall/config'
import type { Poster } from '../src/wall/types'

describe('wall-only assembly plan', () => {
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
    rebuildPosters({
      scene,
      camera: cameraFor(framing, options, viewport),
      viewport,
      slotPlan,
      options,
    })
  }, 240_000)

  test('wall flyers fill every slot; opening scatter is the only other poster layer', () => {
    const plan = currentPlan()!
    expect(streamPostersOf().length).toBe(plan.slots.length)
    for (const slot of plan.slots) {
      expect(slot.lander).toBeGreaterThanOrEqual(0)
      const flyer = plan.stream[slot.lander]!
      expect(flyer.poster).toBeGreaterThanOrEqual(0)
      expect(flyer.slot).toBe(plan.slots.indexOf(slot))
      expect(flyer.launch).toBe(0)
      expect(flyer.arrive).toBeGreaterThan(flyer.launch)
      expect(Number.isFinite(slot.fillAt)).toBe(true)
    }
    expect(plan.report.openingPosters).toBe(plan.opening.length)
    for (const poster of plan.opening) {
      expect(poster.arrive).toBeGreaterThan(0)
      expect(Number.isFinite(poster.targetX)).toBe(true)
      expect(Number.isFinite(poster.targetY)).toBe(true)
    }
  })
})
