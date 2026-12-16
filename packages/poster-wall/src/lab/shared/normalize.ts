import { MOSAIC_MOTION, MIN_ZOOM, MAX_ZOOM, DEFAULT_WALL_ROWS } from '../../wall/config'
/**
 * 绘制入口收到的表单数据 → 绘制/计算可以直接使用的归一化参数。
 *
 * 页面（`lab.html` + `main.ts`）只负责收集表单并原样传入，所有合法的取值区间都集中在这里。
 * 想调整某个旋钮的可调范围，改这一个文件的 `LIMITS` 即可，页面与算法都不需要跟着改。
 */

import { nearMatchRadiusDefaultOf } from './viewport'

/**
 * 一个数值参数的合法区间与默认值。
 *
 * `fallback: null` 表示这个参数**没有静态默认值**：它跟随某个运行时算出来的量。
 * 目前只有自由视野的 `freeX` / `freeY` 是这种参数——它们的默认值就是开场镜头的平移，
 * 而开场镜头要等取景算完才知道（见 `scene.ts` 的 `freeCameraFor`）。
 */
export type Limit = {
  readonly min: number
  readonly max: number
  readonly fallback: number | null
}

/**
 * 世界坐标参数的区间（拉杆用）。
 *
 * 成品图的世界高度 = 行数 × 行高：1920×1080 下一个行高 176，400 行就是约 7 万，
 * 所以画面的上下沿在 ±35,000 附近，最宽的视口也不会超出 ±6 万。坐标类参数统一在这个区间
 * 里用拉杆调；需要更远时点读数直接输入精确值（拉杆的读数本身就是个输入框）。
 */
const COORD_MIN = -60_000
const COORD_MAX = 60_000

/**
 * 所有可调参数的合法区间。
 *
 * 键名与表单元素的 `id` 一一对应（中划线转驼峰），页面按 id 绑定，算法按名字读取。
 */
