/**
 * 生成流计划的公共类型。
 *
 * 依赖契约：类型层不依赖派出策略；`build-plan` / `posters` 都从这里取类型。
 */

import type { SpeedEase } from '../../shared/bezier'
import type { DollyCamera } from '../../shared/camera'

/** 成品图的一个槽位。 */
export type SlotRecord = {
  /** 成品图要求的海报索引（`slotPlan.posters` 的下标）。 */
  poster: number
  x: number
  y: number
  width: number
  height: number
  /** 从起点外扩的层级。 */
  level: number
  /** 负责这个槽位的生成海报在 `stream` 里的下标，-1 表示没有。 */
  lander: number
  /**
   * 槽位像素出现的进度。
   *
   * 真飞落位 = `arrive`；视野外直填 = `0`（开场已填好，镜头扫到即可见，无迁移动画）。
   */
  fillAt: number
}

/** 视野的一条边。 */
export type ViewEdge = 'top' | 'bottom' | 'left' | 'right'

/** 一张生成出来的海报：在视野外出生，穿过画面，落到槽位。 */
export type StreamPoster = {
  initialVx?: number
  openingRow?: number
  /** 在 `stream` 里的下标（= 绘制层的键）。 */
  index: number
  /** 它是什么图（`slotPlan.posters` 的下标）。 */
  poster: number
  /** 目标槽位下标。 */
  slot: number
  /** 出生点与目标（世界坐标）。 */
  spawnX: number
  spawnY: number
  targetX: number
  targetY: number
  /**
   * 飞行时实占的尺寸：高度沿用槽位高度（= 一行海报），宽度 = 高度 × **这张图自己的**长宽比。
   *
   * 所以一趟飞行从出生到落位都不会被拉伸——即使它落进的槽位要的是另一张（比例不同的）图。
   */
  width: number
  height: number
  /**
   * 弧线弯曲幅度（占弦长比例，带符号）。椭圆弧出生后直线飞槽，恒为 0。
   */
  swirl: number
  /**
   * 兼容字段：速度已改为全程按屏速推进，固定为 1。
   */
  tailU: number
  /** 兼容字段：固定为 1（无缓动尾段）。 */
  tailT: number
  /**
   * 兼容字段：落位路径改由计划级 `speedEase` 映射；写入时固定为 1。
   */
  speedBias: number
  /**
   * 兼容字段：与 `speedBias` 同为 1。
   */
  speedRampEnd: number
  /**
   * 视觉出生时已走到的**路径**比例（0 = 仍在 spawn，1 = 已在槽位）。
   *
   * 写入前经 `normalizePathU`：贴端点收成精确 `0` / `1`。真飞为 `0`；`=== 1` 即直填、无飞行段。
   */
  timeFrom: number
  /**
   * 路径积分起点（= `pathStart` = 进框时刻）；真飞时与 `launch` 对齐。
   */
  decidedAt: number
  /**
   * 飞行段开始进度：真飞时 = `decidedAt`（= 进框）；框外由绘制裁剪。
   *
   * 全程不进视野时等于 `arrive`（不画飞行段，只靠槽位层出现）。
   */
  launch: number
  /**
   * 名次承诺进度（额度写出帧）。与 `launch` / `decidedAt` 对齐。
   */
  generatedAt: number
  /**
   * 飞行段停止绘制的进度：离开视野或 `arrive`。
   *
   * 出视野后直接消失；到 `arrive` 再由槽位层接上（若槽位已在画面里）。
   */
  drawUntil: number
  /** 落位进度；到达后飞行层立即消失，由槽位层接上。 */
  arrive: number
  /** Early speed-change amount for initial-wall posters. `0` leaves the curve unchanged. */
  bend: number
  /** True when this flight starts on the initial poster wall. */
  fromOpening: boolean
  /** 从哪条边进入视野；`null` 表示决策时刻的弦不穿当时画框（稍后仍可能进扩大后的视野）。 */
  edge: ViewEdge | null
}

