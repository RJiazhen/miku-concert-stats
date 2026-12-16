/**
 * 相机：一个自持状态的对象，对外只暴露「给我一个进度，给你这一帧的视野」。
 *
 * 这里是「镜头怎么动」的唯一定义。绘制层与海报数据层都只通过 `viewAt(progress)` 拿结果，
 * 不各自抄一份公式——两边算出来的画框一旦不一致，裁剪和可见性判断就会互相矛盾。
 *
 * 两种相机实现同一个接口：
 * - `DollyCamera`：动画自己的相机，**拉远 + 下移**，并保证「每一帧都完整包含上一帧的视野」。
 *   zoom 从 `startZoom` 指数退到 `targetZoom`（速度分布由 `moveEase` 这条贝塞尔曲线决定）；
 *   pan 的速度**由画框扩张的速度推导**（见 `panAt`），所以不可能跑到扩张前面去。
 * - `FreeCamera`：自由视野，纯粹是检查工具，只有固定的 zoom 与 pan，其余字段保持真实进度。
 */

import { easeAt, timeOfFraction, type BezierEase } from './bezier'
import { clamp01 } from './normalize'

/** 一个视口（CSS 像素）。 */
export type Viewport = { width: number; height: number }

/** 世界坐标下的一块矩形。 */
export type FrameBox = { left: number; right: number; top: number; bottom: number }

/**
 * 某一帧的**视野对象**：相机对外返回的唯一结果。
 *
 * 绘制层拿它做世界→屏幕的变换，裁剪层拿 `box` 做可见性判断——两者来自同一次计算，
 * 所以不可能出现「画的时候按一个 zoom、裁剪时按另一个」。
 */
export type View = {
  /** 这一帧在动画里的进度（0 = 第一帧，1 = 最后一帧）。 */
  progress: number
  /** 每世界单位多少屏幕像素。 */
  zoom: number
  /**
   * 世界坐标下的平移。
   *
   * 语义是「屏幕中心下那个世界点的相反数」：`pan = -point`。绘制时先把世界平移 `pan`
   * 再缩放，所以 `pan` 为 `(-anchor)` 时相机正对着锚点。
   */
  pan: { x: number; y: number }
  /** 这一帧可见的世界矩形，裁剪与可见性判断都用它。 */
  box: FrameBox
}

/** 相机接口：任何能"按进度给出视野"的东西。 */
export type CameraLike = {
  viewAt: (progress: number) => View
}

/**
 * 由「zoom + pan」得到可见的世界矩形。
 *
 * 提成纯函数，是因为自由视野与动画相机是两套值：绘制变换用哪套，裁剪就必须用哪套。
 */
export const boxOf = (zoom: number, pan: { x: number; y: number }, viewport: Viewport): FrameBox => {
  const halfWidth = viewport.width / (2 * zoom)
  const halfHeight = viewport.height / (2 * zoom)
  return {
    left: -pan.x - halfWidth,
    right: -pan.x + halfWidth,
    top: -pan.y - halfHeight,
    bottom: -pan.y + halfHeight,
  }
}

/** 动画相机的形状（世界尺寸与时间表）。 */
export type DollyConfig = {
  /** 开场 zoom。 */
  startZoom: number
  /** 最远处 zoom。 */
  targetZoom: number
  /** 拉远结束的进度（0–1），之后完全静止。 */
  settle: number
  /**
   * 开场 pan（镜头正对的世界点是它的相反数）。
   *
   * 语义与 `View.pan` 相同。
   */
  startPan: { x: number; y: number }
  /**
   * 终点的 pan。
   *
   * 取景把成品图摆在世界原点，所以终点的正确值是 `(0, 0)`——镜头最后正对成品图的中心。
   * 相机在下移时会停在离它不近的地方：见 `panAt` 里的"嵌套"约束。
   */
  endPan: { x: number; y: number }
  /**
   * 平移跟随画框扩张的程度：0 = 不平移，1 = 用满画框给出的余量。
   *
   * 「每一帧都包含上一帧」要求平移**不快于**画框的扩张，所以这个值 > 1 没有意义，
   * 会被夹到 1。小于 1 时平移更保守（画面稳一些，但离终点构图更远）。
   */
  panFollow: number
  /**
   * 拉远的缓动曲线（CSS `cubic-bezier` 的四个控制点）。
   *
   * 横轴是归一化时间、纵轴是"已经拉远了多少"，所以曲线的**斜率就是这一瞬间的拉远速度**：
   * 起点斜率大 = 起步先冲出去，终点斜率为 0 = 到位时速度归零、不顿一下。
   * 端点固定在 (0,0) / (1,1)，所以换曲线不会改变起止 zoom，只改中段的速度分布。
   *
   * 面板上用同一个贝塞尔曲线组件调（与装配曲线共用 `shared/bezier.ts`）。
   */
  moveEase: BezierEase
}

