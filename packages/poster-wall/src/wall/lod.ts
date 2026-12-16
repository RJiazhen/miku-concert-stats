/**
 * 绘制 LOD：5 档，每档自带门槛与源类型（原图 / 小图烘焙 / 单色），互不写死。
 */

/** 一档的整数下标 0…4。 */
export type LodLevel = 0 | 1 | 2 | 3 | 4

/** 该档画什么。 */
export type LodKind = 'full' | 'thumb' | 'solid'

/** 表单里的源类型码：0 原图 / 1 小图 / 2 单色。 */
export type LodKindCode = 0 | 1 | 2

/** 运行时 LOD 配置。 */
export type LodConfig = {
  /** 五个门槛（逻辑像素，降序）：posterPx ≥ gates[i] → 档 i；小于末档门槛仍用末档。 */
  gates: readonly [number, number, number, number, number]
  /** 每档源类型。 */
  kinds: readonly [LodKind, LodKind, LodKind, LodKind, LodKind]
  /** 每档烘焙高度（仅 `thumb` 使用）。 */
  bakeHeights: readonly [number, number, number, number, number]
  /**
   * 单色 ↔ 小图/原图 交叉淡入带宽（逻辑像素）。
   * 在更清晰档门槛下方的这段区间内：单色垫底 + 小图 alpha 渐增。
   */
  blendPx: number
}

/** 一帧里格子该怎么画（单色垫底 / 图源叠上）。 */
export type LodPaintPlan = {
  /** 是否先铺 `poster.fill`。 */
  solidUnderlay: boolean
  /** 图源叠加不透明度 0–1（再乘格子自身 alpha）。 */
  imageAlpha: number
  /**
   * 取图用的档；`null` 表示不画图（纯单色）。
   * 混合带内即便 `lodLevelOf` 仍落在单色档，也会指向上一档小图/原图。
   */
  imageLevel: LodLevel | null
}

/** 与 LIMITS fallback 对齐的默认 LOD。 */
export const DEFAULT_LOD_CONFIG: LodConfig = {
  gates: [32, 24, 12, 6, 0.5],
  kinds: ['full', 'thumb', 'thumb', 'thumb', 'solid'],
  bakeHeights: [48, 48, 32, 16, 8],
  blendPx: 6,
}

/** Hermite smoothstep，t 收敛到 0–1。 */
export const smoothstep01 = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t
  return x * x * (3 - 2 * x)
}

/**
 * 表单码 → 源类型。
 *
 * @param code 0/1/2
 */
export const lodKindFromCode = (code: number): LodKind => {
  if (code <= 0) return 'full'
  if (code >= 2) return 'solid'
  return 'thumb'
}

/**
 * 源类型 → 表单码。
 *
 * @param kind 源类型
 */
export const lodKindCodeOf = (kind: LodKind): LodKindCode => {
  if (kind === 'full') return 0
  if (kind === 'solid') return 2
  return 1
}

/** 从表单原始五门槛整理为严格降序。 */
export const normalizeLodGates = (
  g1: number,
  g2: number,
  g3: number,
  g4: number,
  g5: number,
): [number, number, number, number, number] => {
  const sorted = [g1, g2, g3, g4, g5]
    .map((value) => Math.max(0.5, value))
    .sort((a, b) => b - a) as [number, number, number, number, number]
  for (let index = 1; index < 5; index += 1) {
    if (sorted[index]! >= sorted[index - 1]!) {
      sorted[index] = Math.max(0.5, sorted[index - 1]! - 0.5)
    }
  }
  return sorted
}

/**
 * 从面板数值建 LOD 配置。
 *
 * @param gatesPx 五档门槛
 * @param kindCodes 五档源类型码
 * @param bakePx 五档烘焙高（仅 thumb 用）
 */
export const lodConfigOf = (
  gatesPx: readonly [number, number, number, number, number],
  kindCodes: readonly [number, number, number, number, number],
  bakePx: readonly [number, number, number, number, number],
  blendPx = DEFAULT_LOD_CONFIG.blendPx,
): LodConfig => ({
  gates: normalizeLodGates(gatesPx[0], gatesPx[1], gatesPx[2], gatesPx[3], gatesPx[4]),
  kinds: [
    lodKindFromCode(kindCodes[0]),
    lodKindFromCode(kindCodes[1]),
    lodKindFromCode(kindCodes[2]),
    lodKindFromCode(kindCodes[3]),
    lodKindFromCode(kindCodes[4]),
  ],
  bakeHeights: [
    Math.max(1, Math.round(bakePx[0])),
    Math.max(1, Math.round(bakePx[1])),
    Math.max(1, Math.round(bakePx[2])),
    Math.max(1, Math.round(bakePx[3])),
    Math.max(1, Math.round(bakePx[4])),
  ],
  blendPx: Math.max(0, blendPx),
})

/**
 * 从归一化 Options 取 LOD 配置。
 *
 * @param options 含 lodGate* / lodKind* / lodBake* / lodBlendPx 的表单结果
 */
