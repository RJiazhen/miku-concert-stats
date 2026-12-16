/**
 * 离屏画布工厂：浏览器走 `document`；Node 导出注入 `@napi-rs/canvas`。
 */

/** 与 thumbs / filled-tier 共用的最小画布形状。 */
export type OffscreenSurface = {
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D | null
}

/** 创建离屏表面；失败时返回 null。 */
export type OffscreenCanvasFactory = (width: number, height: number) => OffscreenSurface | null

let injectedFactory: OffscreenCanvasFactory | null = null

/**
 * 注册 Node（或测试）用的离屏工厂；传 `null` 恢复默认。
 *
 * @param factory 工厂
 */
export const setOffscreenCanvasFactory = (factory: OffscreenCanvasFactory | null): void => {
  injectedFactory = factory
}

/**
 * 分配离屏 canvas：优先注入工厂，否则浏览器 `document.createElement`。
 *
 * @param width 像素宽
 * @param height 像素高
 */
export const createOffscreenCanvas = (
  width: number,
  height: number,
): OffscreenSurface | null => {
  if (injectedFactory !== null) return injectedFactory(width, height)
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}