/**
 * 动画自己的相机。
 *
 * 运动算法完全封装在内部：外部只知道"第 p 帧看到什么"，不知道 zoom 是插值来的、
 * pan 是怎么从开场镜头滑到终点的。想换一种运镜（比如加一段停顿、改成先快后慢），
 * 只需改这个类里的 `panAt` / `zoomAt`，绘制与数据层都不用动。
 */
export class DollyCamera implements CameraLike {
  /** 先算好，避免每帧比较两个浮点。 */
  private readonly still: boolean

  constructor(private readonly config: DollyConfig, private readonly viewport: Viewport) {
    this.still = config.startZoom <= config.targetZoom
  }

  /** 开场镜头正对的世界点。 */
  get startPoint(): { x: number; y: number } {
    return { x: -this.config.startPan.x, y: -this.config.startPan.y }
  }

  /** 终点镜头正对的世界点。 */
  get endPoint(): { x: number; y: number } {
    return { x: -this.config.endPan.x, y: -this.config.endPan.y }
  }

  /** 开场 zoom。 */
  get startZoom(): number {
    return this.config.startZoom
  }

  /** 最远处 zoom。 */
  get targetZoom(): number {
    return this.config.targetZoom
  }

  /** 运镜结束的进度。 */
  get settle(): number {
    return this.config.settle
  }

  /**
   * 归一化的运镜时间：0 = 开场，1 = 到位。
   *
   * zoom 与 pan 共用它，所以两者严格同时开始、同时结束——这就是"一段运镜"。
   */
  private timeAt(progress: number): number {
    if (!(this.config.settle > 0)) return 0
    return clamp01(progress / this.config.settle)
  }

  /**
   * 运镜的缓动时间：曲线在归一化时间上的取值。
   *
   * 两端与线性时间一致（0 与 1），中段由曲线决定：斜率大的地方镜头退得快，斜率为 0 的地方
   * 几乎停住。曲线本身来自面板，这里不假设任何形状。
   */
  private easedTime(progress: number): number {
    return easeAt(this.config.moveEase, this.timeAt(progress))
  }

  /**
   * 某一刻的 zoom。
   *
   * 在**缓动之后**的时间里做指数插值：这样每一步的 zoom 比值恒定（视觉上是匀速后退），
   * 而速度分布由 `moveEase` 曲线决定——默认起步快、末段回落。快慢的总量由 `settle` 决定
   * （面板上是「运镜时长」秒数）。
   */
  private zoomAt(progress: number): number {
    // 起止相同的相机在任意时刻都是同一个 zoom。
    if (this.still) return this.config.targetZoom
    const te = this.easedTime(progress)
    if (te >= 1) return this.config.targetZoom
    return this.config.startZoom * (this.config.targetZoom / this.config.startZoom) ** te
  }

  /**
   * `zoomAt` 的反函数：某个 zoom 出现在哪一刻。
   *
   * 生成规则需要它——"zoom 退到 0.178 / 0.015 时是第几帧"得先知道，再决定那张海报
   * 是纯随机还是按颜色挑、以及还要不要生成新的海报。因为 zoom 现在走缓出曲线，
   * 这里必须把曲线反解回来，否则两个阈值会落在错误的帧上。
   *
   * @param zoom 目标 zoom；超出 `[targetZoom, startZoom]` 时夹到区间端点
   */
  progressAtZoom(zoom: number): number {
    if (this.still) return 0
    const start = this.config.startZoom
    const target = this.config.targetZoom
    if (zoom >= start) return 0
    if (zoom <= target) return this.config.settle
    // 先反解 zoom 的指数插值，得到"缓动之后的时间"（曲线的纵轴）。
    const eased = clamp01(Math.log(zoom / start) / Math.log(target / start))
    // 再把纵轴反解回横轴：曲线的反函数，与装配曲线用的是同一张表。
    const t = timeOfFraction(this.config.moveEase, eased)
    return clamp01(t) * this.config.settle
  }

