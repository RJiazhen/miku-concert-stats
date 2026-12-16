/**
 * 自由视野里的「取景框」：把动画相机这一刻的视野画成一个方框。
 *
 * 自由视野是检查工具——它换掉了预览镜头，于是**观众看到的不再是动画本身的构图**。没有这个框，
 * 就没法回答"动画此刻看的是哪一块"：自由视野放大 6 倍时，画面里全是远处的海报，
 * 动画镜头正在看的那片区域可能只有几十像素宽，完全辨认不出来。
 *
 * 因此这里只做一件事：拿动画相机这一帧的 `box`（世界矩形），用**当前绘制用的那套 zoom/pan**
 * 换算成屏幕坐标，画一个虚线方框。它画在所有海报之上，所以在任何缩放下都看得见。
 */

import type { FrameBox, View, Viewport } from '../shared/camera'

/** 画一个取景框需要的东西。 */
export type ViewFrameInput = {
  context: CanvasRenderingContext2D
  viewport: Viewport
  /** 这一帧真正画出去的视野（自由视野时是 FreeCamera）——方框按它的 zoom/pan 换算成屏幕坐标。 */
  view: View
  /** 动画相机在这一帧的视野：要框出来的就是它的 `box`，标注的也是它的 zoom。 */
  animated: View
  /** 后备比例：绘制入口已把它设在 context 上，这里只用于取整线宽。 */
  ratio: number
  /** Optional caption. Defaults to the animated-view zoom label. */
  label?: string
  /** Optional stroke colour. Defaults to the mint animated-view stroke. */
  stroke?: string
}

/** 方框的边线颜色（与 lab 的薄荷色强调一致）。 */
const FRAME_STROKE = '#8bffd3'
/** 方框外侧的一圈暗描边：浅色海报上也能看清。 */
const FRAME_SHADOW = '#04120ecc'
/** 方框小到看不清边框时，中心圆点的半径（CSS 像素）。 */
const DOT_RADIUS = 7
/** 小于这么多像素就认为边框糊成一团，改画中心圆点。 */
const MIN_BOX_PX = 8

/**
 * 把世界矩形换算成屏幕矩形。
 *
 * 变换与绘制入口完全相同：`screen = viewport/2 + (world + pan) * zoom`。所以方框与海报
 * 永远落在同一个坐标系里，不会出现"框在左边、海报在右边"。
 */
const screenRectOf = (
  frame: FrameBox,
  view: View,
  viewport: Viewport,
): { left: number; top: number; right: number; bottom: number } => {
  const toScreenX = (worldX: number): number => viewport.width / 2 + (worldX + view.pan.x) * view.zoom
  const toScreenY = (worldY: number): number => viewport.height / 2 + (worldY + view.pan.y) * view.zoom
  return {
    left: toScreenX(frame.left),
    top: toScreenY(frame.top),
    right: toScreenX(frame.right),
    bottom: toScreenY(frame.bottom),
  }
}

/**
 * 画出取景框。
 *
 * 调用时 `context` 必须处于**基础变换**（逻辑视口坐标），这样下面的线宽与虚线才是屏幕像素。
 */
export const paintViewFrame = (input: ViewFrameInput): void => {
  const { context, viewport, view, animated, ratio } = input
  const stroke = input.stroke ?? FRAME_STROKE
  const rect = screenRectOf(animated.box, view, viewport)
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  const centreX = (rect.left + rect.right) / 2
  const centreY = (rect.top + rect.bottom) / 2
  context.save()
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.lineJoin = 'miter'

  // 动画镜头看得比自由视野还宽（或者缩得很小）：边框会糊成几个像素，改画中心圆点。
  if (width < MIN_BOX_PX || height < MIN_BOX_PX) {
    const ring = (): void => {
      context.beginPath()
      context.arc(centreX, centreY, DOT_RADIUS, 0, Math.PI * 2)
      context.stroke()
    }
    context.strokeStyle = FRAME_SHADOW
    context.lineWidth = 4
    ring()
    context.strokeStyle = stroke
    context.lineWidth = 1.5
    ring()
    // 十字：即使圆心被海报盖住也能定位。
    context.beginPath()
    context.moveTo(centreX - DOT_RADIUS * 1.8, centreY)
    context.lineTo(centreX + DOT_RADIUS * 1.8, centreY)
    context.moveTo(centreX, centreY - DOT_RADIUS * 1.8)
    context.lineTo(centreX, centreY + DOT_RADIUS * 1.8)
    context.stroke()
    paintLabel(input, input.label ?? labelOf(animated.zoom), centreX, centreY - DOT_RADIUS * 2.4, stroke)
    context.restore()
    return
  }

  // 两层描边：先一条暗的做底，再一条薄荷色虚线。虚线在密集的海报上仍然读得出是"框"。
  context.beginPath()
  context.rect(rect.left, rect.top, width, height)
  context.setLineDash([])
  context.strokeStyle = FRAME_SHADOW
  context.lineWidth = 4
  context.stroke()
  context.setLineDash([10, 7])
  context.strokeStyle = stroke
  context.lineWidth = 1.5
  context.stroke()
  context.setLineDash([])

  paintLabel(input, input.label ?? labelOf(animated.zoom), rect.left, rect.top - 6, stroke)
  context.restore()
}

/** 标注文字：自由视野下最常问的就是"动画此刻拉到多少了"。 */
const labelOf = (animatedZoom: number): string => `动画视野 zoom ${animatedZoom.toFixed(4)}`

/**
 * 在屏幕坐标处画一条标注（带暗底，浅色海报上也读得清）。
 *
 * @param x 文字左端
 * @param baseline 文字的基线 y
 */
const paintLabel = (
  input: ViewFrameInput,
  text: string,
  x: number,
  baseline: number,
  stroke: string = FRAME_STROKE,
): void => {
  const { context } = input
  context.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace'
  context.textBaseline = 'alphabetic'
  const textWidth = context.measureText(text).width
  context.fillStyle = FRAME_SHADOW
  context.fillRect(x - 3, baseline - 12, textWidth + 8, 15)
  context.fillStyle = stroke
  context.fillText(text, x + 1, baseline)
}