export const LIMITS = {
  // —— 相机 ——
  /** 自由视野的 zoom 倍数（相对最远取景）。 */
  freeze: { min: 0.05, max: 60, fallback: 1 },
  /** 自由视野的平移 x。`null` = 跟随开场镜头（页面默认显示开场那一帧的 pan）。 */
  freeX: { min: COORD_MIN, max: COORD_MAX, fallback: null },
  /** 自由视野的平移 y。同上。 */
  freeY: { min: COORD_MIN, max: COORD_MAX, fallback: null },
  /**
   * 开场镜头的 pan x。
   *
   * pan 的语义是「屏幕中心下那个世界点的相反数」，所以镜头正对的世界点是 `(-startX, -startY)`。
   * 它与**拼接起点**是两件事，见 `anchorX` / `anchorY`。
   *
   * 现在是 **0**：x 轴原点就落在相机开场正对的那一点上（见 `shared/world.ts`），
   * 所以开场镜头与拼接起点的 x 在面板上都读 0。
   */
  startX: { min: COORD_MIN, max: COORD_MAX, fallback: 0 },
  /** 开场镜头的 pan y。 */
  startY: { min: COORD_MIN, max: COORD_MAX, fallback: 28_820 },
  /**
   * 拼接起点的世界 x。
   *
   * 填充顺序围着这个点转。它**不再**跟着开场镜头走：镜头可以对着别处开场，
   * 而拼图仍然从胸口开始长。默认值与开场镜头同一条竖线（`-startX = -0 = 0`），
   * 只是比镜头的注视点（`-startY = -28820`）低 220——起点略微落在注视点下方。
   */
  anchorX: { min: COORD_MIN, max: COORD_MAX, fallback: 0 },
  /** 拼接起点的世界 y。 */
  anchorY: { min: COORD_MIN, max: COORD_MAX, fallback: -29_040 },
  /**
   * 运镜（拉远）结束占整段动画的进度（相对 `fillSeconds`）。
   *
   * 默认 ≈ 15/17.5：对齐旧 `pullSeconds` 默认观感。
   */
  pullProgress: { min: 0.05, max: 1, fallback: 15 / 17.5 },
  /**
   * 运镜（相机）的缓动曲线 —— 同样是 CSS `cubic-bezier(x1, y1, x2, y2)` 的四个控制点。
   *
   * 横轴是归一化运镜时间，纵轴是"已经拉远了多少"，所以曲线越陡、镜头退得越快、落位也越密。
   * 默认 `(0.25, 0.9)` `(0.39, 1)`：起步速度约是匀速的 3.7 倍，末段速度归零（与旧的
   * `te = 1 − (1 − t)^4` 逐点差不到 0.01）。平时在面板的曲线组件里拖，不手改这四个数。
   */
  moveEaseX1: { min: 0, max: 1, fallback: 0.25 },
  moveEaseY1: { min: 0, max: 1, fallback: 0.9 },
  moveEaseX2: { min: 0, max: 1, fallback: 0.39 },
  moveEaseY2: { min: 0, max: 1, fallback: 1 },
  /**
   * 平移跟随画框扩张的程度：0 = 完全不平移，1 = 用满画框给出的余量。
   *
   * 「每一帧都包含上一帧」要求平移不快于画框扩张，所以这个值大于 1 会被夹到 1；
   * 平移的具体曲线由扩张推导，不另设时间旋钮。
   */
  panFollow: { min: 0, max: 1, fallback: 1 },
  /**
   * 开场镜头默认使用展示墙的最小缩放。
   */
  openingZoom: { min: MIN_ZOOM, max: MAX_ZOOM, fallback: MIN_ZOOM },

  flightBrakePercent: { min: 0, max: 99, fallback: 10 },
  driftMultiplier: { min: 0, max: 10, fallback: 1 },

  // —— 墙飞路程 ——
  /**
   * 墙飞速度贝塞尔：横=飞行局部时间，纵=相对速度；路程为速度积分后归一。
   * 默认线性 `v∝τ`（静起步匀加速 → `u≈τ²`）。
   * 受 `pathEaseAffectsSpeed` 约束：关闭时路程随时间线性。
   */
  speedEaseX1: { min: 0, max: 1, fallback: 1 / 3 },
  speedEaseY1: { min: 0, max: 1, fallback: 1 / 3 },
  speedEaseX2: { min: 0, max: 1, fallback: 2 / 3 },
  speedEaseY2: { min: 0, max: 1, fallback: 2 / 3 },

  // —— 装配 ——
  fillBrakePercent: { min: 0, max: 100, fallback: 20 },
  fillSeconds: { min: 1, max: 120, fallback: MOSAIC_MOTION.fillSeconds },
  /**
   * 「已装配比例」曲线的两个控制点 —— 即 CSS 的 `cubic-bezier(x1, y1, x2, y2)`。
   *
   * 这条曲线就是装配节奏本身：横轴是归一化填充时间，纵轴是已装配比例，它的斜率就是落位密度。
   * 四个数各是一个参数，只是为了让表单把它们当成普通数值管理（拉杆、复制、重置都复用同一套）；
   * 平时不直接拖这四个拉杆，而是在参数面板的曲线组件里拖控制点或点预设。
   *
   * 默认 `cubic-bezier(0.42, 0, 0.716, 0.6344)`：前缓后稍快；「线性」仍是预设之一。
   */
  fillEaseX1: { min: 0, max: 1, fallback: 0.42 },
  fillEaseY1: { min: 0, max: 1, fallback: 0 },
  fillEaseX2: { min: 0, max: 1, fallback: 0.716 },
  fillEaseY2: { min: 0, max: 1, fallback: 0.6344 },
  /**
   * 开始拼接的时间（相对 `fillSeconds` 的进度）：第一张落位闸门。
   *
   * 默认 ≈ 0.136364，对齐旧默认 `assembleZoom = 0.16` 在默认运镜下的 `progressAtZoom`。
   */
  assembleProgress: { min: 0, max: 1, fallback: 0.136364 },
  frontierNoise: { min: 0, max: 2, fallback: 0 },
  /**
   * 前 N 个填充名次的槽位：只从相对槽位中心 `nearMatchRadius` 内抽墙格，避免开场飞距过大。
   */
  nearMatchCount: { min: 0, max: 5000, fallback: 50 },
  /**
   * 近距匹配半径（世界单位）。默认 = zoom `0.138` 时画面宽度的一半。
   */
  nearMatchRadius: {
    min: 100,
    max: 200_000,
    fallback: nearMatchRadiusDefaultOf(),
  },

  // —— 墙 ——
  rows: { min: 2, max: 18, fallback: DEFAULT_WALL_ROWS },
  /**
   * 开场完整海报墙相对首帧画框的外延量（飞散起点墙）。
   * 上下各补一行，左右不外延。
   */
  openingPadRows: { min: 0, max: 24, fallback: 1 },
  /**
   * 开场板块格可参与槽位匹配的最早填充进度：槽位 `fillAt` ≥ 本值才允许抽开场格。
   * 匹配后走与其它墙飞相同的 `speedEase` 落位；未匹配的仍飞散。默认 0.5。
   */
  openingMatchMinProgress: { min: 0, max: 1, fallback: 0.5 },
  /** Amplitude of the early speed-change variation for initial-wall posters. */
  openingBend: { min: 0, max: 1.2, fallback: 0.5 },
  /**
   * Outer-edge density of generated flight posters, as a multiple of the filled wall density.
   * Density starts at the wall density just outside the initial wall and follows the density curve.
   */
  flightEdgeDensity: { min: 0.0001, max: 1, fallback: MOSAIC_MOTION.flightEdgeDensity },
  /** Density transition from the initial wall to the outer edge. */
  flightDensityEaseX1: { min: 0, max: 1, fallback: 1 / 3 },
  flightDensityEaseY1: { min: 0, max: 1, fallback: 1 / 3 },
  flightDensityEaseX2: { min: 0, max: 1, fallback: 2 / 3 },
  flightDensityEaseY2: { min: 0, max: 1, fallback: 2 / 3 },

  // —— 绘制 LOD（5 档：每档门槛 + 源类型 + 烘焙高；单色是可选类型，不写死末档）——
  /** 档 1–5 门槛（行高屏像素）；应递减，运行时再整理为严格降序。 */
  lodGatePx1: { min: 1, max: 512, fallback: 32 },
  lodGatePx2: { min: 0.5, max: 256, fallback: 24 },
  lodGatePx3: { min: 0.5, max: 128, fallback: 12 },
  lodGatePx4: { min: 0.5, max: 64, fallback: 6 },
  lodGatePx5: { min: 0.5, max: 32, fallback: 0.5 },
  /** 档源类型：0 原图 / 1 小图 / 2 单色。 */
  lodKind1: { min: 0, max: 2, fallback: 0 },
  lodKind2: { min: 0, max: 2, fallback: 1 },
  lodKind3: { min: 0, max: 2, fallback: 1 },
  lodKind4: { min: 0, max: 2, fallback: 1 },
  lodKind5: { min: 0, max: 2, fallback: 2 },
  /** 档烘焙高度（CSS px）；仅源类型=小图时生效。 */
  lodBakePx1: { min: 1, max: 256, fallback: 48 },
  lodBakePx2: { min: 1, max: 256, fallback: 48 },
  lodBakePx3: { min: 1, max: 128, fallback: 32 },
  lodBakePx4: { min: 1, max: 64, fallback: 16 },
  lodBakePx5: { min: 1, max: 64, fallback: 8 },
  /** 单色 ↔ 小图交叉淡入带宽（逻辑像素）。 */
  lodBlendPx: { min: 0, max: 64, fallback: 6 },
} as const satisfies Record<string, Limit>

