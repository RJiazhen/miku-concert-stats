/**
 * 行几何与取景。
 *
 * 这个模块只回答两个问题：**一行海报什么样**（`buildLabScene`：行高、排列、行距周期）和
 * **成品图最终怎么入画**（`computeFraming` / `cameraFor`）。
 *
 * 背景不画墙，但这些行仍然是"一张海报多大"的唯一来源：行高决定一张海报的世界尺寸，
 * 成品图的世界高度因此 = 行数 × 行高，目标 zoom 也就随之确定。开场画框里那几张墙上海报
 * 也是从这套行里摆出来的。
 *
 * 镜头在任意时刻的位置不在这里——那是 `shared/camera.ts` 的职责，否则同一个 pan 会有两份公式，
 * 绘制与裁剪迟早对不上。
 */

import { buildRows, stackPeriodOf } from '../wall/layout'
import { rowHeightFor, WALL_DRIFT } from '../wall/config'
import type { Poster, Row, ViewportSize } from '../wall/types'
import { DollyCamera, FreeCamera } from './shared/camera'
import { clamp01, normalizeOptions, type Options } from './shared/normalize'
import { DESIGN_VIEWPORT } from './shared/viewport'
import { PICTURE_CENTRE, type WorldPoint } from './shared/world'

/** Row height the design-space picture offsets were authored against. */
export const DESIGN_ROW_HEIGHT = rowHeightFor(DESIGN_VIEWPORT)

/** 成品图的固定几何：行数、宽高比、占屏比例。全部来自计划，不是可调参数。 */
export type Picture = {
  /** 成品图的纵向海报行数（= 计划的分带数）。 */
  rows: number
  /** 宽 ÷ 高。 */
  aspect: number
  /** 最终取景时成品图占视口的比例。 */
  share: { width: number; height: number }
  /**
   * 成品图中心的世界坐标。
   *
   * 缺省为 `PICTURE_CENTRE`。showcase 从任意墙镜头切入时传入平移后的中心，
   * 使槽位 / 终点 pan 与开场 look-at 对齐。
   */
  centre?: WorldPoint
}

/**
 * Resolves the world-space centre of the finished picture.
 *
 * @param picture Picture geometry (optional centre override)
 */
export const pictureCentreOf = (picture: Pick<Picture, 'centre'>): WorldPoint =>
  picture.centre ?? PICTURE_CENTRE

/**
 * World translation that keeps lab screen-relative assembly layout when the opening
 * camera pan differs from the design defaults (`LAB_DEFAULTS.startX/Y`).
 *
 * Used by the stream bake to line a cached flight up with the live opening pan.
 *
 * @param startPan Opening camera pan (wall snapshot or lab `startX/Y`)
 */
export const assemblyWorldOffsetOf = (startPan: WorldPoint): WorldPoint => ({
  x: LAB_DEFAULTS.startX - startPan.x,
  y: LAB_DEFAULTS.startY - startPan.y,
})

/**
 * Scale from the design row height to the row height of the current viewport.
 *
 * Picture placement and the fill anchor were authored at `DESIGN_ROW_HEIGHT`. A smaller
 * viewport shrinks every poster, so those offsets scale with the row height and the first
 * filled slot stays in the same place relative to the opening look-at.
 *
 * @param rowHeight Row height of the current scene
 */
export const assemblyLayoutScaleOf = (rowHeight: number): number =>
  rowHeight / DESIGN_ROW_HEIGHT

/**
 * Places a design-space point so its offset from the default opening look-at scales
 * with the current row height, then follows the current opening look-at.
 *
 * @param startPan Opening camera pan
 * @param design Design-space world point
 * @param rowHeight Current row height
 */
const placeDesignPoint = (
  startPan: WorldPoint,
  design: WorldPoint,
  rowHeight: number,
): WorldPoint => {
  const scale = assemblyLayoutScaleOf(rowHeight)
  return {
    x: -startPan.x + (design.x + LAB_DEFAULTS.startX) * scale,
    y: -startPan.y + (design.y + LAB_DEFAULTS.startY) * scale,
  }
}

/**
 * Picture centre for an opening pan, preserving lab’s relative framing at the current row height.
 *
 * @param startPan Opening camera pan
 * @param rowHeight Current row height; defaults to the design row height
 */
export const pictureCentreForStartPan = (
  startPan: WorldPoint,
  rowHeight: number = DESIGN_ROW_HEIGHT,
): WorldPoint => placeDesignPoint(startPan, PICTURE_CENTRE, rowHeight)

