import { rowDirection } from '../../wall/layout'
/**
 * 生成流计划编排：归一化后的选项 → 调用 `plan/` 各层 → 返回 `PosterPlan`。
 *
 * 派出细节在 `fill-schedule` / `opening` / wall-*；本文件只串时间轴。
 */

import type { WallFrames } from '../../wall/wall-frames'
import type { SlotPlan } from '../../../scripts/mosaic'
import type { DollyCamera } from '../shared/camera'
import type { Options } from '../shared/normalize'
import { clamp01, LIMITS } from '../shared/normalize'
import { labTotalFramesOf } from '../shared/timeline'
import type { WorldPoint } from '../shared/world'
import { PICTURE_CENTRE } from '../shared/world'
import type { LabScene } from '../scene'
import { pictureWorldHeight } from './picture'
import { buildFillScheduleSteps } from './plan/fill-schedule'
import { buildOpeningLayer, openingPatchBoxOf } from './plan/opening'
import { assignOpeningByProgress, reserveLateSlots } from './plan/wall-assign'
import {
  alignPackedStarts,
  assignGeneratedFlights,
  packGeneratedOnRows,
  placeFlightField,
} from './plan/flight-field'
import type { SlotFlightAssign } from './plan/wall-assign'
import { MIN_ZOOM } from '../../wall/config'
import { emitWallFlyersSteps } from './plan/wall-flyers'
import {
  cellsInBoxSteps,
} from './plan/wall-lattice'
import {
  type PosterPlan,
  type SlotRecord,
  type StreamPoster,
} from './plan/types'

export type {
  OpeningPoster,
  PlanReport,
  PosterPlan,
  SlotRecord,
  StreamPoster,
  ViewEdge,
} from './plan/types'

export { segmentClipOf, segmentEntryOf } from './plan/edges'

/**
 * Only expose reserved slots to the live matcher. All other arrivals and
 * positions have already been determined by the Vite asset.
 */
const openingSchedule = (frames: WallFrames) => ({
  fillOrder: frames.reserved,
  /** Look up a reserved landing in original playback time. */
  progressOfRank: (rank: number) => frames.arrival[frames.reserved[rank]!]! / frames.count,
  firstProgress: frames.arrival[frames.order[frames.order.length - 1]!]! / frames.count,
  lastProgress: 1,
  landerOpenProgress: 0,
  /** Count all slots for diagnostic reports, including those not owned by the live matcher. */
  assembledFractionAt: (progress: number) => {
    let filled = 0
    for (const at of frames.arrival) if (at <= progress * frames.count) filled++
    return filled / frames.arrival.length
  },
})

/**
 * 同步构建完整计划。
 *
 * @param scene lab 场景
 * @param camera 动画相机
 * @param slotPlan 槽位计划
 * @param options 归一化选项
 * @param pictureCentre 成品图世界中心（缺省 `PICTURE_CENTRE`）
 */