/** 一个可调参数的键名。 */
export type LimitKey = keyof typeof LIMITS

/** 旧面板键：迁到新键，或已删除仅忽略。 */
type LegacyTimeKey =
  | 'pullSeconds'
  | 'minFlight'
  | 'scatterSeconds'
  | 'scatterProgress'
  | 'spawnWarmup'
  | 'spawnBurst'
  | 'decorZoom'
  | 'screenSpeed'
  | 'wallScreenSpeed'
  | 'openingSpeedEaseX1'
  | 'openingSpeedEaseY1'
  | 'openingSpeedEaseX2'
  | 'openingSpeedEaseY2'
  | 'decorStartFrame'
  | 'decorPreLeadProgress'
  | 'stackCeil'
  | 'decorDensity'
  | 'decorUntilBlend'
  | 'decorOverlapAssume'
  | 'decorUntil'
  | 'assembleZoom'
  | 'minFlightProgress'
  | 'blendZoom'
  | 'landSideZoom'
  | 'focusZoom'
  | 'assembledCapAtFocus'
  | 'coverUntilFrame'
  | 'mismatchFrom'
  | 'mismatchRamp'
  | 'stopZoom'
  | 'colorZoom'
  | 'colorMax'
  | 'colorBand'
  | 'lookahead'
  | 'colorFocus'
  | 'spawnLatePower'
  | 'spawnArcZoom'
  | 'spawnArcBulge'
  | 'landerScreenSpeed'
  | 'landerSpeedEaseX1'
  | 'landerSpeedEaseY1'
  | 'landerSpeedEaseX2'
  | 'landerSpeedEaseY2'
  | 'stackMax'
  | 'edgeShare'
  | 'decorDensityEaseX1'
  | 'decorDensityEaseY1'
  | 'decorDensityEaseX2'
  | 'decorDensityEaseY2'
  | 'decorUniqueFill'
  | 'coverageSizePower'
  | 'speedZoomExp'
  | 'decorFlightConeDeg'
  | 'decorFlightSpreadEaseX1'
  | 'decorFlightSpreadEaseY1'
  | 'decorFlightSpreadEaseX2'
  | 'decorFlightSpreadEaseY2'
  | 'decorStartProgress'
  | 'decorUntilProgress'
  | 'decorSpawnRateMax'
  | 'decorSpawnPeakProgress'
  | 'decorScreenSpeed'
  | 'openingExitScreenSpeed'
  | 'decorSpeedEaseX1'
  | 'decorSpeedEaseY1'
  | 'decorSpeedEaseX2'
  | 'decorSpeedEaseY2'
  | 'decorSideShare'
  | 'hideDecor'

