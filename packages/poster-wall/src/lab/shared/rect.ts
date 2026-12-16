/**
 * 轴对齐矩形的几何工具。
 *
 * 这套判断在三个地方都要用，而且是同一个语义：
 * 1. 绘制层：一个海报是否与当前视野相交（`render/frame.ts`）；
 * 2. 计划构建：开场画框里的墙格（`data/plan/opening.ts` 的 `cellsInBox`）；
 * 3. 测试：独立核对"某个矩形在不在画框里"。
 *
 * 抽出来是为了让"重叠"只有一个定义——尤其是**边界相接算不算重叠**这种一眼看不出、
 * 却会改变几十万次判定的细节。
 */

/** 世界坐标下的一块轴对齐矩形（含边界）。 */
export type Rect = {
  left: number
  right: number
  top: number
  bottom: number
}

/** 一个矩形从「中心 + 尺寸」构造。海报与墙格都是用中心点表示的。 */
export const rectAt = (x: number, y: number, width: number, height: number): Rect => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - height / 2,
  bottom: y + height / 2,
})

/**
 * 两个矩形是否重叠 —— **边界相接也算重叠**（`>=` / `<=`）。
 *
 * 用于"看得见吗"这类判断：画框边缘的海报有一半在画面里，判成不重叠会让它既被裁掉又留在
 * 墙列表里。对裁剪来说多画一张边缘海报没有代价，对清除守卫来说少清一张却是必须的。
 */
export const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.right >= b.left && a.left <= b.right && a.bottom >= b.top && a.top <= b.bottom

/**
 * 两个矩形是否**有正面积的重叠** —— 仅仅边缘相接不算（`>` / `<`）。
 *
 * 用于"压在上面吗"这类判断：槽位是紧挨着铺满的，一张墙格与槽位边界相接很常见，
 * 那种情况它并不在图上，不该算作压在槽位上（否则整圈贴着槽位的海报都会被清掉）。
 */
export const rectsOverlapArea = (a: Rect, b: Rect): boolean =>
  a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom

/** 一个点是否在矩形内（含边界）。 */
export const rectContains = (rect: Rect, x: number, y: number): boolean =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom

/**
 * `outer` 是否完全覆盖 `inner`（含边界相贴）。
 *
 * 用于装饰盖住已填槽位 / 已填槽位盖住装饰后的原地清除。
 */
export const rectFullyContains = (outer: Rect, inner: Rect): boolean =>
  outer.left <= inner.left
  && outer.right >= inner.right
  && outer.top <= inner.top
  && outer.bottom >= inner.bottom

/**
 * 两个轴对齐矩形的裁剪相交面积（正重叠才有面积；仅边缘相接为 0）。
 *
 * 视野密度占比已改走网格并集（`coverage.unionCoverageFrac`）；本函数仍用于几何裁剪等精确面积。
 */
export const intersectionArea = (a: Rect, b: Rect): number => {
  const left = Math.max(a.left, b.left)
  const right = Math.min(a.right, b.right)
  const top = Math.max(a.top, b.top)
  const bottom = Math.min(a.bottom, b.bottom)
  const width = right - left
  const height = bottom - top
  if (width <= 0 || height <= 0) return 0
  return width * height
}