/** Builds the assembly plan, yielding between stages so a caller can pause. */
export function* buildPlanSteps(
  scene: LabScene,
  camera: DollyCamera,
  slotPlan: SlotPlan,
  options: Options,
  pictureCentre: WorldPoint = PICTURE_CENTRE,
  fixed?: WallFrames | { reserveCount: number },
): Generator<void, PosterPlan, void> {
  const started = performance.now()
  const planIndexOf = new Map(slotPlan.posters.map((entry, index) => [entry.id, index]))
  /** Wall posters missing from the portrait slot list, indexed after that list. */
  const extraPosterIds: string[] = []
  for (const row of scene.rows) {
    for (const poster of row.posters) {
      if (planIndexOf.has(poster.id)) continue
      planIndexOf.set(poster.id, slotPlan.posters.length + extraPosterIds.length)
      extraPosterIds.push(poster.id)
    }
  }
  const artwork = [...slotPlan.posters.map(p => p.id), ...extraPosterIds]
  for (const row of scene.rows) {
    for (const poster of row.posters) artwork[planIndexOf.get(poster.id)!] = poster.posterKey ?? poster.id
  }
  const durationSeconds = Math.max(1, options.fillSeconds)
  const settleProgress = clamp01(camera.settle)

  const pictureHeight = pictureWorldHeight(slotPlan, scene)
  const scale = pictureHeight / slotPlan.size[1]
  const pictureWidth = slotPlan.size[0] * scale
  const slots: SlotRecord[] = []
  for (const band of slotPlan.bands) {
    for (const [poster, left, level] of band.blocks) {
      const width = band.height * slotPlan.posters[poster]!.aspect
      slots.push({
        poster,
        x: (left + width / 2) * scale - pictureWidth / 2 + pictureCentre.x,
        y: (band.top + band.height / 2) * scale - pictureHeight / 2 + pictureCentre.y,
        width: width * scale,
        height: band.height * scale,
        level,
        lander: -1,
        fillAt: Number.POSITIVE_INFINITY,
      })
    }
  }

  const meanAspectEarly =
    slotPlan.posters.reduce((sum, entry) => sum + entry.aspect, 0) / Math.max(1, slotPlan.posters.length)
  const meanPosterWidth = Math.max(1, scene.rowHeight * meanAspectEarly)
  const totalFrames = labTotalFramesOf(durationSeconds)
  const frames = fixed && 'positions' in fixed ? fixed : undefined
  const frameCount = frames?.count ?? totalFrames - 1
  if (frames) {
    if (frames.arrival.length !== slots.length) throw new Error('Wall frames do not match the portrait')
    for (let i = 0; i < slots.length; i++) slots[i]!.fillAt = frames.arrival[i]! / frames.count
  }
  const {
    fillOrder,
    progressOfRank,
    firstProgress,
    lastProgress,
    landerOpenProgress,
    assembledFractionAt,
  } = frames ? openingSchedule(frames) : yield* buildFillScheduleSteps({
    slots,
    options,
    durationSeconds,
    settleProgress,
    frameCount,
    pictureHeight,
    pictureCentre,
  })
  const total = fillOrder.length
  yield

  const debugging = options.assemblyOnly || options.pictureOnly

  const openingView0 = camera.viewAt(0).box
  const openingPatchBox = openingPatchBoxOf(
    openingView0,
    scene.rowHeight,
    options.openingPadRows,
  )
  const openingPatchCells = debugging
    ? []
    : yield* cellsInBoxSteps(scene, openingPatchBox, planIndexOf)
  const openingView = camera.viewAt(0)
  const farScale = Math.max(1, openingView.zoom / MIN_ZOOM)
  const farWidth = (openingView0.right - openingView0.left) * farScale
  const farHeight = (openingView0.bottom - openingView0.top) * farScale
  const matchCentre = { x: options.anchorX, y: options.anchorY }
  const matchRadius = Math.hypot(farWidth, farHeight) / 2
  const openingPatchKeys = new Set(openingPatchCells.map((cell) => cell.key))
  const nearMatch = {
    count: options.nearMatchCount,
    radius: options.nearMatchRadius,
  }
  const fillById = new Map<string, readonly [number, number, number]>()
  for (const row of scene.rows) {
    for (const poster of row.posters) {
      if (poster.fill !== undefined) fillById.set(poster.id, poster.fill)
    }
  }
  /** Looks up build-time queue traits, then slot artwork, then the cell's own size. */
  const traitOf = (poster: number, cell: { width: number; height: number }) => {
    const id = poster < slotPlan.posters.length
      ? slotPlan.posters[poster]!.id
      : extraPosterIds[poster - slotPlan.posters.length]
    const queued = id === undefined ? undefined : slotPlan.queue?.[id]
    if (queued !== undefined) return { aspect: queued.aspect, fill: queued.fill }
    const slotPoster = slotPlan.posters[poster]
    if (slotPoster !== undefined) return { aspect: slotPoster.aspect, fill: slotPoster.fill }
    return {
      aspect: cell.height > 0 ? cell.width / cell.height : 1,
      fill: id === undefined ? undefined : fillById.get(id),
    }
  }
  const openingAssign = debugging || fixed && 'reserveCount' in fixed
    ? { flights: [] as ReturnType<typeof assignOpeningByProgress>['flights'], usedKeys: new Set<string>(), occupiedSlots: new Set<number>() }
    : assignOpeningByProgress(
      openingPatchCells,
      slots,
      fillOrder,
      progressOfRank,
      options.openingMatchMinProgress,
      new Set<number>(),
      frames ? undefined : nearMatch,
      traitOf,
    )
  // Reserve a deterministic spread of late landings before any live wall exists.
  // Unused opening slots still fill on schedule, and excess wall cells scatter.
  if (fixed && 'reserveCount' in fixed) {
    const late = fillOrder.filter((_, rank) => progressOfRank(rank) >= options.openingMatchMinProgress)
    const count = Math.min(fixed.reserveCount, late.length)
    for (let i = 0; i < count; i++) {
      const slot = late[Math.floor(i * late.length / count)]!
      openingAssign.occupiedSlots.add(slot)
    }
    for (let rank = 0; rank < fillOrder.length; rank++) slots[fillOrder[rank]!]!.fillAt = progressOfRank(rank)
  }

  let generatedFlights: SlotFlightAssign[] = []
  if (!frames) {
    const remaining = debugging ? 0 : slots.length - openingAssign.occupiedSlots.size
    const fieldInput = {
      count: remaining,
      centre: matchCentre,
      openingPatch: openingPatchBox,
      openingCells: openingPatchCells,
      artwork,
      rows: scene.rows.map((row) => ({ index: row.index })),
      stackPeriod: scene.stackPeriod,
      meanWidth: meanPosterWidth,
      rowHeight: scene.rowHeight,
      edgeDensity: options.flightEdgeDensity,
      maxViewTop: camera.viewAt(1).box.top,
      ease: {
        x1: options.flightDensityEaseX1,
        y1: options.flightDensityEaseY1,
        x2: options.flightDensityEaseX2,
        y2: options.flightDensityEaseY2,
      },
    }
    /** Aspect of a slot poster, used to size its generated flyer. */
    const aspectOf = (poster: number): number => {
      const slotPoster = slotPlan.posters[poster]
      if (slotPoster !== undefined) return slotPoster.aspect
      return meanAspectEarly
    }
    if (!debugging) {
      const field = placeFlightField(fieldInput)
      const insideCount = field.points.filter((point) => (
        Math.hypot(point.x - matchCentre.x, point.y - matchCentre.y) <= matchRadius
      )).length
      const needByType = new Map<number, number>()
      for (const point of field.points) {
        if (Math.hypot(point.x - matchCentre.x, point.y - matchCentre.y) > matchRadius) continue
        needByType.set(0, (needByType.get(0) ?? 0) + 1)
      }
      const reserved = reserveLateSlots(
        slots,
        fillOrder,
        progressOfRank,
        needByType,
        insideCount,
      )
      for (const slotIndex of [...reserved]) {
        if (openingAssign.occupiedSlots.has(slotIndex)) reserved.delete(slotIndex)
      }
      generatedFlights = assignGeneratedFlights(
        field.points,
        slots,
        fillOrder,
        openingAssign.occupiedSlots,
        reserved,
        matchCentre,
        matchRadius,
        nearMatch,
        aspectOf,
        scene.rowHeight,
      )
      packGeneratedOnRows(generatedFlights, fieldInput, field.span)
    }
  }
  yield
  const allFlights = debugging ? [] : [...openingAssign.flights, ...generatedFlights]
  const matchedOpeningKeys = new Set(
    allFlights
      .filter((flight) => openingPatchKeys.has(flight.cell.key))
      .map((flight) => flight.cell.key),
  )
  const opening = buildOpeningLayer({
    scene,
    camera,
    slotPlan,
    options,
    planIndexOf,
    durationSeconds,
    frameCount,
    excludeKeys: matchedOpeningKeys,
  })
  const { openingPosters, openingRowsBelow } = opening
  yield
  const wallEmit = debugging
    ? { stream: [] as StreamPoster[], unmatchedSlots: slots.length }
    : yield* emitWallFlyersSteps({
      flights: allFlights,
      slots,
      camera,
      arriveOfRank: progressOfRank,
      frameCount,
      openingPatchKeys,
      openingBend: options.openingBend,
    })
  const stream: StreamPoster[] = wallEmit.stream
  // Generated posters share the repeating lattice, including negative row numbers.
  const velocities = scene.rows.map(row => rowDirection(row.index) * row.speed)
  const count = velocities.length
  for (const flight of stream) {
    const band = Math.round((flight.spawnY + (scene.stackPeriod - scene.rowHeight) / 2)
      * count / scene.stackPeriod)
    const row = flight.openingRow ?? ((band % count) + count) % count
    flight.initialVx = velocities[row] ?? 0
  }
  yield

  if (debugging) {
    for (let rank = 0; rank < fillOrder.length; rank += 1) {
      const slot = slots[fillOrder[rank]!]!
      slot.fillAt = options.pictureOnly ? 0 : progressOfRank(rank)
    }
  }

  const field = frames ? {
    frames, pictureCentre, rowHeight: scene.rowHeight,
    brake: options.flightBrakePercent / 100,
    resampleFlight: !!frames.rowSpeeds && options.flightBrakePercent !== LIMITS.flightBrakePercent.fallback,
    startOffsets: alignPackedStarts(frames, slots, pictureCentre, scene.rowHeight, openingPatchCells, artwork),
    driftAdjustment: frames.rowSpeeds ? options.driftMultiplier - 1 : 0,
  } : undefined
  let longestFlight = 0
  let firstArrival = Number.POSITIVE_INFINITY
  let lastArrival = 0
  for (const record of stream) {
    const flight = Math.max(0, record.arrive - record.launch)
    if (flight > longestFlight) longestFlight = flight
    if (record.arrive < firstArrival) firstArrival = record.arrive
    if (record.arrive > lastArrival) lastArrival = record.arrive
  }
  if (!Number.isFinite(firstArrival)) firstArrival = 1
  const exactLandings = stream.filter((r) => r.poster === slots[r.slot]?.poster).length
  const compiledCount = frames?.order.length ?? 0
  const streamCount = stream.length + compiledCount
  if (frames && compiledCount) {
    firstArrival = Math.min(firstArrival, firstProgress)
    lastArrival = Math.max(lastArrival, frames.arrival[frames.order[0]!]! / frames.count)
    longestFlight = Math.max(longestFlight, lastArrival)
  }
  const spawnFrameCount = streamCount > 0 ? 1 : 0
  const maxSpawnPerFrame = streamCount

  return {
    durationSeconds,
    fixed: field,
    rowVelocities: velocities,
    speedEase: {
      brake: options.flightBrakePercent / 100,
      x1: options.speedEaseX1,
      y1: options.speedEaseY1,
      x2: options.speedEaseX2,
      y2: options.speedEaseY2,
    },
    pathEaseAffectsSpeed: options.pathEaseAffectsSpeed,
    postSettleMaxWorld: 0,
    landerOpenProgress,
    frameCount,
    slots,
    extraPosterIds,
    stream,
    opening: openingPosters,
    camera,
    settleProgress,
    assembledFractionAt,
    report: {
      slots: slots.length,
      levels: slotPlan.levels,
      stream: streamCount,
      openingPosters: openingPosters.length,
      openingRowsBelow,
      exactLandings: exactLandings + compiledCount,
      firstArrival: options.pictureOnly
        ? 0
        : options.assemblyOnly ? progressOfRank(0) : Number.isFinite(firstArrival) ? firstArrival : 1,
      lastArrival: options.pictureOnly
        ? 0
        : options.assemblyOnly ? progressOfRank(total - 1) : lastArrival,
      longestFlight,
      settleProgress,
      spawnFrames: spawnFrameCount,
      maxSpawnPerFrame,
      meanSpawnPerFrame: streamCount,
      assemblyOnly: options.assemblyOnly,
      pictureOnly: options.pictureOnly,
      assembledAtSettle: assembledFractionAt(settleProgress),
      fillFrom: firstProgress,
      fillTo: lastProgress,
      buildMs: performance.now() - started,
    },
  }
}

