/**
 * 开场板块：墙格枚举与残余飞散。
 *
 * 出框时长按固定 NDC 屏速积分；绘制端用与墙飞相同的 `speedEase` 路程曲线。
 *
 * 建表时用「按帧推进、全体共享 viewAt」估到达——禁止对每个格单独扫完整时间轴
 * （那是 O(格数×帧数) 次运镜求值，改参重建会卡死）。
 */

import { ROW_GAP } from '../../../wall/config'
import type { SlotPlan } from '../../../../scripts/mosaic'
import type { DollyCamera, FrameBox } from '../../shared/camera'
import type { Options } from '../../shared/normalize'
import { clamp01, hash } from '../../shared/normalize'
import { rectAt, rectsOverlap } from '../../shared/rect'
import type { LabScene } from '../../scene'
import { worldSpeedAtView } from './screen-speed'
import { cellsInBox as latticeCellsInBox } from './wall-lattice'
import type { OpeningPoster } from './types'

/** 开场只在上下补整行，左右保留与画框相交的海报。 */
export const openingPatchBoxOf = (view: FrameBox, rowHeight: number, rows: number): FrameBox => {
  const pad = Math.max(0, Math.round(rows)) * (rowHeight + ROW_GAP)
  return { ...view, top: view.top - pad, bottom: view.bottom + pad }
}

/** `buildOpeningLayer` 的入参。 */
export type OpeningLayerInput = {
  scene: LabScene
  camera: DollyCamera
  slotPlan: SlotPlan
  options: Options
  planIndexOf: ReadonlyMap<string, number>
  durationSeconds: number
  frameCount: number
  /**
   * 已匹配槽位的开场格键：跳过飞散，避免与墙飞双画。
   */
  excludeKeys?: ReadonlySet<string>
}

/**
 * Stable integer seed from a lattice cell key, so one poster keeps the same motion.
 *
 * @param key Lattice cell key
 */
export const seedOfKey = (key: string): number => {
  let seed = 2166136261
  for (let i = 0; i < key.length; i += 1) {
    seed ^= key.charCodeAt(i)
    seed = Math.imul(seed, 16777619)
  }
  return seed >>> 0
}

/**
 * Per-poster early speed bend for initial-wall motion.
 *
 * `bend` changes how that speed shifts at the start.
 *
 * @param seed Stable poster seed
 * @param bendRange Amplitude of the early speed-change variation
 */
export const openingMotionOf = (
  seed: number,
  bendRange = 0.5,
): { bend: number } => ({
  bend: (hash(seed ^ 0x9e3779b1) * 2 - 1) * bendRange,
})

/**
 * Path fraction with per-poster early speed variation.
 *
 * The result stays at 0 and 1 at the ends.
 *
 * @param base Shared path fraction before variation
 * @param bend Early speed-change amount
 */
export const variedPathFraction = (base: number, bend: number): number => {
  if (Math.abs(bend) < 1e-9) return base
  const t = clamp01(base)
  // Keep a finite derivative at zero so the acceleration starts at rest.
  return t - (bend / (1 + Math.abs(bend))) * t * (1 - t) ** 2
}

/** 开场层：板块与飞散。 */
export type OpeningLayer = {
  openingPosters: OpeningPoster[]
  openingRowsBelow: number
  debugging: boolean
}

/** 积分中的一张残余飞散。 */
type OpeningFlight = {
  openingRow?: number
  poster: number
  x0: number
  y0: number
  width: number
  height: number
  dirX: number
  dirY: number
  x: number
  y: number
  everInside: boolean
  done: boolean
  arrive: number
}

/**
 * 构建开场板块与残余飞散。
 *
 * 飞散方向与出框终点用固定 NDC 屏速按帧积分估到达（全体共享每帧的
 * `camera.viewAt`）；画面路程曲线由绘制端 `speedEase` 负责，与建表积分无关。
 *
 * @param input 场景、相机、选项与时间轴参数
 */