  /**
   * 平移进度 0–1：**由画框扩张的比例决定，而不是时间**。
   *
   * 「第 t 帧必须完整包含第 t−dt 帧」等价于：这一帧的平移不超过这一帧画框涨出来的那一段。
   * 半高 `half = viewport/2 / zoom`，所以取
   *
   *     g = (half(t) − half(0)) / (half(1) − half(0))
   *
   * 就得到 `|Δpan(t)| = |Δpan_total|·g ≤ half(t) − half(0)`（只要 `|Δpan_total| ≤ half(1) − half(0)`）。
   * 换句话说：画框涨多少，镜头才准往下走多少——这样平移永远追不上扩张，嵌套关系恒成立。
   * 若起点离得太远、总位移超出画框的扩张量，就把 `panFollow` 折到安全值。
   */
  private panFraction(progress: number): number {
    const start = this.config.startZoom
    const target = this.config.targetZoom
    if (start <= target) return 0
    const zoom = this.zoomAt(progress)
    // 半高与 1/zoom 成正比：用它算扩张比例，端点由 zoom 端点定。
    const grown = clamp01((1 / zoom - 1 / start) / (1 / target - 1 / start))
    return grown * this.followOf()
  }

  /** 实际的跟随系数：夹在 [0, 1]，并保证总位移不超出画框的扩张量（否则嵌套必然被破坏）。 */
  private followOf(): number {
    const halfWidth = this.viewport.width / 2
    const halfHeight = this.viewport.height / 2
    const start = this.config.startZoom
    const target = this.config.targetZoom
    if (start <= target) return 0
    const growX = halfWidth / target - halfWidth / start
    const growY = halfHeight / target - halfHeight / start
    const travelX = Math.abs(this.config.endPan.x - this.config.startPan.x)
    const travelY = Math.abs(this.config.endPan.y - this.config.startPan.y)
    const limitX = travelX > 0 ? growX / travelX : Number.POSITIVE_INFINITY
    const limitY = travelY > 0 ? growY / travelY : Number.POSITIVE_INFINITY
    return clamp01(Math.min(clamp01(this.config.panFollow), limitX, limitY))
  }

  /**
   * 某一刻的 pan：从开场镜头滑到终点，滑块是**画框扩张的比例**（见 `panFraction`）。
   *
   * 因为滑块由扩张驱动，`box(t + dt)` 恒包含 `box(t)`：观众永远不会看到视野"缩回去"或
   * 平移到没看过的地方。
   */
  private panAt(progress: number): { x: number; y: number } {
    const g = this.panFraction(progress)
    return {
      x: this.config.startPan.x + (this.config.endPan.x - this.config.startPan.x) * g,
      y: this.config.startPan.y + (this.config.endPan.y - this.config.startPan.y) * g,
    }
  }

  /** 这一帧的视野。 */
  viewAt(progress: number): View {
    const zoom = this.zoomAt(progress)
    const pan = this.panAt(progress)
    return { progress, zoom, pan, box: boxOf(zoom, pan, this.viewport) }
  }
}

/** 自由视野的配置：固定的 zoom 与平移。 */
export type FreeConfig = {
  zoom: number
  pan: { x: number; y: number }
}

/**
 * 自由视野相机：检查工具，不是动画的一部分。
 *
 * 它只有一个固定的 zoom 与 pan，但**仍然接收进度并原样返回**——因为海报数据是按进度算的，
 * 视野只是换了看它的镜头。这样拖动滑杆不会重建任何动画数据。
 */
export class FreeCamera implements CameraLike {
  constructor(private readonly config: FreeConfig, private readonly viewport: Viewport) {}

  /** 这一帧的视野：zoom/pan 固定，只有进度跟随。 */
  viewAt(progress: number): View {
    const { zoom, pan } = this.config
    return { progress, zoom, pan, box: boxOf(zoom, pan, this.viewport) }
  }
}
