/**
 * 三次贝塞尔缓动：直接用 [`bezier-easing`](https://github.com/gre/bezier-easing)。
 *
 * 这个库就是 CSS `cubic-bezier(x1, y1, x2, y2)` 的实现（Firefox 的算法），所以面板上的曲线
 * 与浏览器里同一条 CSS 曲线**逐点相同**——复制出去贴到 CSS 里，行为不会有一点偏差。
 * 求值、牛顿迭代、二分兜底都在库里，这里只补两件它没提供的事：
 *
 * 1. **反解**：装配计划要的是"已装配比例到 n 时对应哪一刻"，也就是曲线的逆函数；
 * 2. **参数文本**：面板上"复制参数"要的 `cubic-bezier(...)` 字符串。
 *
 * 曲线的两个端点固定在 `(0, 0)` / `(1, 1)`，所以它永远从 0 走到 1：横轴是填充时间，
 * 纵轴是已装配比例。
 */

import BezierEasing from 'bezier-easing'

/** 一条缓动曲线的两个控制点（端点固定）。 */
export type BezierEase = {
  /** 第一个控制点的 x（0–1）。 */
  x1: number
  /** 第一个控制点的 y（0–1）。 */
  y1: number
  /** 第二个控制点的 x（0–1）。 */
  x2: number
  /** 第二个控制点的 y（0–1）。 */
  y2: number
}

/** 把数字夹到 0–1。 */
const clampUnit = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value)

/** 反解表的采样数：1024 段把目标夹到一个小区间，再在区间内二分到机器精度。 */
const INVERSE_STEPS = 1024

/**
 * 反解里的二分次数。
 *
 * 表只负责把目标夹进 `1/INVERSE_STEPS` 宽的区间，真正的精度靠在这个区间里对 `at()` 二分：
 * 24 次之后区间宽度是 `1/2^24`，足以让"zoom → 进度 → zoom"的往返落到 1e-9 以内
 * （`progressAtZoom` 的反函数性质要靠它，阈值才落在正确的帧上）。
 */
const INVERSE_REFINE = 24

/** 一份缓动的求值器与反解表；按四个控制点缓存，避免每帧重复构造。 */
type Easing = {
  /** 正解：时间 0–1 → 已装配比例 0–1。 */
  at: (x: number) => number
  /** 反解：已装配比例 0–1 → 时间 0–1。 */
  inverse: (fraction: number) => number
}

/** 已构造的缓动，键就是四个控制点。 */
const cache = new Map<string, Easing>()

/**
 * 取一条曲线的求值器（带缓存）。
 *
 * `bezier-easing` 要求两个控制点的 x 落在 0–1（否则曲线自交、反函数不唯一），
 * 所以这里照样夹一次——即使调用方已经从 `LIMITS` 拿到了合法值。
 *
 * @param ease 曲线
 */