export const buildOpeningLayer = (input: OpeningLayerInput): OpeningLayer => {
  const {
    scene,
    camera,
    options,
    planIndexOf,
    durationSeconds,
    frameCount,
  } = input
  void input.slotPlan
  const excludeKeys = input.excludeKeys

  const openingView = camera.viewAt(0).box
  const padExtend = Math.max(0, Math.round(options.openingPadRows))
  const debugging = options.assemblyOnly || options.pictureOnly
  const openingPatch = openingPatchBoxOf(
    openingView,
    scene.rowHeight,
    padExtend,
  )
  const openingCentre = {
    x: (openingView.left + openingView.right) / 2,
    y: (openingView.top + openingView.bottom) / 2,
  }
  /** 开场飞散朝下半平面的份额（其余走上方 180°）。 */
  const OPENING_DOWN_SHARE = 0.18
  const dtProg = 1 / Math.max(1, frameCount)
  const ndcSpeed = 3.3

  const patchCells = debugging
    ? []
    : latticeCellsInBox(scene, openingPatch, planIndexOf).filter(
      (cell) => excludeKeys === undefined || !excludeKeys.has(cell.key),
    )

  /** 先算方向与初值；出框积分下面按帧整批推进。 */
  const flights: OpeningFlight[] = patchCells.map((cell, index) => {
    const goDown = hash(index * 2246822519 + 17) < OPENING_DOWN_SHARE
    const spin = hash(index * 2654435761 + 3)
    const hemisphere = goDown
      ? spin * Math.PI
      : -Math.PI + spin * Math.PI
    const mirrorX = openingCentre.x * 2 - cell.x
    const lift = Math.max(
      openingView.bottom - openingView.top,
      openingView.right - openingView.left,
    ) * (0.55 + 0.35 * hash(index * 40503 + 29))
    const aimY = goDown ? cell.y + lift : cell.y - lift
    const base = Math.atan2(aimY - cell.y, mirrorX - cell.x)
    let delta = hemisphere - base
    while (delta > Math.PI) delta -= Math.PI * 2
    while (delta < -Math.PI) delta += Math.PI * 2
    let angle = base + delta * 0.45 + (hash(index * 1597334677 + 7) * 2 - 1) * 0.2
    const side = cell.x - openingCentre.x
    const dirX0 = Math.cos(angle)
    if ((side < 0 && dirX0 <= 0) || (side > 0 && dirX0 >= 0)) {
      angle = Math.atan2(Math.sin(angle), -Math.cos(angle))
    }
    return {
      poster: cell.poster,
      openingRow: cell.rowIndex,
      x0: cell.x,
      y0: cell.y,
      width: cell.width,
      height: cell.height,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
      x: cell.x,
      y: cell.y,
      everInside: rectsOverlap(
        rectAt(cell.x, cell.y, cell.width, cell.height),
        openingView,
      ),
      done: false,
      arrive: 1,
    }
  })

  // 按帧推进：每帧只求两次运镜（progress / mid），全体飞散共用 —— O(帧数)，不是 O(格×帧)。
  let alive = flights.length
  let progress = 0
  const maxSteps = Math.max(2, frameCount) + 2
  for (let step = 0; step < maxSteps && alive > 0; step += 1) {
    const view = camera.viewAt(progress)
    const next = Math.min(1, progress + dtProg)
    const mid = (progress + next) / 2
    const stepWorld = worldSpeedAtView(camera.viewAt(mid), ndcSpeed)
      * (next - progress)
      * durationSeconds
    for (let i = 0; i < flights.length; i += 1) {
      const flight = flights[i]!
      if (flight.done) continue
      const inside = rectsOverlap(
        rectAt(flight.x, flight.y, flight.width, flight.height),
        view.box,
      )
      if (inside) {
        flight.everInside = true
      } else if (flight.everInside) {
        flight.done = true
        flight.arrive = Math.max(dtProg, progress)
        alive -= 1
        continue
      }
      flight.x += flight.dirX * stepWorld
      flight.y += flight.dirY * stepWorld
    }
    progress = next
    if (progress >= 1) break
  }
  for (const flight of flights) {
    if (!flight.done) {
      flight.done = true
      flight.arrive = Math.max(dtProg, progress)
    }
  }

  const openingPosters: OpeningPoster[] = flights.map((flight, index) => {
    const motion = openingMotionOf(
      index * 2654435761 + Math.round(flight.x0) * 97 + Math.round(flight.y0),
      options.openingBend,
    )
    return {
      poster: flight.poster,
      openingRow: flight.openingRow,
      x: flight.x0,
      y: flight.y0,
      width: flight.width,
      height: flight.height,
      targetX: flight.x,
      targetY: flight.y,
      arrive: flight.arrive,
      bend: motion.bend,
    }
  })

  return {
    openingPosters,
    openingRowsBelow: padExtend,
    debugging,
  }
}
