/**
 * 固定的动画视口。
 *
 * 动画的世界尺寸、取景和镜头全都只依赖这个常量，**不依赖预览区域的实际大小**。
 * 原因：墙面行高是 `rowHeightFor(viewport)` 的函数（见 `wall/config.ts`），而"一张墙海报 =
 * 一张成品海报"这个前提正是由行高决定的。如果视口跟着预览区域走，同一个参数在宽屏和窄屏上
 * 会得到不同的行高、不同的 `targetZoom`、不同的海报屏幕尺寸——同一份计划看起来就是两个动画。
 *
 * 所以这里定死一个 16:9 的设计分辨率；预览区域只负责**把它放进去**：
 *
 * ```
 * 预览区域（任意尺寸）            canvas（16:9，等比缩放）
 * ┌────────────────────┐         ┌──────────────┐
 * │                    │         │              │
 * │  ┌──────────────┐  │   ←     │   1920×1080  │
 * │  │   画面       │  │         │    的逻辑画布 │
 * │  └──────────────┘  │         └──────────────┘
 * └────────────────────┘
 * ```
 *
 * 上下（或左右）由 CSS 留黑边，预览画布按显示尺寸和设备像素比绘制。
 */

import type { Viewport } from './camera'

/**
 * 逻辑视口：动画按这个尺寸计算，永远不变。
 *
 * The preview backing size can change without changing the camera or LOD thresholds.
 */
export const DESIGN_VIEWPORT: Viewport = { width: 1920, height: 1080 }

/** 设计视口的宽高比（16 : 9），给页面做黑边布局用。 */
export const DESIGN_ASPECT = DESIGN_VIEWPORT.width / DESIGN_VIEWPORT.height

/**
 * 近距匹配半径默认值所用的参考 zoom：取该 zoom 下画面宽度的一半。
 *
 * 世界半宽 = `viewportWidth / (2 × zoom)`。
 */
export const NEAR_MATCH_RADIUS_REF_ZOOM = 0.138

/**
 * 近距匹配半径默认值（世界单位）。
 *
 * @param viewportWidth 逻辑视口宽（默认设计视口）
 */
export const nearMatchRadiusDefaultOf = (
  viewportWidth = DESIGN_VIEWPORT.width,
): number => viewportWidth / (2 * NEAR_MATCH_RADIUS_REF_ZOOM)

/** 把一个矩形按 `DESIGN_ASPECT` 等比缩放到能完整放进容器里，并居中。 */
export const letterbox = (
  container: { width: number; height: number },
): { left: number; top: number; width: number; height: number } => {
  const containerAspect = container.width / Math.max(1, container.height)
  const width = containerAspect > DESIGN_ASPECT ? container.height * DESIGN_ASPECT : container.width
  const height = containerAspect > DESIGN_ASPECT ? container.height : container.width / DESIGN_ASPECT
  return {
    left: (container.width - width) / 2,
    top: (container.height - height) / 2,
    width,
    height,
  }
}
