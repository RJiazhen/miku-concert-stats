import { describe, expect, test } from 'vitest'
import { assignOpeningByProgress, assignWallCells, quotaByProgress, synthesizeOutsideFlights } from '../src/lab/data/plan/wall-assign'
import type { WallLatticeCell } from '../src/lab/data/plan/wall-lattice'
import {
  cellInDisk,
  LATTICE_CENTER,
  latticeSeedRadiusOf,
} from '../src/lab/data/plan/wall-lattice'
import type { SlotRecord } from '../src/lab/data/plan/types'

/**
 * 构造测试用墙格。
 *
 * @param poster 图种
 * @param key 稳定键
 * @param x 世界 x
 * @param y 世界 y
 */
const cell = (
  poster: number,
  key: string,
  x = 0,
  y = 0,
): WallLatticeCell => ({
  poster,
  x,
  y,
  width: 10,
  height: 10,
  key,
})

/**
 * 构造测试槽位。
 *
 * @param poster 图种
 */
const slot = (poster: number): SlotRecord => ({
  poster,
  x: 1,
  y: 1,
  width: 10,
  height: 10,
  level: 0,
  lander: -1,
  fillAt: Number.POSITIVE_INFINITY,
})

describe('assignWallCells', () => {
  test('keeps opening keys as scatter when fill progress is below the gate', () => {
    const cells = [
      cell(0, 'open-a'),
      cell(0, 'open-b'),
      cell(0, 'pool-0'),
      cell(1, 'pool-1a'),
      cell(1, 'pool-1b'),
      cell(2, 'extra'),
    ]
    const openingKeys = new Set(['open-a', 'open-b'])
    const slots = [slot(0), slot(1), slot(1)]
    const fillOrder = [0, 1, 2]
    const result = assignWallCells(cells, openingKeys, slots, fillOrder, undefined, {
      minProgress: 1,
      arriveOfRank: () => 0.2,
    })
    expect(result.opening).toHaveLength(2)
    expect(result.flights).toHaveLength(3)
    expect(result.flights.every((f) => !openingKeys.has(f.cell.key))).toBe(true)
    expect(result.flights.map((f) => f.cell.poster).sort()).toEqual([0, 1, 1])
    expect(result.shortfall.size).toBe(0)
    expect(result.discarded).toBeGreaterThanOrEqual(1)
  })

  test('late ranks may match opening cells; early ranks may not', () => {
    const open = cell(0, 'open-only', 0, 0)
    const far = cell(0, 'far-pool', 900, 900)
    const openingKeys = new Set(['open-only'])
    const early = { ...slot(0), x: 0, y: 0 }
    const late = { ...slot(0), x: 0, y: 0 }
    const arrive = (rank: number): number => (rank === 0 ? 0.2 : 0.7)
    const result = assignWallCells(
      [open, far],
      openingKeys,
      [early, late],
      [0, 1],
      undefined,
      { minProgress: 0.5, arriveOfRank: arrive },
    )
    expect(result.flights).toHaveLength(2)
    const earlyFlight = result.flights.find((f) => f.rank === 0)
    const lateFlight = result.flights.find((f) => f.rank === 1)
    expect(earlyFlight?.cell.key).toBe('far-pool')
    expect(lateFlight?.cell.key).toBe('open-only')
    expect(result.opening).toHaveLength(0)
  })

  test('late ranks prefer opening cells over non-opening of the same type', () => {
    const open = cell(0, 'open-a', 0, 0)
    const other = cell(0, 'outer-a', 10, 10)
    const result = assignWallCells(
      [other, open],
      new Set(['open-a']),
      [slot(0)],
      [0],
      undefined,
      { minProgress: 0.5, arriveOfRank: () => 0.7 },
    )
    expect(result.flights).toHaveLength(1)
    expect(result.flights[0]!.cell.key).toBe('open-a')
    expect(result.discarded).toBe(1)
  })

  test('opening-only pool shortfalls early ranks below the gate', () => {
    const open = cell(0, 'open-a')
    const result = assignWallCells(
      [open],
      new Set(['open-a']),
      [slot(0)],
      [0],
      undefined,
      { minProgress: 0.5, arriveOfRank: () => 0.1 },
    )
    expect(result.flights).toHaveLength(0)
    expect(result.shortfall.get(0)).toBe(1)
    expect(result.opening).toHaveLength(1)
  })

  test('records shortfall when a type is missing', () => {
    const cells = [cell(0, 'only-0')]
    const result = assignWallCells(cells, new Set(), [slot(1)], [0])
    expect(result.flights).toHaveLength(0)
    expect(result.shortfall.get(1)).toBe(1)
  })

  test('near-match first ranks only accept cells within radius of the slot', () => {
    const near = cell(0, 'near', 5, 5)
    const far = cell(0, 'far', 500, 500)
    const target = { ...slot(0), x: 0, y: 0 }
    const result = assignWallCells(
      [far, near],
      new Set(),
      [target],
      [0],
      { count: 1, radius: 50 },
    )
    expect(result.flights).toHaveLength(1)
    expect(result.flights[0]!.cell.key).toBe('near')
  })

  test('near-match shortfall when only far cells exist', () => {
    const far = cell(0, 'far', 500, 500)
    const target = { ...slot(0), x: 0, y: 0 }
    const result = assignWallCells([far], new Set(), [target], [0], { count: 1, radius: 50 })
    expect(result.flights).toHaveLength(0)
    expect(result.shortfall.get(0)).toBe(1)
  })
})