/** 页面传进来的原始表单：全部可选，缺省即用默认值。 */
export type RawOptions = Partial<
  Record<
    | LimitKey
    | LegacyTimeKey
    | 'freeView'
    | 'assemblyOnly'
    | 'pictureOnly'
    | 'pathEaseAffectsSpeed'
    | 'showOffscreen'
    | 'showNearMatchRadius'
    | 'showFarView',
    number | boolean | string | null
  >
>

/**
 * 归一化之后的参数：区间已收敛，缺省已补齐。
 *
 * 只有自由视野的 x / y 可能是 `null`：那是"跟随开场镜头"的意思，由 `freeCameraFor` 解析。
 */
export type Options = {
  readonly [K in LimitKey]: K extends 'freeX' | 'freeY' ? number | null : number
} & {
  /** 自由视野：只替换预览相机，不影响动画本身的计划。 */
  freeView: boolean
  /**
   * 装配调试：**不派任何海报**，目标图直接出现在槽位上。
   *
   * 只掐掉"出生"这一半——材质/飞行全部不参与，画面里只剩下成品图按既定的
   * 顺序与节奏长出来。用来单独看装配本身。
   */
  assemblyOnly: boolean
  /**
   * 运镜调试：**成品图从第 0 帧起就是完整的**，不显示任何过程。
   *
   * 所有槽位的 `fillAt` 都是 0，同时没有飞行、没有开场飞散——画面里只剩下一张
   * 静止的成品图，于是镜头怎么动、动得快不快，一眼就能读出来。
   */
  pictureOnly: boolean
  /** 调试页启用受约束的弹簧运动。 */
  /**
   * 落位路径贝塞尔是否影响观感速度。
   *
   * `true`（默认）：`speedEase*` 为时间→速度（积分得路程）；`false`：路程随时间线性（匀速）。
   */
  pathEaseAffectsSpeed: boolean
  /**
   * 预览：框外海报也进表并绘制（不重建计划）。
   *
   * 自由视野下看全体飞行/槽位用；默认关，避免动画取景里画框外负担。
   */
  showOffscreen: boolean
  /**
   * 预览：以拼接起点为圆心画 `nearMatchRadius` 圆（不重建计划）。
   */
  showNearMatchRadius: boolean
  /**
   * Preview: draw the animation camera's farthest view as a frame.
   *
   * Lab shows it by default. The site assembly form turns it off.
   */
  showFarView: boolean
}