/**
 * Fill-anchor world point for an opening pan, scaled with the current row height.
 *
 * The first filled slot is the slot nearest this point, and that slot is the assembly start.
 *
 * @param startPan Opening camera pan
 * @param rowHeight Current row height; defaults to the design row height
 * @param designAnchor Design-space anchor; defaults to the lab anchor
 */
export const assemblyAnchorForStartPan = (
  startPan: WorldPoint,
  rowHeight: number = DESIGN_ROW_HEIGHT,
  designAnchor: WorldPoint = { x: LAB_DEFAULTS.anchorX, y: LAB_DEFAULTS.anchorY },
): WorldPoint => placeDesignPoint(startPan, designAnchor, rowHeight)

/**
 * Translation that keeps the assembly start inside the opening view.
 *
 * The start is the first filled slot, which sits on the placed anchor. When that
 * point lies outside the opening box, the picture and the anchor move together
 * so the start is visible. Later frames contain the opening view, so it stays visible.
 *
 * @param anchor Placed assembly anchor
 * @param startPan Opening camera pan
 * @param startZoom Opening zoom
 * @param viewport Logical viewport
 */
export const assemblyStartShiftOf = (
  anchor: WorldPoint,
  startPan: WorldPoint,
  startZoom: number,
  viewport: ViewportSize,
): WorldPoint => {
  const zoom = Math.max(startZoom, 1e-5)
  const halfW = viewport.width / (2 * zoom)
  const halfH = viewport.height / (2 * zoom)
  const dx = anchor.x + startPan.x
  const dy = anchor.y + startPan.y
  const clampedX = Math.min(halfW, Math.max(-halfW, dx))
  const clampedY = Math.min(halfH, Math.max(-halfH, dy))
  return { x: clampedX - dx, y: clampedY - dy }
}

/**
 * Lattice grow / synthesize centre for an opening pan: the assembly start.
 *
 * Outside-wall posters kept for slot matching grow around this point.
 *
 * @param startPan Opening camera pan
 * @param rowHeight Current row height; defaults to the design row height
 * @param designAnchor Design-space anchor; defaults to the lab anchor
 */
export const latticeCentreForStartPan = (
  startPan: WorldPoint,
  rowHeight: number = DESIGN_ROW_HEIGHT,
  designAnchor: WorldPoint = { x: LAB_DEFAULTS.anchorX, y: LAB_DEFAULTS.anchorY },
): WorldPoint => assemblyAnchorForStartPan(startPan, rowHeight, designAnchor)

/** 页面参数（与归一化后的表单一一对应）。 */
export type LabSettings = Options

/** 默认值：直接来自归一化器，页面和算法共用一份。 */
export const LAB_DEFAULTS: LabSettings = normalizeOptions()

/** 除零保护，不是取景决策。 */
const DEGENERATE_ZOOM = 1e-5

/**
 * 行的几何。
 *
 * 背景不画墙，但"一张海报多大"仍然由这套行决定：行高是世界尺寸的单位，行距周期用于
 * 摆开场画框里的那几张墙上海报（它们在竖直方向按周期重复）。
 */
export type LabScene = {
  rows: Row[]
  rowHeight: number
  stackPeriod: number
  /** 每行的水平漂移，世界单位。lab 里的行是静止的，所以恒为 0。 */
  travel: Map<number, number>
}

/** 取景结果。 */
export type Framing = {
  /** 第一帧的 zoom。 */
  startZoom: number
  /** 最远处的 zoom：一张墙海报正好等于一张成品海报。 */
  targetZoom: number
  /** 只有视口退化到会触发除零保护时才为 true。 */
  clamped: boolean
  /** 成品图的世界高度。 */
  pictureWorldHeight: number
  /** 成品图的世界宽度。 */
  pictureWorldWidth: number
  /** 最远处一张海报在屏幕上的高度（CSS 像素）。 */
  posterPixels: number
  /** 第一帧一张墙海报在屏幕上的高度（CSS 像素）。 */
  openingPosterPixels: number
  /** 成品图（画布）的上边界，世界 y。读数用。 */
  canvasTop: number
  /** 成品图（画布）的左边界，世界 x。读数用。 */
  canvasLeft: number
  /** 拉远结束的进度（面板 `pullProgress`）。 */
  settleProgress: number
}

/**
 * 建行。
 *
 * 行直接复用展示页的那套（`buildRows`），所以开场那几张墙上海报的排列、比例和尺寸
 * 与线上墙完全一致，包括竖/横两族的交替和每行自己的排布。
 *
 * @param posters 墙海报
 * @param settings lab 设置
 * @param viewport 视口（定行高）
 * @param travel 可选：进入拼接时冻结的行漂移（世界单位）
 */