describe('assignOpeningByProgress', () => {
  test('spreads initial-wall matches by slot count after the earliest progress', () => {
    expect(quotaByProgress([2, 6], 4)).toEqual([1, 3])
    const cells = [
      cell(0, 'open-a'),
      cell(0, 'open-b'),
      cell(0, 'open-c'),
      cell(0, 'open-d'),
    ]
    const slots = [slot(0), slot(0), slot(0), slot(0), slot(0), slot(0), slot(0), slot(0)]
    const fillOrder = [0, 1, 2, 3, 4, 5, 6, 7]
    const arrive = (rank: number): number => (rank < 2 ? 0.2 : rank < 4 ? 0.6 : 0.8)
    const result = assignOpeningByProgress(cells, slots, fillOrder, arrive, 0.5, new Set())
    expect(result.flights).toHaveLength(4)
    expect(result.flights.every((flight) => arrive(flight.rank) >= 0.5)).toBe(true)
    const early = result.flights.filter((flight) => arrive(flight.rank) === 0.6).length
    const late = result.flights.filter((flight) => arrive(flight.rank) === 0.8).length
    expect(early).toBe(1)
    expect(late).toBe(3)
  })

  test('spreads matches across unique landing times instead of the earliest gate', () => {
    const cells = [cell(0, 'open-a'), cell(0, 'open-b'), cell(0, 'open-c'), cell(0, 'open-d')]
    const slots = Array.from({ length: 10 }, () => slot(0))
    const fillOrder = slots.map((_, index) => index)
    const arrive = (rank: number): number => 0.5 + rank * 0.04
    const result = assignOpeningByProgress(cells, slots, fillOrder, arrive, 0.5, new Set())
    const ranks = result.flights.map((flight) => flight.rank).sort((a, b) => a - b)
    expect(result.flights).toHaveLength(4)
    expect(result.flights.every((flight) => arrive(flight.rank) >= 0.5)).toBe(true)
    expect(ranks[0]).toBeLessThan(3)
    expect(ranks[ranks.length - 1]).toBeGreaterThan(6)
  })
})

describe('latticeSeedRadiusOf', () => {
  test('covers opening patch corners around the max-view origin', () => {
    const view = { left: 40, right: 140, top: -80, bottom: -20 }
    const patch = { left: 20, right: 160, top: -100, bottom: 60 }
    const radius = latticeSeedRadiusOf(view, patch, 10, 10)
    expect(cellInDisk({ x: patch.left, y: patch.top }, LATTICE_CENTER.x, LATTICE_CENTER.y, radius))
      .toBe(true)
    expect(cellInDisk({ x: patch.right, y: patch.bottom }, LATTICE_CENTER.x, LATTICE_CENTER.y, radius))
      .toBe(true)
    expect(radius).toBeGreaterThan(Math.hypot(patch.right, patch.bottom) - 1e-6)
  })
})

describe('synthesizeOutsideFlights', () => {
  test('places shortfall cells on a ring around the disk', () => {
    const disk = { cx: 0, cy: 0, radius: 100 }
    const shortfall = new Map([[0, 4]])
    const slots = [slot(0), slot(0), slot(0), slot(0)]
    const flights = synthesizeOutsideFlights(slots, [0, 1, 2, 3], shortfall, [], disk)
    expect(flights).toHaveLength(4)
    for (const flight of flights) {
      const r = Math.hypot(flight.cell.x - disk.cx, flight.cell.y - disk.cy)
      expect(r).toBeGreaterThan(disk.radius)
      expect(flight.cell.key.startsWith('synth:ring:')).toBe(true)
    }
  })

  test('places early shortfall inside the near-match radius of the slot', () => {
    const target = { ...slot(0), x: 10, y: 20 }
    const shortfall = new Map([[0, 1]])
    const flights = synthesizeOutsideFlights(
      [target],
      [0],
      shortfall,
      [],
      { cx: 0, cy: 0, radius: 1000 },
      { count: 1, radius: 80 },
    )
    expect(flights).toHaveLength(1)
    expect(flights[0]!.cell.key.startsWith('synth:near:')).toBe(true)
    const r = Math.hypot(flights[0]!.cell.x - target.x, flights[0]!.cell.y - target.y)
    expect(r).toBeLessThanOrEqual(80)
  })
})