/** 表单里这个值是否等于「没填」（空字符串、`null`、`undefined`）。 */
const isUnset = (value: number | boolean | string | null | undefined): boolean =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

/**
 * 把一个数字收敛到区间内；未填 / 非数字回退到默认值（没有静态默认值时用 0 兜底）。
 *
 * 注意：`Number(null) === 0` 且是有限数，所以未填必须先走 `isUnset`，不能直接 `Number(value)`。
 */
export const clampTo = (
  value: number | string | boolean | null | undefined,
  limit: Limit,
): number => {
  if (isUnset(value)) return limit.fallback ?? 0
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return limit.fallback ?? 0
  return Math.min(limit.max, Math.max(limit.min, numeric))
}

/**
 * 空白原始表单：数值键全是 `null`（normalize 后走 fallback），开关为关。
 *
 * 供 lab 面板「全部清空」与单测使用；不依赖 Vue / virtual 模块。
 */
export const emptyRawOptions = (): RawOptions & {
  freeView: boolean
  assemblyOnly: boolean
  pictureOnly: boolean
  pathEaseAffectsSpeed: boolean
  showOffscreen: boolean
  showNearMatchRadius: boolean
  showFarView: boolean
} => {
  const blank: Record<string, number | null | boolean> = {}
  for (const key of Object.keys(LIMITS) as LimitKey[]) blank[key] = null
  blank.freeView = false
  blank.assemblyOnly = false
  blank.pictureOnly = false
  blank.pathEaseAffectsSpeed = true
  blank.showOffscreen = false
  blank.showNearMatchRadius = false
  blank.showFarView = true
  return blank as RawOptions & {
    freeView: boolean
    assemblyOnly: boolean
    pictureOnly: boolean
    pathEaseAffectsSpeed: boolean
    showOffscreen: boolean
    showNearMatchRadius: boolean
    showFarView: boolean
  }
}

/**
 * 从旧秒/帧字段推 progress（仅当新键未填时）。
 *
 * @param raw 原始表单
 * @param resolved 已按 LIMITS 收敛的表
 */
const migrateLegacyTimeKeys = (
  raw: RawOptions,
  resolved: Record<LimitKey, number | null>,
): void => {
  const fill = Math.max(1, resolved.fillSeconds ?? MOSAIC_MOTION.fillSeconds)
  if (isUnset(raw.pullProgress) && !isUnset(raw.pullSeconds)) {
    resolved.pullProgress = clampTo(Number(raw.pullSeconds) / fill, LIMITS.pullProgress)
  }
  // 其余已删除键（装饰 / 颜色 / stopZoom / 弧线新生 / 异图 / 开场飞散出框屏速等）仅忽略。
}

/**
 * 解析布尔表单字段；未填时用 defaultValue。
 *
 * @param value 原始值
 * @param defaultValue 缺省
 */
const readBool = (
  value: number | boolean | string | null | undefined,
  defaultValue: boolean,
): boolean => {
  if (value === undefined || value === null || value === '') return defaultValue
  if (value === true || value === 'true' || value === 1 || value === '1') return true
  if (value === false || value === 'false' || value === 0 || value === '0') return false
  return defaultValue
}