export const easingOf = (ease: BezierEase): Easing => {
  const x1 = clampUnit(ease.x1)
  const x2 = clampUnit(ease.x2)
  const y1 = clampUnit(ease.y1)
  const y2 = clampUnit(ease.y2)
  const key = `${x1},${y1},${x2},${y2}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit

  const at = BezierEasing(x1, y1, x2, y2)
  // 反解表：`ys[i]` 是 `i / INVERSE_STEPS` 处的已装配比例。y 随 x 单调（两个 y 都夹在 0–1，
  // 曲线不会回头），所以表是单调的，二分查表即可反解。
  const ys = new Float64Array(INVERSE_STEPS + 1)
  for (let step = 0; step <= INVERSE_STEPS; step += 1) ys[step] = at(step / INVERSE_STEPS)

  /**
   * 反解：给定已装配比例，求它对应的填充时间。
   *
   * 先用表把目标夹到一个小区间，再在区间里对 `at()` 二分到机器精度。因为装配比例必须单调
   * 不减（两个 y 控制点都夹在 0–1，曲线不会回头），这个反函数唯一。
   */
  const inverse = (fraction: number): number => {
    const target = clampUnit(fraction)
    if (target <= 0) return 0
    if (target >= 1) return 1
    let low = 0
    let high = INVERSE_STEPS
    while (high - low > 1) {
      const mid = (low + high) >> 1
      if (ys[mid]! < target) low = mid
      else high = mid
    }
    // 表外再细分：`lo` / `hi` 一定夹住目标（表端点 0 与 1 已提前返回）。
    let lo = low / INVERSE_STEPS
    let hi = high / INVERSE_STEPS
    for (let step = 0; step < INVERSE_REFINE; step += 1) {
      const mid = (lo + hi) / 2
      if (at(mid) < target) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  const easing: Easing = { at, inverse }
  cache.set(key, easing)
  return easing
}

/**
 * 缓动值：填充时间 `x` 处的已装配比例。
 *
 * @param ease 曲线
 * @param x 归一化填充时间 0–1
 */
export const easeAt = (ease: BezierEase, x: number): number => easingOf(ease).at(clampUnit(x))

/** The final fraction of a flight reserved for linear braking from peak speed. */
export type SpeedEase = BezierEase & { brake?: number }

/** 时间→速度曲线的路程积分采样段数。 */
const SPEED_PATH_STEPS = 256

/** 速度曲线的累计路程表（相对单位；绘制时再除以 total）。 */
type SpeedPathIntegral = {
  total: number
  cumulative: Float64Array
}

const speedPathCache = new Map<string, SpeedPathIntegral>()

/**
 * 为时间→速度贝塞尔建累计路程表：`∫₀^{i/N} easeAt(t) dt`。
 *
 * @param ease 速度曲线（横=局部时间，纵=相对速度）
 */
const speedPathIntegralOf = (ease: BezierEase): SpeedPathIntegral => {
  const x1 = clampUnit(ease.x1)
  const y1 = clampUnit(ease.y1)
  const x2 = clampUnit(ease.x2)
  const y2 = clampUnit(ease.y2)
  const key = `spd:${x1},${y1},${x2},${y2}`
  const hit = speedPathCache.get(key)
  if (hit !== undefined) return hit
  const at = easingOf(ease).at
  const cumulative = new Float64Array(SPEED_PATH_STEPS + 1)
  let total = 0
  let prevV = at(0)
  for (let step = 1; step <= SPEED_PATH_STEPS; step += 1) {
    const t = step / SPEED_PATH_STEPS
    const v = at(t)
    total += (prevV + v) * 0.5 / SPEED_PATH_STEPS
    cumulative[step] = total
    prevV = v
  }
  const table: SpeedPathIntegral = { total, cumulative }
  speedPathCache.set(key, table)
  return table
}

/**
 * 时间→速度曲线 → 已走路程比例。
 *
 * `u(τ) = ∫₀^τ v(t) dt / ∫₀¹ v(t) dt`，其中 `v = easeAt(ease, ·)`。
 * 默认线性 `v∝τ`（静起步匀加速）时 `u ≈ τ²`。
 *
 * @param ease 速度曲线
 * @param local 飞行局部时间 0–1
 */
export const pathFractionFromSpeedEase = (ease: SpeedEase, local: number): number => {
  if (local <= 0) return 0
  if (local >= 1) return 1
  const brake = ease.brake ?? 0
  const peak = 1 - brake
  // Compress the speed curve into the acceleration phase, then integrate the
  // braking triangle. Normalize both areas together for continuous velocity.
  if (ease.x1 === ease.y1 && ease.x2 === ease.y2) {
    return local <= peak ? local * local / peak : 1 - (1 - local) ** 2 / brake
  }
  const table = speedPathIntegralOf(ease)
  const area = peak * table.total + brake / 2
  if (local > peak) return 1 - (1 - local) ** 2 / (2 * brake * area)
  const t = local / peak
  if (!(area > 1e-15)) return local
  const x = t * SPEED_PATH_STEPS
  // Integrate the first velocity ramp from rest to preserve the initial tangent.
  if (x < 1) return table.cumulative[1]! * x * x * peak / area
  const i = Math.min(SPEED_PATH_STEPS - 1, Math.floor(x))
  const f = x - i
  const covered = table.cumulative[i]! * (1 - f) + table.cumulative[i + 1]! * f
  return clampUnit(covered * peak / area)
}

/**
 * 反解：已装配比例 `fraction` 对应的填充时间。
 *
 * 计划的到位时间表就是这一条：第 `r` 张落位在 `inverse(r / total)` 处。
 *
 * @param ease 曲线
 * @param fraction 已装配比例 0–1
 */
export const timeOfFraction = (ease: BezierEase, fraction: number): number =>
  easingOf(ease).inverse(fraction)

/** 一条曲线的参数文本，形如 `cubic-bezier(0.3333, 0.3333, 0.6667, 0.6667)`。 */
export const formatEase = (ease: BezierEase, digits = 4): string =>
  `cubic-bezier(${[ease.x1, ease.y1, ease.x2, ease.y2]
    .map((value) => value.toFixed(digits).replace(/0+$/, '').replace(/\.$/, ''))
    .join(', ')})`

/** 一个预设曲线：面板上的一颗按钮。 */
export type EasePreset = {
  /** 稳定的标识，只用于 `key`。 */
  id: string
  /** 按钮上的中文标签。 */
  label: string
  /** 曲线本身。 */
  ease: BezierEase
}

/**
 * 面板上快速切换的几条曲线。
 *
 * `线性` 是默认值：已装配比例随时间匀速增长，也就是"每秒长出来的面积一样多"。
 * 线性的控制点用 `(1/3, 1/3)` 与 `(2/3, 2/3)`——此时曲线严格等于 `y = x`，
 * 而且两端斜率恒为 1，反解表里不会出现 0/0 的退化段。
 */
export const EASE_PRESETS: readonly EasePreset[] = [
  { id: 'linear', label: '线性', ease: { x1: 1 / 3, y1: 1 / 3, x2: 2 / 3, y2: 2 / 3 } },
  { id: 'ease-in', label: '缓入', ease: { x1: 0.42, y1: 0, x2: 1, y2: 1 } },
  { id: 'ease-out', label: '缓出', ease: { x1: 0, y1: 0, x2: 0.58, y2: 1 } },
  { id: 'ease-in-out', label: '缓入缓出', ease: { x1: 0.42, y1: 0, x2: 0.58, y2: 1 } },
  { id: 'strong-in-out', label: '强 S 形', ease: { x1: 0.85, y1: 0, x2: 0.15, y2: 1 } },
] as const

/** 装配默认曲线：`cubic-bezier(0.42, 0, 0.716, 0.6344)`（前缓后稍快）。 */
export const DEFAULT_EASE: BezierEase = {
  x1: 0.42,
  y1: 0,
  x2: 0.716,
  y2: 0.6344,
}

/**
 * 运镜（相机）的默认曲线：`cubic-bezier(0.25, 0.9, 0.39, 1)`。
 *
 * 形状与旧版 `te = 1 − (1 − t)^4` 几乎一致（逐点最大差 0.009）：起步速度是匀速的约 3.7 倍，
 * 末段速度归零，所以镜头"先冲出去、再慢慢停稳"。两个控制点都留在框内，拖动时手感正常。
 */
export const CAMERA_EASE: BezierEase = { x1: 0.25, y1: 0.9, x2: 0.39, y2: 1 }

/**
 * 运镜曲线的预设。
 *
 * 与装配曲线共用同一套曲线定义，但顺序不同：这里默认的是"先冲后收"，因为相机的观感正是
 * 起步要快、到位要静；线性只作为对照。
 */
export const CAMERA_PRESETS: readonly EasePreset[] = [
  { id: 'swoop', label: '先冲后收', ease: CAMERA_EASE },
  { id: 'linear', label: '线性', ease: EASE_PRESETS[0]!.ease },
  { id: 'ease-in', label: '缓入', ease: EASE_PRESETS[1]!.ease },
  { id: 'ease-in-out', label: '缓入缓出', ease: EASE_PRESETS[3]!.ease },
] as const

const LINEAR_EASE: BezierEase = { x1: 1/3, y1: 1/3, x2: 2/3, y2: 2/3 }

/** Linear transition from the wall density to the outer flight density. */
export const DENSITY_EASE: BezierEase = LINEAR_EASE

/** Presets for the flight-density transition. */
export const DENSITY_PRESETS: readonly EasePreset[] = [
  { id: 'linear', label: '线性', ease: DENSITY_EASE },
  { id: 'ease-in', label: '缓入', ease: EASE_PRESETS[1]!.ease },
  { id: 'ease-out', label: '缓出', ease: EASE_PRESETS[2]!.ease },
  { id: 'ease-in-out', label: '缓入缓出', ease: EASE_PRESETS[3]!.ease },
]
const SLOW_FAST_EASE: BezierEase = { x1: 0.5146, y1: 0, x2: 1, y2: 0.5721 }
const STRONGER_EASE: BezierEase = { x1: 0.9, y1: 0, x2: 0.98, y2: 0.08 }
const EASE_IN_EASE: BezierEase = { x1: 0.42, y1: 0, x2: 0.58, y2: 1 }

/**
 * 墙飞默认速度曲线：线性 `v∝τ`（静起步匀加速）。
 *
 * 横轴 = 飞行局部时间，纵轴 = 相对速度；路程为速度积分，故 `u ≈ τ²`。
 */
export const FLIGHT_ACCEL_EASE: BezierEase = LINEAR_EASE

/** @deprecated 同 {@link FLIGHT_ACCEL_EASE}；保留别名以免旧引用断裂。 */
export const SPEED_EASE: BezierEase = FLIGHT_ACCEL_EASE

/** 旧「时间→路程」形的匀加速近似（现作速度曲线的「前慢后快」预设）。 */
const LEGACY_PATH_ACCEL_EASE: BezierEase = { x1: 0.33, y1: 0, x2: 0.67, y2: 0.33 }

/** 墙飞速度曲线预设（时间→相对速度）。 */
export const SPEED_PRESETS: readonly EasePreset[] = [
  { id: 'accel', label: '匀加速', ease: FLIGHT_ACCEL_EASE },
  { id: 'slow-fast', label: '前慢后快', ease: SLOW_FAST_EASE },
  { id: 'legacy-accel', label: '更慢起步', ease: LEGACY_PATH_ACCEL_EASE },
  { id: 'stronger', label: '更强', ease: STRONGER_EASE },
  { id: 'ease-in', label: '缓入', ease: EASE_IN_EASE },
] as const

/** 同 {@link SPEED_PRESETS}（面板「飞行匀加速」）。 */
export const FLIGHT_ACCEL_PRESETS: readonly EasePreset[] = SPEED_PRESETS

/**
 * 两条曲线的四个数是否完全相同。
 *
 * 面板用它判断"是否偏离默认 / 是否是某个预设"。
 */
export const easeEquals = (a: BezierEase, b: BezierEase): boolean =>
  Math.abs(a.x1 - b.x1) < 1e-9 &&
  Math.abs(a.y1 - b.y1) < 1e-9 &&
  Math.abs(a.x2 - b.x2) < 1e-9 &&
  Math.abs(a.y2 - b.y2) < 1e-9
