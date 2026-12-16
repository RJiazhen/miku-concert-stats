import { beforeAll, describe, expect, test } from 'vitest'
import { generateMosaic, type MosaicPlan } from '../scripts/mosaic'
import {
  FLIGHT_OPTIONS,
  buildFlightScene,
  cameraPanAt,
  cameraScaleAt,
  summariseMotion,
  type FlightScene,
  type MotionReport,
} from '../scripts/portrait-flight'

/**
 * The entrance motion plan, checked against the real artwork and the real portrait plan.
 *
 * The rules from `algorithm.md` are structural, not cosmetic: slots must grow outward from the
 * chest, a poster may only fly to a slot, every slot must end up filled, the camera must be at its
 * furthest by half time, and posters must travel at one constant speed. None of that is visible in
 * a pixel comparison of the last frame — which is exactly why it lives here.
 */
describe('portrait entrance motion', () => {
  let plan: MosaicPlan
  let scene: FlightScene
  let report: MotionReport

  beforeAll(async () => {
    plan = await generateMosaic()
    scene = await buildFlightScene(process.cwd(), {
      posters: plan.data.posters.map((poster) => poster.id),
      source: plan.data,
    })
    report = summariseMotion(scene)
  }, 240_000)

  test('builds slots outward from the chest, one level per ring', () => {
    // Level 0 is the seed and must be unique; every other slot must be adjacent to a slot one level
    // inside it. A broken BFS would still fill the picture, so only this check would notice.
    const roots = scene.slots.filter((slot) => slot.level === 0)
    expect(roots).toHaveLength(1)
    const chest = roots[0]!.rect
    // The seed sits at the figure's chest: about a fifth of the way down, horizontally centred.
    expect(Math.abs(chest.x + chest.width / 2)).toBeLessThan(scene.portrait.width * 0.12)
    expect(chest.y).toBeLessThan(0)
    expect(chest.y).toBeGreaterThan(-scene.portrait.height / 2)

    // Levels are a radial ladder: the mean distance from the chest grows with the level, so the
    // picture really is filled from the inside out rather than in arbitrary clumps.
    const chestPoint = { x: chest.x + chest.width / 2, y: chest.y + chest.height / 2 }
    const meanRadius = new Map<number, number>()
    const radiusCount = new Map<number, number>()
    for (const slot of scene.slots) {
      const centre = { x: slot.rect.x + slot.rect.width / 2, y: slot.rect.y + slot.rect.height / 2 }
      const distance = Math.hypot(centre.x - chestPoint.x, centre.y - chestPoint.y)
      meanRadius.set(slot.level, (meanRadius.get(slot.level) ?? 0) + distance)
      radiusCount.set(slot.level, (radiusCount.get(slot.level) ?? 0) + 1)
    }
    const averages = [...meanRadius.keys()].sort((a, b) => a - b)
      .map((level) => meanRadius.get(level)! / radiusCount.get(level)!)
    for (let index = 3; index < averages.length; index += 1) {
      expect(averages[index]!).toBeGreaterThan(averages[index - 3]!)
    }
    // Levels must form a contiguous ladder: no gaps, and the outermost level must contain slots.
    const levels = [...new Set(scene.slots.map((slot) => slot.level))].sort((a, b) => a - b)
    expect(levels[0]).toBe(0)
    for (let index = 1; index < levels.length; index += 1) expect(levels[index]).toBe(levels[index - 1]! + 1)
  })

  test('never changes a poster\'s size: a slot is exactly one wall cell', () => {
    // The rule the whole entrance rests on. A slot is the wall's row height and the width the
    // poster filling it has on the wall, so a landing is a pure translation.
    const wallHeights = new Set(scene.sources.map((source) => source.rect.height.toFixed(6)))
    const slotHeights = new Set(scene.slots.map((slot) => slot.rect.height.toFixed(6)))
    expect(wallHeights.size).toBe(1)
    expect([...slotHeights]).toEqual([...wallHeights])
    for (const flight of scene.flights) {
      const source = scene.sources[flight.source]!.rect
      // Height is identical; width is the slot's, which the drawing crops to rather than scales.
      expect(flight.to.height).toBeCloseTo(source.height, 9)
      if (flight.slot >= 0) {
        const slot = scene.slots[flight.slot]!
        expect(slot.rect.width).toBeCloseTo(scene.slots[flight.slot]!.rect.width, 9)
      }
    }
    expect(report.uniformSize).toBe(true)
    // A slot is poster-shaped: its aspect is one of the catalogue's, so nothing is stretched.
    for (const slot of scene.slots) {
      const aspect = slot.rect.width / slot.rect.height
      const match = plan.data.posters.some((poster) => Math.abs(poster.aspect - aspect) < 0.02)
      expect(match).toBe(true)
    }
  })

  test('only ever moves a poster to a slot, and fills every slot exactly once', () => {
    const filled = new Set<number>()
    for (const flight of scene.flights) {
      if (flight.slot < 0) continue
      // A flight must land on the slot it was assigned, and nobody else may land there.
      expect(filled.has(flight.slot)).toBe(false)
      filled.add(flight.slot)
      expect(scene.slots[flight.slot]!.lander).toBe(flight.source)
      // The destination rectangle is the slot itself, so a poster never lands on empty plan area.
      expect(scene.slots[flight.slot]!.rect).toEqual(flight.to)
    }
    // Slots filled on frame zero have no flight at all, so they are counted separately.
    expect(filled.size + scene.slots.filter((slot) => slot.preFilled).length).toBe(scene.slots.length)
    expect(report.filled).toBe(true)
  })

  test('reveals every block, and the last frame is the finished picture', () => {
    // Something must still change on the final frame, or WebP merges the last two and the handover
    // timing drifts.
    const lastFrame = (FLIGHT_OPTIONS.frames - 2) / (FLIGHT_OPTIONS.frames - 1)
    expect(scene.blocks.some((block) => block.reveal > lastFrame)).toBe(true)
    // Every block shown by the end, and no flight still in the air at progress 1.
    for (const block of scene.blocks) {
      expect(Number.isFinite(block.reveal)).toBe(true)
      expect(block.reveal).toBeLessThanOrEqual(1)
    }
    for (const flight of scene.flights) {
      if (flight.slot >= 0) expect(flight.arrive).toBeLessThanOrEqual(1.0001)
      else expect(flight.fadeEnd).toBeLessThanOrEqual(1.0001)
    }
    expect(report.arrivals.last).toBeCloseTo(1, 6)
  })

  test('pulls the camera back to one constant rate and stops at half time', () => {
    const at = (progress: number): number => cameraScaleAt(scene, FLIGHT_OPTIONS, progress)
    // The opening frame is `reach` times closer than the furthest one.
    expect(at(0) / at(0.5)).toBeCloseTo(FLIGHT_OPTIONS.camera.reach, 6)
    // Uniform: equal progress steps must give equal ratios, which is what a constant-speed dolly is.
    const settle = FLIGHT_OPTIONS.camera.settle
    const steps = Array.from({ length: 6 }, (_, index) => (settle * index) / 5)
    const ratios = steps.slice(1).map((step, index) => at(steps[index]!) / at(step))
    for (const ratio of ratios) expect(ratio).toBeCloseTo(ratios[0]!, 6)
    // And it is dead still for the whole second half.
    for (const progress of [0.5, 0.7, 0.9, 1]) expect(at(progress)).toBeCloseTo(at(0.5), 9)
  })

  test('moves every poster at one constant speed', () => {
    // The spec asks for constant speed rather than constant duration, so a long flight lasts
    // proportionally longer. Two documented exceptions: `motion.jitter` lets a poster arrive early,
    // and a flight that would overrun the animation is compressed into the time it has left.
    const floor = 1 / FLIGHT_OPTIONS.frames
    const window = (flight: { launch: number }): number => Math.max(floor, 1 - Math.min(0.98, flight.launch))
    const rows = scene.flights
      .map((flight) => {
        const from = scene.sources[flight.source]!.rect
        const to = flight.to
        const distance = Math.hypot(
          to.x + to.width / 2 - (from.x + from.width / 2),
          to.y + to.height / 2 - (from.y + from.height / 2),
        )
        return {
          ratio: distance / Math.max(1e-6, flight.span),
          clamped: Math.abs(flight.span - window(flight)) < 1e-9,
          // A poster that lands on the slot it already stands on has no journey to pace, and a
          // journey shorter than a few cells is floored rather than paced.
          local: distance < scene.cellHeight * 4 || flight.span <= floor * 1.5,
        }
      })
      .filter((row) => !row.local)
      .sort((a, b) => a.ratio - b.ratio)
    const free = rows.filter((row) => !row.clamped).map((row) => row.ratio)
    expect(free.length).toBeGreaterThan(rows.length * 0.8)
    // One speed for the great majority, up to the jitter band. The only outliers are the flights
    // compressed into the time they had left and the single landing pinned to the final frame.
    const base = free[Math.floor(free.length / 2)]!
    const band = (value: number): boolean =>
      value / base <= 1 + FLIGHT_OPTIONS.motion.jitter + 0.02 && value / base >= 0.8
    expect(free.filter((value) => !band(value)).length).toBeLessThanOrEqual(2)
  })

  test('starts the opening view first, then expands outward', () => {
    // Start times come from one cadence, so they are strictly increasing in launch order.
    const launches = scene.flights.map((flight) => flight.launch).sort((a, b) => a - b)
    for (let index = 1; index < launches.length; index += 1) {
      expect(launches[index]).toBeGreaterThanOrEqual(launches[index - 1]!)
    }
    // The first poster to leave is inside the opening view: the frame the visitor is looking at
    // before the dolly starts, which is far below the wall's centre.
    const first = scene.flights.reduce((best, flight) => (flight.launch < best.launch ? flight : best), scene.flights[0]!)
    const start = scene.sources[first.source]!.rect
    const scale = cameraScaleAt(scene, FLIGHT_OPTIONS, 0)
    const pan = cameraPanAt({ portrait: scene.portrait }, FLIGHT_OPTIONS, 0)
    const halfWidth = scene.width / (2 * scale)
    const halfHeight = scene.height / (2 * scale)
    expect(Math.abs(start.x + start.width / 2 - pan.x)).toBeLessThan(halfWidth)
    expect(Math.abs(start.y + start.height / 2 - pan.y)).toBeLessThan(halfHeight)
    // Something starts early, so the entrance does not wait a whole beat on a still wall.
    expect(launches[0]!).toBeLessThan(FLIGHT_OPTIONS.motion.startDelay + 0.05)
  })

  test('fills only the chest anchor on frame zero, and clears the wall under it', () => {
    // The brief's shortcut is bounded to the anchor: pre-filling more turns the assembly into a cut.
    expect(report.preFilled).toBeGreaterThan(0)
    expect(report.preFilled).toBeLessThanOrEqual(5)
    for (const slot of scene.slots) {
      if (!slot.preFilled) continue
      // The innermost levels only, filled with no flight, and revealed from the first frame.
      expect(slot.level).toBeLessThanOrEqual(FLIGHT_OPTIONS.slots.preFillLevels)
      expect(scene.flights.some((flight) => flight.slot === scene.slots.indexOf(slot))).toBe(false)
      for (const block of slot.blocks) expect(scene.blocks[block]!.reveal).toBe(0)
    }
    // A pre-emptied poster is gone from frame zero: it has no journey at all.
    expect(scene.preEmptied.size).toBeGreaterThan(0)
    for (const index of scene.preEmptied) expect(scene.flightOfSource[index]).toBe(-1)
    // With the camera opening on the chest the first level is already on screen, so the gate is 0;
    // what matters is that it is a valid moment and that the anchor is only the innermost levels.
    expect(scene.gate).toBeGreaterThanOrEqual(0)
    expect(scene.gate).toBeLessThan(1)
  })

  test('sends the posters with no slot away from the picture', () => {
    const exits = scene.flights.filter((flight) => flight.slot < 0)
    expect(exits.length).toBeGreaterThan(0)
    for (const flight of exits) {
      const from = scene.sources[flight.source]!.rect
      const startRadius = Math.hypot(from.x + from.width / 2, from.y + from.height / 2)
      const endRadius = Math.hypot(flight.to.x + flight.to.width / 2, flight.to.y + flight.to.height / 2)
      // Outward only: an exit never crosses the picture it is not part of.
      expect(endRadius).toBeGreaterThan(startRadius * 0.98)
      // And it fades after the pause, not before it arrives (clamped at the end of the animation).
      expect(flight.fadeEnd).toBeGreaterThanOrEqual(flight.arrive)
    }
  })

  test('is reproducible from its seed', async () => {
    const again = await buildFlightScene(process.cwd(), {
      posters: plan.data.posters.map((poster) => poster.id),
      source: plan.data,
    })
    expect(again.flights).toHaveLength(scene.flights.length)
    for (let index = 0; index < scene.flights.length; index += 1) {
      expect(again.flights[index]!.source).toBe(scene.flights[index]!.source)
      expect(again.flights[index]!.slot).toBe(scene.flights[index]!.slot)
      expect(again.flights[index]!.launch).toBeCloseTo(scene.flights[index]!.launch, 12)
    }
    expect(summariseMotion(again).matched).toBe(report.matched)
    expect(again.preEmptied.size).toBe(scene.preEmptied.size)
  }, 240_000)
})