export const buildLabScene = (
  posters: readonly Poster[],
  settings: LabSettings,
  viewport: ViewportSize,
  travel?: ReadonlyMap<number, number>,
): LabScene => {
  const rowHeight = rowHeightFor(viewport)
  const rows = buildRows(posters, { rowCount: settings.rows, speed: WALL_DRIFT * settings.driftMultiplier, rowHeight })
  return {
    rows,
    rowHeight,
    stackPeriod: stackPeriodOf(rows, rowHeight),
    travel: travel !== undefined ? new Map(travel) : new Map(),
  }
}

/**
 * 外部注入的起止取景（showcase 从当前墙视野切入时用）。
 *
 * 未提供的字段仍走 lab 默认（`openingZoom` / `startX/Y` / `-PICTURE_CENTRE`）。
 */
export type FramingOverride = {
  /** 覆盖开场 zoom（仍会与 targetZoom 取 max，避免推近）。 */
  startZoom?: number
  /** 覆盖终点 zoom（默认仍由成品图占屏推算）。 */
  targetZoom?: number
  /** 覆盖开场 pan。 */
  startPan?: { x: number; y: number }
  /** 覆盖终点 pan（默认 `-PICTURE_CENTRE`）。 */
  endPan?: { x: number; y: number }
}

/**
 * 算出两端的 zoom。
 *
 * `targetZoom` 是这套取景的核心：它让「一张墙海报」和「成品图里的一张海报」在屏幕上一样大。
 * 因为成品图的高度就是 `行数 × 行高`，所以这不是可调参数，而是一次测量。
 *
 * @param override 可选起止 zoom 覆盖
 */
export const computeFraming = (
  viewport: ViewportSize,
  scene: LabScene,
  settings: LabSettings,
  picture: Picture,
  override?: FramingOverride,
): Framing => {
  const pictureWorldHeight = picture.rows * scene.rowHeight
  const pictureWorldWidth = pictureWorldHeight * picture.aspect
  const fit = Math.min(
    (viewport.width * picture.share.width) / Math.max(1, pictureWorldWidth),
    (viewport.height * picture.share.height) / Math.max(1, pictureWorldHeight),
  )
  const measuredTarget = Math.max(DEGENERATE_ZOOM, fit)
  const targetZoom = override?.targetZoom !== undefined
    ? Math.max(DEGENERATE_ZOOM, override.targetZoom)
    : measuredTarget
  const requestedStart = override?.startZoom ?? settings.openingZoom
  // 起点的 zoom 不能比终点小，否则「拉远」会变成「推近」。
  const startZoom = Math.max(requestedStart, targetZoom)
  const centre = pictureCentreOf(picture)
  return {
    startZoom,
    targetZoom,
    clamped: measuredTarget > fit,
    pictureWorldHeight,
    pictureWorldWidth,
    posterPixels: scene.rowHeight * targetZoom,
    openingPosterPixels: scene.rowHeight * startZoom,
    canvasTop: centre.y - pictureWorldHeight / 2,
    canvasLeft: centre.x - pictureWorldWidth / 2,
    settleProgress: pullProgressOf(settings),
  }
}

/**
 * 拉远结束占整段动画的进度。
 *
 * 直接读面板 `pullProgress`（相对 `fillSeconds`）；旧 `pullSeconds` 已在 normalize 迁入。
 */
export const pullProgressOf = (settings: LabSettings): number =>
  clamp01(Math.max(0.05, settings.pullProgress))

/**
 * 取景 + 参数 → 动画相机对象。
 *
 * 相机自己维护运镜算法（**拉远 + 下移**，且平移速度由画框扩张速度推导，保证每一帧都包含
 * 上一帧的完整视野），外部只拿到一个"给进度、还视野"的对象。视口是相机的输入
 * （它决定可见范围），所以换尺寸就要换一台相机。
 *
 * 默认终点 pan 为**成品图中心的相反数**（`-PICTURE_CENTRE`）；showcase 可经 `override`
 * 注入当前墙视野的 start / 自定义 end。
 *
 * @param override 可选 startPan / endPan
 */
export const cameraFor = (
  framing: Framing,
  settings: LabSettings,
  viewport: ViewportSize,
  override?: FramingOverride,
): DollyCamera =>
  new DollyCamera(
    {
      startZoom: framing.startZoom,
      targetZoom: framing.targetZoom,
      settle: framing.settleProgress,
      startPan: override?.startPan ?? { x: settings.startX, y: settings.startY },
      endPan: override?.endPan ?? { x: -PICTURE_CENTRE.x, y: -PICTURE_CENTRE.y },
      panFollow: settings.panFollow,
      moveEase: {
        x1: settings.moveEaseX1,
        y1: settings.moveEaseY1,
        x2: settings.moveEaseX2,
        y2: settings.moveEaseY2,
      },
    },
    viewport,
  )

