/**
 * 由墙格→槽位分配写出 `StreamPoster`：起点即墙格，自 launch=0 飞向槽位。
 */

import type { DollyCamera } from '../../shared/camera'
import { normalizePathU } from '../flight'
import { segmentEntryOf } from './edges'
import type { SlotRecord, StreamPoster, ViewEdge } from './types'
import type { SlotFlightAssign } from './wall-assign'
import { openingMotionOf, seedOfKey } from './opening'

/** `emitWallFlyers` 入参。 */
export type EmitWallFlyersInput = {
  flights: readonly SlotFlightAssign[]
  slots: readonly SlotRecord[]
  camera: DollyCamera
  /** 名次 → 落位进度。 */
  arriveOfRank: (rank: number) => number
  frameCount: number
  /** Initial-wall cell keys whose flight speed should vary. */
  openingPatchKeys?: ReadonlySet<string>
  /** Amplitude of the early speed-change variation. */
  openingBend?: number
}

/** 写出结果。 */
export type EmitWallFlyersResult = {
  stream: StreamPoster[]
  /** 未能匹配墙格的槽位数。 */
  unmatchedSlots: number
}

/**
 * 将槽位飞行分配转为流海报；全部自进度 0 起飞，按名次 `arrive` 落位。
 *
 * @param input 分配表、槽位与时间轴
 */
/** Emits stream flyers, yielding every 200 flights so a sliced build can pause. */
export function* emitWallFlyersSteps(input: EmitWallFlyersInput): Generator<void, EmitWallFlyersResult, void> {
  const {
    flights,
    slots,
    camera,
    arriveOfRank,
    frameCount,
    openingPatchKeys,
    openingBend,
  } = input
  const stream: StreamPoster[] = []
  const matchedSlots = new Set<number>()

  let emitted = 0
  for (const flight of flights) {
    emitted += 1
    if (emitted % 200 === 0) yield
    const slot = slots[flight.slot]!
    const arrive = arriveOfRank(flight.rank)
    const launch = 0
    const spawnX = flight.cell.x
    const spawnY = flight.cell.y
    const targetX = slot.x
    const targetY = slot.y
    const width = flight.cell.width
    const height = flight.cell.height
    const entry = segmentEntryOf(spawnX, spawnY, targetX, targetY, camera.viewAt(launch).box)
    const edge: ViewEdge | null = entry?.edge ?? null
    // 出框后仍画到 arrive（槽位层接上）；drawUntil 至少覆盖到达。
    const drawUntil = Math.min(1, Math.max(arrive, launch + 1 / Math.max(1, frameCount)))

    const fromOpening = openingPatchKeys?.has(flight.cell.key) === true
    const motion = fromOpening
      ? openingMotionOf(seedOfKey(flight.cell.key), openingBend)
      : { bend: 0 }
    const record: StreamPoster = {
      index: stream.length,
      poster: flight.cell.poster,
      slot: flight.slot,
      spawnX,
      spawnY,
      targetX,
      targetY,
      width,
      height,
      swirl: 0,
      tailU: 1,
      tailT: 1,
      speedBias: 1,
      speedRampEnd: 1,
      timeFrom: normalizePathU(0),
      decidedAt: launch,
      launch,
      generatedAt: launch,
      drawUntil,
      arrive,
      edge,
      bend: motion.bend,
      fromOpening,
      openingRow: fromOpening ? flight.cell.rowIndex : undefined,
    }
    stream.push(record)
    slot.lander = record.index
    slot.fillAt = arrive
    matchedSlots.add(flight.slot)
  }

  return {
    stream,
    unmatchedSlots: Math.max(0, slots.length - matchedSlots.size),
  }
}

/**
 * Emits stream flyers for the synchronous plan build.
 *
 * @param input Flight assignment, slots, and timeline
 */
export const emitWallFlyers = (input: EmitWallFlyersInput): EmitWallFlyersResult => {
  const steps = emitWallFlyersSteps(input)
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}