export const lodConfigFromOptions = (options: {
  lodGatePx1: number
  lodGatePx2: number
  lodGatePx3: number
  lodGatePx4: number
  lodGatePx5: number
  lodKind1: number
  lodKind2: number
  lodKind3: number
  lodKind4: number
  lodKind5: number
  lodBakePx1: number
  lodBakePx2: number
  lodBakePx3: number
  lodBakePx4: number
  lodBakePx5: number
  lodBlendPx: number
}): LodConfig =>
  lodConfigOf(
    [
      options.lodGatePx1,
      options.lodGatePx2,
      options.lodGatePx3,
      options.lodGatePx4,
      options.lodGatePx5,
    ],
    [
      options.lodKind1,
      options.lodKind2,
      options.lodKind3,
      options.lodKind4,
      options.lodKind5,
    ],
    [
      options.lodBakePx1,
      options.lodBakePx2,
      options.lodBakePx3,
      options.lodBakePx4,
      options.lodBakePx5,
    ],
    options.lodBlendPx,
  )

/**
 * 行高屏像素落在哪一档。
 *
 * @param posterPx `rowHeight * zoom`
 * @param config LOD 配置
 */
export const lodLevelOf = (posterPx: number, config: LodConfig = DEFAULT_LOD_CONFIG): LodLevel => {
  const px = Math.max(0, posterPx)
  const [g1, g2, g3, g4, g5] = config.gates
  if (px >= g1) return 0
  if (px >= g2) return 1
  if (px >= g3) return 2
  if (px >= g4) return 3
  if (px >= g5) return 4
  return 4
}

/**
 * 该档的源类型。
 *
 * @param level 档
 * @param config 配置
 */
export const lodKindAt = (level: LodLevel, config: LodConfig): LodKind => config.kinds[level]

/**
 * 当前屏像素对应档是否为单色（不考虑混合带）。
 *
 * @param posterPx 行高屏像素
 * @param config LOD 配置
 */
export const lodIsSolid = (posterPx: number, config: LodConfig = DEFAULT_LOD_CONFIG): boolean =>
  lodKindAt(lodLevelOf(posterPx, config), config) === 'solid'

/**
 * 单色 ↔ 更清晰档的绘制计划：远段纯单色，靠近门槛时单色垫底 + 小图/原图淡入。
 *
 * @param posterPx `rowHeight * zoom`
 * @param config LOD 配置
 */
export const lodPaintPlanOf = (
  posterPx: number,
  config: LodConfig = DEFAULT_LOD_CONFIG,
): LodPaintPlan => {
  const level = lodLevelOf(posterPx, config)
  const kind = config.kinds[level]
  const blend = Math.max(0, config.blendPx)

  if (kind === 'solid') {
    let sharper: LodLevel | null = null
    for (let index = level - 1; index >= 0; index -= 1) {
      if (config.kinds[index as LodLevel] !== 'solid') {
        sharper = index as LodLevel
        break
      }
    }
    if (sharper === null || blend <= 1e-6) {
      return { solidUnderlay: true, imageAlpha: 0, imageLevel: null }
    }
    // 进入更清晰档的门槛；在其下方 blendPx 内把小图 alpha 从 0→1。
    const boundary = config.gates[sharper]!
    const imageAlpha = smoothstep01((posterPx - (boundary - blend)) / blend)
    return {
      solidUnderlay: true,
      imageAlpha,
      imageLevel: imageAlpha > 0.004 ? sharper : null,
    }
  }

  return { solidUnderlay: false, imageAlpha: 1, imageLevel: level }
}

/**
 * 该档 `posterPx` 的上沿（不含）：再大就进入更近一档。
 *
 * 档 0 无无上沿（`Infinity`）。档 L>0 的上沿是 `gates[L-1]`。
 *
 * @param level LOD 档
 * @param config 配置
 */
export const lodBandUpperPx = (level: LodLevel, config: LodConfig = DEFAULT_LOD_CONFIG): number => {
  if (level === 0) return Number.POSITIVE_INFINITY
  return config.gates[(level - 1) as LodLevel]!
}

/**
 * 分档离屏底图的参考行高像素：取烘焙高与档顶（有限上沿）的较大值，避免档内软放大。
 *
 * 档 0 无 `max(bake, gates[0])`（无有限上沿时至少盖住进入本档的门槛）。
 *
 * @param level LOD 档
 * @param config 配置
 */
export const lodCellPxRefOf = (level: LodLevel, config: LodConfig = DEFAULT_LOD_CONFIG): number => {
  const kind = config.kinds[level]
  // 单色不应进 filled 底图；若误入，至少别用 1px/行。
  if (kind === 'solid') return Math.max(config.gates[level]!, 8)
  const bake = config.bakeHeights[level]!
  const upper = lodBandUpperPx(level, config)
  if (!Number.isFinite(upper)) return Math.max(bake, config.gates[0]!)
  return Math.max(bake, upper)
}

/**
 * 该档离屏缓存「一行」用的像素高度（= `lodCellPxRefOf`）。
 *
 * @param level LOD 档
 * @param config 配置
 */
export const lodCellPxOf = (level: LodLevel, config: LodConfig = DEFAULT_LOD_CONFIG): number =>
  lodCellPxRefOf(level, config)

/**
 * 配置指纹：门槛 / 类型 / 烘焙 / 混合带宽变了就整层重烤。
 *
 * @param config LOD 配置
 */
export const lodFingerprintOf = (config: LodConfig): string =>
  `${config.gates.join(',')}|${config.kinds.join(',')}|${config.bakeHeights.join(',')}|${config.blendPx}`
