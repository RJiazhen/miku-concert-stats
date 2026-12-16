/**
 * 单张海报的绘制。
 *
 * 整条绘制链只有这里接触 canvas：给定一个世界坐标、尺寸、旋转和不透明度，把一张海报画上去。
 * 裁剪（"这张在不在画框里"）由调用方判断，这里只负责画——这样"要不要画"和"怎么画"分开，
 * 后续调视觉时只改这一个文件。
 */

import { paintPosterCell } from '../../wall/renderer'
import type { PosterImages } from '../../wall/images'
import type { LodConfig, LodPaintPlan } from '../../wall/lod'
import type { Poster } from '../../wall/types'

/** 绘制一张海报需要的全部信息。 */
export type DrawPosterInput = {
  context: CanvasRenderingContext2D
  images: PosterImages
  poster: Poster | undefined
  /** 中心点，世界坐标。 */
  x: number
  y: number
  width: number
  height: number
  /** 旋转角（弧度）；0 是最常见的轴对齐情况。 */
  angle: number
  /** 不透明度 0–1。 */
  alpha: number
  /** 每个世界单位对应的设备像素数（决定圆角要不要退化成直角）。 */
  deviceScale: number
  /**
   * 行高 × zoom：lab 用来选 LOD 档；缺省走原图。
   */
  posterPx?: number
  /** LOD 门槛与烘焙高度；与 `posterPx` 一起传。 */
  lod?: LodConfig
  /** 覆盖自动混合计划（已填槽分两遍画时用）。 */
  paintPlan?: LodPaintPlan
}

/**
 * 画一张海报。
 *
 * @returns 是否真的画了（被跳过时返回 false，便于读数统计）。
 */
export const drawPoster = (input: DrawPosterInput): boolean => {
  const {
    context, images, poster, x, y, width, height, angle, alpha, deviceScale, posterPx, lod,
    paintPlan,
  } = input
  // 完全透明或图还没解析出来：不画，也不浪费一次路径。
  if (poster === undefined || alpha <= 0.004) return false

  context.globalAlpha = Math.max(0, Math.min(1, alpha))
  if (angle === 0) {
    // 最常见的情况：远处所有飞行中的海报都是轴对齐的，逐张 save/translate/rotate/restore
    // 在十万张的量级上是纯开销。
    paintPosterCell(
      context,
      poster,
      x - width / 2,
      y - height / 2,
      width,
      height,
      images,
      deviceScale,
      posterPx,
      lod,
      paintPlan,
    )
  } else {
    context.save()
    context.translate(x, y)
    context.rotate(angle)
    paintPosterCell(
      context,
      poster,
      -width / 2,
      -height / 2,
      width,
      height,
      images,
      deviceScale,
      posterPx,
      lod,
      paintPlan,
    )
    context.restore()
  }
  return true
}