/**
 * 把页面表单归一化成算法参数。
 *
 * 这是绘制入口收到的第一件事：页面不需要知道任何区间，只把 `input.value` 原样丢过来即可。
 * 数值项留空（`null`）一律用 `LIMITS.fallback`；只有 `freeX` / `freeY` 的 fallback 为 null，
 * 表示跟随开场镜头。
 */
export const normalizeOptions = (raw: RawOptions = {}): Options => {
  const resolved = {} as Record<LimitKey, number | null>
  for (const key of Object.keys(LIMITS) as LimitKey[]) {
    const limit = LIMITS[key]
    const value = raw[key]
    // `freeX` / `freeY`：未填保持 null（跟随开场 pan）；其余未填用静态 fallback。
    resolved[key] = limit.fallback === null && isUnset(value)
      ? null
      : clampTo(value, limit)
  }
  migrateLegacyTimeKeys(raw, resolved)
  // 只有 `fallback: null` 的参数会是 null，其余在上面的循环里一定拿到了数字。
  return {
    ...resolved,
    freeView: readBool(raw.freeView, false),
    assemblyOnly: readBool(raw.assemblyOnly, false),
    pictureOnly: readBool(raw.pictureOnly, false),
    pathEaseAffectsSpeed: readBool(raw.pathEaseAffectsSpeed, true),
    showOffscreen: readBool(raw.showOffscreen, false),
    showNearMatchRadius: readBool(raw.showNearMatchRadius, false),
    showFarView: readBool(raw.showFarView, true),
  } as Options
}

/* -------------------------------------------------------------------------- */
/* 纯数学工具                                                                  */
/* -------------------------------------------------------------------------- */

/** 收敛到 0–1。 */
export const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value)

/** 线性插值。 */
export const lerp = (from: number, to: number, t: number): number => from + (to - from) * t

/**
 * 整数 → 0–1 的确定性哈希。
 *
 * 计划里所有「随机」都走这里，所以同一个输入永远得到同一帧：拖动进度条回到过去，画面完全一致。
 */
export const hash = (value: number): number => {
  let state = Math.imul(value | 0, 0x9e3779b1) >>> 0
  state ^= state >>> 15
  state = Math.imul(state, 0x85ebca77) >>> 0
  state ^= state >>> 13
  state = Math.imul(state, 0xc2b2ae3d) >>> 0
  state ^= state >>> 16
  return (state >>> 0) / 0x1_0000_0000
}

/**
 * 平滑的二维值噪声，返回 0–1。
 *
 * 用哈希格点做平滑插值，无状态：同一个坐标永远返回同一个值，因此任意一帧都可以重算。
 *
 * @param x 世界坐标 x
 * @param y 世界坐标 y
 * @param scale 波长（世界单位）
 */
export const valueNoise = (x: number, y: number, scale: number): number => {
  const gx = x / scale
  const gy = y / scale
  const x0 = Math.floor(gx)
  const y0 = Math.floor(gy)
  const fx = gx - x0
  const fy = gy - y0
  const smooth = (value: number): number => value * value * (3 - 2 * value)
  const corner = (ix: number, iy: number): number => hash((ix * 73856093) ^ (iy * 19349663))
  const u = smooth(fx)
  const v = smooth(fy)
  const top = corner(x0, y0) * (1 - u) + corner(x0 + 1, y0) * u
  const bottom = corner(x0, y0 + 1) * (1 - u) + corner(x0 + 1, y0 + 1) * u
  return top * (1 - v) + bottom * v
}

/** 三次贝塞尔上的一点。 */
export const bezier = (
  a: readonly number[],
  b: readonly number[],
  c: readonly number[],
  d: readonly number[],
  t: number,
): { x: number; y: number } => {
  const inverse = 1 - t
  const p = inverse * inverse * inverse
  const q = 3 * inverse * inverse * t
  const r = 3 * inverse * t * t
  const s = t * t * t
  return {
    x: p * a[0]! + q * b[0]! + r * c[0]! + s * d[0]!,
    y: p * a[1]! + q * b[1]! + r * c[1]! + s * d[1]!,
  }
}