/**
 * 自由视野 zoom = 最远取景 × freeze。
 *
 * @param framing 取景结果
 * @param freeze 相对最远取景的倍数
 */
export const freeZoomOf = (framing: Framing, freeze: number): number =>
  framing.targetZoom * freeze

/**
 * 自由视野 pan：`freeX`/`freeY` 留空时跟随开场 `startX`/`startY`。
 *
 * @param settings 含 free / start 坐标的选项
 */
export const resolveFreePan = (
  settings: Pick<LabSettings, 'freeX' | 'freeY' | 'startX' | 'startY'>,
): { x: number; y: number } => ({
  x: settings.freeX ?? settings.startX,
  y: settings.freeY ?? settings.startY,
})

/**
 * 自由视野相机：只替换看这张图的镜头，不动动画本身。
 *
 * 平移留空时**跟随开场镜头**：开场镜头的 pan 就是面板上的 `startX` / `startY`，
 * 所以勾上自由视野的第一眼，看到的就是动画第一帧所对的同一个世界点。
 */
export const freeCameraFor = (
  framing: Framing,
  settings: LabSettings,
  viewport: ViewportSize,
): FreeCamera =>
  new FreeCamera(
    {
      zoom: freeZoomOf(framing, settings.freeze),
      pan: resolveFreePan(settings),
    },
    viewport,
  )

/**
 * 帧号 → 进度，并夹在合法范围内（越界只夹，不循环，所以首尾按钮都安全）。
 *
 * 时间轴不属于相机：相机只认进度。这个换算留在这一层，绘制与测试共用。
 */
export const progressOf = (index: number, totalFrames: number): { index: number; progress: number } => {
  const total = Math.max(1, totalFrames)
  const clamped = Math.max(0, Math.min(total - 1, Math.round(index)))
  return { index: clamped, progress: total <= 1 ? 0 : clamped / (total - 1) }
}

/**
 * Places the picture and anchor, then shifts them together when the assembly
 * start would sit outside the opening view.
 *
 * @param input Setup inputs
 * @param settings Normalized options
 * @param viewport Logical viewport
 */
export const placeAssemblyLayout = (
  input: {
    posters: readonly Poster[]
    picture: Picture
    framingOverride?: FramingOverride
    travel?: ReadonlyMap<number, number>
  },
  settings: Options,
  viewport: { width: number; height: number },
) => {
  const startPan = input.framingOverride?.startPan
    ?? { x: settings.startX, y: settings.startY }
  const layoutRowHeight = rowHeightFor(viewport)
  const designAnchor = { x: settings.anchorX, y: settings.anchorY }
  let placedAnchor = assemblyAnchorForStartPan(startPan, layoutRowHeight, designAnchor)
  let pictureCentre = input.picture.centre ?? pictureCentreForStartPan(startPan, layoutRowHeight)
  let picture: Picture = { ...input.picture, centre: pictureCentre }
  let endPan = input.framingOverride?.endPan
    ?? { x: -pictureCentre.x, y: -pictureCentre.y }
  let framingOverride: FramingOverride = {
    ...input.framingOverride,
    startPan,
    endPan,
  }
  let planOptions = {
    ...settings,
    anchorX: placedAnchor.x,
    anchorY: placedAnchor.y,
  }
  const scene = buildLabScene(input.posters, planOptions, viewport, input.travel)
  let framing = computeFraming(viewport, scene, planOptions, picture, framingOverride)
  const shift = assemblyStartShiftOf(placedAnchor, startPan, framing.startZoom, viewport)
  if (shift.x !== 0 || shift.y !== 0) {
    pictureCentre = { x: pictureCentre.x + shift.x, y: pictureCentre.y + shift.y }
    placedAnchor = { x: placedAnchor.x + shift.x, y: placedAnchor.y + shift.y }
    picture = { ...picture, centre: pictureCentre }
    endPan = input.framingOverride?.endPan
      ? { x: input.framingOverride.endPan.x - shift.x, y: input.framingOverride.endPan.y - shift.y }
      : { x: -pictureCentre.x, y: -pictureCentre.y }
    framingOverride = { ...framingOverride, endPan }
    planOptions = { ...planOptions, anchorX: placedAnchor.x, anchorY: placedAnchor.y }
    framing = computeFraming(viewport, scene, planOptions, picture, framingOverride)
  }
  const camera = cameraFor(framing, planOptions, viewport, framingOverride)
  return { pictureCentre, planOptions, scene, framing, camera }
}
