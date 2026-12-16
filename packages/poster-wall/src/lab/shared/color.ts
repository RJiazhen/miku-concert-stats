/**
 * 颜色工具：把海报的平均色换到 OKLab，再量两张海报有多接近。
 *
 * 「生成的海报按空槽位的颜色加权」这条规则需要两件事：
 *
 * 1. 一个**感知均匀**的空间——在 sRGB 里量距离会把"深蓝 vs 浅蓝"算得比"红 vs 蓝"还远；
 * 2. 一个不依赖任何外部库的实现——只在构建计划时跑几百万次，`colorjs.io` 是 devDependency，
 *    不能进运行时。
 *
 * 所以这里就三步：sRGB → 线性光 → LMS → OKLab（Björn Ottosson 的原始矩阵）。
 * 距离用欧氏距离（ΔE），量纲是 OKLab 的 L/a/b，典型值在 0.02–0.3 之间。
 */

/** 一个 OKLab 颜色：`l` 约 0–1，`a`/`b` 约 ±0.4。 */
export type Oklab = { l: number; a: number; b: number }

/** sRGB 分量（0–1）→ 线性光。 */
const linearize = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4

/**
 * sRGB（0–255）→ OKLab。
 *
 * @param r 红 0–255
 * @param g 绿 0–255
 * @param b 蓝 0–255
 */
export const srgbToOklab = (r: number, g: number, b: number): Oklab => {
  const red = linearize(r / 255)
  const green = linearize(g / 255)
  const blue = linearize(b / 255)
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

/** 两个颜色的 OKLab 距离（ΔE）；越小越接近。 */
export const oklabDistance = (one: Oklab, other: Oklab): number =>
  Math.hypot(one.l - other.l, one.a - other.a, one.b - other.b)