/**
 * Finishes a plan generator without pausing.
 *
 * @param steps In-progress plan build
 */
const drainPlan = (
  steps: Generator<void, PosterPlan, void>,
): PosterPlan => {
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}

/**
 * Builds the full assembly plan on the calling turn.
 *
 * @param scene Lab scene
 * @param camera Animation camera
 * @param slotPlan Slot plan
 * @param options Normalized options
 * @param pictureCentre Picture centre in world space
 */
export const buildPlan = (
  scene: LabScene,
  camera: DollyCamera,
  slotPlan: SlotPlan,
  options: Options,
  pictureCentre: WorldPoint = PICTURE_CENTRE,
  fixed?: WallFrames | { reserveCount: number },
): PosterPlan => drainPlan(buildPlanSteps(scene, camera, slotPlan, options, pictureCentre, fixed))

/**
 * Builds the assembly plan in short slices so row scrolling can paint between them.
 *
 * @param scene Lab scene
 * @param camera Animation camera
 * @param slotPlan Slot plan
 * @param options Normalized options
 * @param pictureCentre Picture centre in world space
 */
export const buildPlanAsync = async (
  scene: LabScene,
  camera: DollyCamera,
  slotPlan: SlotPlan,
  options: Options,
  pictureCentre: WorldPoint = PICTURE_CENTRE,
): Promise<PosterPlan> => {
  const steps = buildPlanSteps(scene, camera, slotPlan, options, pictureCentre)
  let sliceStarted = performance.now()
  let next = steps.next()
  while (!next.done) {
    if (performance.now() - sliceStarted >= 4) {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      })
      sliceStarted = performance.now()
    }
    next = steps.next()
  }
  return next.value
}
