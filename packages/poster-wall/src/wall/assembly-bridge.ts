/**
 * Showcase 墙 → lab 拼接：视野桥接与起止取景。
 *
 * 注入墙开场 zoom/pan/travel；成品图中心、拼接起点、外圈飞行圆心由 `setupFrame`
 * 按「相对 lab 默认 startX/Y 的同一世界平移」统一推导，保证相对画面位置与 lab 一致。
 */

import { WALL_DRIFT, MOSAIC_FIT, rowHeightFor } from './config'
import { wrap } from './geometry'
import type { Point, Poster, ViewportSize } from './types'
import type { FramingOverride } from '../lab/scene'
import {
  LAB_DEFAULTS,
  buildLabScene,
  computeFraming,
  latticeCentreForStartPan,
  pictureCentreForStartPan,
  type Picture,
} from '../lab/scene'
import type { SlotPlan } from '../../scripts/mosaic'
import type { RawOptions } from '../lab/shared/normalize'
import { emptyRawOptions } from '../lab/shared/normalize'

/** 墙侧进入拼接时的快照。 */
export type WallAssemblySnapshot = {
  viewport: ViewportSize
  zoom: number
  pan: Point
  stackPeriod: number
  /** 冻结后的行漂移。 */
  travel: ReadonlyMap<number, number>
  posters: readonly Poster[]
  /** 墙当前行数设置。 */
  rowCount: number
  speed?: number
}

/** bridge 输出：可直接喂给 `setupFrame`。 */
export type AssemblyBridgeResult = {
  viewport: ViewportSize
  framingOverride: FramingOverride
  travel: Map<number, number>
  picture: Picture
  form: RawOptions
  /** 注入后用于断言的 start。 */
  startZoom: number
  startPan: Point
  endPan: Point
  targetZoom: number
  /** 相对 lab 默认开场平移后的成品图世界中心。 */
  pictureCentre: Point
  /** 外圈墙格生长圆心（与成品图同一平移）。 */
  latticeCentre: Point
}

/**
 * 从墙快照与槽位计划构造 lab 拼接输入。
 *
 * 开场 pan/zoom 取墙快照；`picture.centre` / `endPan` / form anchor 按
 * `LAB_DEFAULTS.startX/Y` 的同一偏移写出（与 `setupFrame` 内推导一致）。
 *
 * @param snapshot 墙状态
 * @param slotPlan 成品槽位（`virtual:portrait-slots` 或等价）
 * @param pictureRows 成品行数（`portrait-meta.rows`）
 * @param pictureAspect 成品宽高比
 */
export const bridgeWallToAssembly = (
  snapshot: WallAssemblySnapshot,
  slotPlan: SlotPlan,
  pictureRows: number,
  pictureAspect: number,
): AssemblyBridgeResult => {
  const viewport = snapshot.viewport

  const startPan: Point = {
    x: snapshot.pan.x,
    y: wrap(snapshot.pan.y, snapshot.stackPeriod),
  }

  const layoutRowHeight = rowHeightFor(viewport)
  const pictureCentre = pictureCentreForStartPan(startPan, layoutRowHeight)
  const latticeCentre = latticeCentreForStartPan(startPan, layoutRowHeight)
  const endPan: Point = { x: -pictureCentre.x, y: -pictureCentre.y }
  // Design-space anchors stay unplaced; setupFrame scales them to the current row height.
  const designAnchor = { x: LAB_DEFAULTS.anchorX, y: LAB_DEFAULTS.anchorY }

  const picture: Picture = {
    rows: pictureRows,
    aspect: pictureAspect,
    share: { ...MOSAIC_FIT },
    centre: pictureCentre,
  }

  const form: RawOptions = {
    ...emptyRawOptions(),
    rows: snapshot.rowCount,
    driftMultiplier: (snapshot.speed ?? WALL_DRIFT) / WALL_DRIFT,
    assemblyOnly: false,
    pictureOnly: false,
    showFarView: false,
    startX: startPan.x,
    startY: startPan.y,
    anchorX: designAnchor.x,
    anchorY: designAnchor.y,
  }
  const settings = {
    ...LAB_DEFAULTS,
    rows: snapshot.rowCount,
    driftMultiplier: (snapshot.speed ?? WALL_DRIFT) / WALL_DRIFT,
    startX: startPan.x,
    startY: startPan.y,
    anchorX: designAnchor.x,
    anchorY: designAnchor.y,
  }
  const travel = new Map(snapshot.travel)
  const scene = buildLabScene(snapshot.posters, settings, viewport, travel)
  const measured = computeFraming(viewport, scene, settings, picture)
  const targetZoom = measured.targetZoom
  const startZoom = Math.max(snapshot.zoom, targetZoom)

  const framingOverride: FramingOverride = {
    startZoom,
    targetZoom,
    startPan,
    endPan,
  }

  void slotPlan

  return {
    viewport,
    framingOverride,
    travel,
    picture,
    form,
    startZoom,
    startPan,
    endPan,
    targetZoom,
    pictureCentre,
    latticeCentre,
  }
}