/**
 * 开场画框里的那几张墙上海报。
 *
 * 这是整段动画里**唯一**真实存在的墙上海报：画面背景始终是空的，它们一开场就飞散离开，
 * 之后什么都不补。它们的尺寸来自墙的行高与各自的长宽比，所以第一帧看起来像墙的一小片。
 */
export type OpeningPoster = {
  openingRow?: number
  /** 它是什么图（`slotPlan.posters` 的下标）。 */
  poster: number
  /** 初始位置与尺寸（世界坐标）。 */
  x: number
  y: number
  width: number
  height: number
  /** 飞散终点。 */
  targetX: number
  targetY: number
  /** 飞散的进度（到达即消失）。 */
  arrive: number
  /** Early speed-change amount. */
  bend: number
}

/** 计划里给读数/调试用的一组计数。 */
export type PlanReport = {
  slots: number
  levels: number
  /** 生成出来的落位者总数（= 槽位数）。 */
  stream: number
  /** 开场画框里的墙上海报数量（画面里唯一的"现成"海报）。 */
  openingPosters: number
  /** 最终与槽位同图的落位者数量。 */
  exactLandings: number
  firstArrival: number
  lastArrival: number
  /** 最长的一趟飞行（进度差）。 */
  longestFlight: number
  /** 相机拉到最远的进度。 */
  settleProgress: number
  /** 真的有海报出生的帧数。 */
  spawnFrames: number
  /** 单帧出生数量的峰值。 */
  maxSpawnPerFrame: number
  /** 平均每帧出生数量。 */
  meanSpawnPerFrame: number
  /** 是否处于装配调试模式（目标图直接出现在槽位上，没有任何飞行海报）。 */
  assemblyOnly: boolean
  /** 是否处于运镜调试模式（成品图从第 0 帧起就是完整的，没有任何过程）。 */
  pictureOnly: boolean
  /** 开场板块在画框**下方**补了几行。 */
  openingRowsBelow: number
  /**
   * 相机停稳那一刻的**已装配比例**（按曲线算）。
   */
  assembledAtSettle: number
  /** 第一张与最后一张落位的进度（曲线的 0 与 1 落在哪里）。 */
  fillFrom: number
  fillTo: number
  buildMs: number
}

/** 一份生成流计划。 */
export type PosterPlan = {
  rowVelocities: number[]
  /** Fixed wall frames share a single scale and origin with the live opening. */
  fixed?: {
    brake: number
    resampleFlight?: boolean
    startOffsets: Float32Array
    driftAdjustment?: number
    frames: import('../../../wall/wall-frames').WallFrames
    pictureCentre: { x: number; y: number }
    rowHeight: number
  }
  /** 动画总时长（秒）。 */
  durationSeconds: number
  /**
   * 墙飞：局部时间 → 相对速度的贝塞尔（面板 `speedEase*`）；路程为其积分归一。
   * 受 `pathEaseAffectsSpeed` 约束。
   */
  speedEase: SpeedEase
  /** 为 true 时用 `speedEase` 积分得路程；false 时路程随时间线性（匀速）。 */
  pathEaseAffectsSpeed: boolean
  /** settle→片尾世界速度上限（0 = 不限制）；绘制端与计划同尺。 */
  postSettleMaxWorld: number
  /** 落位进框窗起点（装配窗前派生提前量）。 */
  landerOpenProgress: number
  /** 帧跨度（`ceil(duration*60)-1`），绘制端积分步长用。 */
  frameCount: number
  slots: SlotRecord[]
  /**
   * Wall poster ids that are not portrait slot artwork.
   *
   * Their lattice index is `slotPlan.posters.length` plus the position in this list,
   * so opening cells can still draw the poster that was on the wall.
   */
  extraPosterIds: string[]
  stream: StreamPoster[]
  /** 开场画框里的那几张墙上海报（画面里唯一的现成海报）。 */
  opening: OpeningPoster[]
  camera: DollyCamera
  settleProgress: number
  /** 填充曲线意义上的已装配比例（与实际 arrive 帧配额可有偏差）。 */
  assembledFractionAt: (progress: number) => number
  report: PlanReport
}
