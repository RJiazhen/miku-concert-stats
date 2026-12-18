/**
 * 正向播放专用：分档稀疏 filled 离屏底图。
 *
 * 每档独立包围盒 / 长宽比 / 像素密度；只增量盖章到 cap；无回 scrub 擦除。
 * 自由视野与进度拖动由调用方改走逐格路径并 `clear()`。
 */

import { POSTER_FILL } from '../../wall/config'
import type { PosterImages } from '../../wall/images'
import {
  DEFAULT_LOD_CONFIG,
  lodCellPxRefOf,
  lodFingerprintOf,
  lodIsSolid,
  lodLevelOf,
  type LodConfig,
  type LodLevel,
} from '../../wall/lod'
import type { Poster } from '../../wall/types'
import type { SlotRecord } from '../data/plan/types'
import type { WorldBounds } from './filled-layer'
import { createOffscreenCanvas } from '../../wall/offscreen'

/** 单档显存软顶（RGBA 字节）；超则降低 cellPx。 */
export const TIER_BYTES_BUDGET = 48 * 1024 * 1024

/** `createFilledTierCache` 固定输入。 */
export type FilledTierCacheConfig = {
  rowHeight: number
  /** 五档槽位上限（来自 `tierCapsFromPlan`）。 */
  caps: readonly [number, number, number, number, number]
}

/** 一档的运行时状态。 */
type TierState = {
  canvas: ReturnType<typeof createOffscreenCanvas>
  context: CanvasRenderingContext2D | null
  bounds: WorldBounds | null
  /** 世界单位 → 离屏像素。 */
  scale: number
  /** 本档实际行高像素密度。 */
  cellPx: number
  stamped: Set<number>
}

/**
 * 分档 filled 缓存对外接口。
 */
export type FilledTierCache = {
  /**
   * 同步当前档：增量盖章至 cap；包围盒变大时扩容并重盖本档已 stamp。
   *
   * @returns 本档已 stamp 的槽下标（只读）
   */
  sync: (
    slots: readonly SlotRecord[],
    visibleFilled: readonly number[],
    artworkOf: (posterIndex: number) => Poster | undefined,
    images: PosterImages,
    posterPx: number,
    lod?: LodConfig,
  ) => ReadonlySet<number>
  /** 当前档是否有可 blit 像素。 */
  get ready(): boolean
  /** 最近一次 sync 落在的档。 */
  get level(): LodLevel
  /** 当前档实际 cellPx（0 = 无层）。 */
  get cellPx(): number
  /** 当前档 stamp 数。 */
  get stampedCount(): number
  /** 五档 canvas RGBA 估算之和。 */
  bytesEstimate: () => number
  /** 当前档诊断：宽高与 bounds。 */
  diagnostics: () => {
    level: LodLevel
    cellPx: number
    width: number
    height: number
    aspect: number
    stamped: number
    cap: number
    bytes: number
  }
  /**
   * 把当前档画到已进入世界变换的 context。
   *
   * @param context 2d
   */
  blit: (context: CanvasRenderingContext2D) => void
  /** 丢弃全部离屏层。 */
  clear: () => void
}

/**
 * 离屏表面：浏览器 document，或 Node 注入的 napi canvas。
 *
 * @param width 像素宽
 * @param height 像素高
 */
const createOffscreenSurface = (width: number, height: number) =>
  createOffscreenCanvas(width, height)

/**
 * 空档状态。
 */
const emptyTier = (): TierState => ({
  canvas: null,
  context: null,
  bounds: null,
  scale: 1,
  cellPx: 0,
  stamped: new Set(),
})

/**
 * 单个槽的世界 AABB。
 *
 * @param slot 槽
 */
const slotBoundsOf = (slot: SlotRecord): WorldBounds => {
  const halfW = slot.width / 2
  const halfH = slot.height / 2
  return {
    left: slot.x - halfW,
    right: slot.x + halfW,
    top: slot.y - halfH,
    bottom: slot.y + halfH,
  }
}

/**
 * 合并两个包围盒。
 *
 * @param a 已有（可 null）
 * @param b 新增
 */
const unionBounds = (a: WorldBounds | null, b: WorldBounds): WorldBounds => {
  if (a === null) return { ...b }
  return {
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom),
  }
}

/**
 * 给包围盒加相对边距，减少正向播放时「每盖几槽就整档重分配」。
 *
 * @param bounds 紧盒
 * @param padFrac 相对宽高的边距比例
 */
const padBounds = (bounds: WorldBounds, padFrac = 0.2): WorldBounds => {
  const w = Math.max(1e-6, bounds.right - bounds.left)
  const h = Math.max(1e-6, bounds.bottom - bounds.top)
  return {
    left: bounds.left - w * padFrac,
    right: bounds.right + w * padFrac,
    top: bounds.top - h * padFrac,
    bottom: bounds.bottom + h * padFrac,
  }
}

/**
 * `inner` 是否完全落在 `outer` 内。
 *
 * @param outer 当前 canvas 盒
 * @param inner 需要覆盖的紧盒
 */
const boundsContains = (outer: WorldBounds, inner: WorldBounds): boolean =>
  inner.left >= outer.left - 1e-6
  && inner.right <= outer.right + 1e-6
  && inner.top >= outer.top - 1e-6
  && inner.bottom <= outer.bottom + 1e-6

/**
 * 在预算内为包围盒选 scale / 像素尺寸。
 *
 * @param bounds 世界盒
 * @param rowHeight 行高
 * @param cellPxRef 参考密度
 */
const fitCanvasSize = (
  bounds: WorldBounds,
  rowHeight: number,
  cellPxRef: number,
): { scale: number, cellPx: number, width: number, height: number } => {
  const worldW = Math.max(1e-6, bounds.right - bounds.left)
  const worldH = Math.max(1e-6, bounds.bottom - bounds.top)
  let cellPx = Math.max(1, cellPxRef)
  let scale = cellPx / Math.max(1e-6, rowHeight)
  let width = Math.max(1, Math.ceil(worldW * scale))
  let height = Math.max(1, Math.ceil(worldH * scale))
  const bytes = width * height * 4
  if (bytes > TIER_BYTES_BUDGET) {
    const factor = Math.sqrt(TIER_BYTES_BUDGET / bytes)
    cellPx = Math.max(1, Math.floor(cellPx * factor))
    scale = cellPx / Math.max(1e-6, rowHeight)
    width = Math.max(1, Math.ceil(worldW * scale))
    height = Math.max(1, Math.ceil(worldH * scale))
  }
  // Canvas 硬上限保护（部分浏览器 ~16k）。
  const maxEdge = 8192
  if (width > maxEdge || height > maxEdge) {
    const edgeScale = Math.min(maxEdge / width, maxEdge / height)
    cellPx = Math.max(1, Math.floor(cellPx * edgeScale))
    scale = cellPx / Math.max(1e-6, rowHeight)
    width = Math.max(1, Math.ceil(worldW * scale))
    height = Math.max(1, Math.ceil(worldH * scale))
  }
  return { scale, cellPx, width, height }
}

/**
 * 创建分档 filled 缓存。
 *
 * @param config 行高与 caps
 */
export const createFilledTierCache = (config: FilledTierCacheConfig): FilledTierCache => {
  const { rowHeight, caps } = config
  const tiers: [TierState, TierState, TierState, TierState, TierState] = [
    emptyTier(),
    emptyTier(),
    emptyTier(),
    emptyTier(),
    emptyTier(),
  ]
  let activeLevel: LodLevel = 0
  let lodKey = lodFingerprintOf(DEFAULT_LOD_CONFIG)

  /**
   * 盖章用的代表性 posterPx：落在该档门槛带内，使 solid/thumb 源与档一致。
   *
   * @param level LOD 档
   * @param lod 配置
   */
  const posterPxForLevel = (level: LodLevel, lod: LodConfig): number => {
    // gates[level] 是进入本档的下沿；档 0 用自身门槛即可（px ≥ g0）。
    return lod.gates[level]!
  }

  /**
   * 在指定档画一个槽。
   */
  const stampOne = (
    tier: TierState,
    slot: SlotRecord,
    poster: Poster | undefined,
    images: PosterImages,
    posterPx: number,
    lod: LodConfig,
  ): void => {
    if (tier.context === null || tier.bounds === null || poster === undefined) return
    const left = (slot.x - slot.width / 2 - tier.bounds.left) * tier.scale
    const top = (slot.y - slot.height / 2 - tier.bounds.top) * tier.scale
    const w = slot.width * tier.scale
    const h = slot.height * tier.scale
    if (lodIsSolid(posterPx, lod)) {
      const fill = poster.fill
      tier.context.fillStyle = fill !== undefined
        ? `rgb(${fill[0]} ${fill[1]} ${fill[2]})`
        : POSTER_FILL
      tier.context.fillRect(left, top, w, h)
      return
    }
    const source = images.sourceFor(poster, posterPx, lod)
    if (source === null) return
    tier.context.imageSmoothingEnabled = true
    tier.context.imageSmoothingQuality = 'low'
    tier.context.drawImage(source, left, top, w, h)
  }

  /**
   * 把本帧新 filled 槽增量盖进某一档（尊重 cap）；档未激活时也提前盖，避免切档时一整片弹出。
   *
   * @param level 目标档
   * @param slots 槽表
   * @param visibleFilled 本帧可见的已填槽下标
   * @param artworkOf 槽 → 海报
   * @param images 图源
   * @param lod LOD
   */
  const syncTier = (
    level: LodLevel,
    slots: readonly SlotRecord[],
    visibleFilled: readonly number[],
    artworkOf: (posterIndex: number) => Poster | undefined,
    images: PosterImages,
    lod: LodConfig,
  ): void => {
    const tier = tiers[level]!
    const cap = caps[level] ?? 0
    let room = cap - tier.stamped.size
    if (room <= 0) return

    let nextBounds = tier.bounds
    const toStamp: number[] = []
    for (const index of visibleFilled) {
      if (room <= 0) break
      if (tier.stamped.has(index)) continue
      const slot = slots[index]!
      nextBounds = unionBounds(nextBounds, slotBoundsOf(slot))
      toStamp.push(index)
      room -= 1
    }
    if (toStamp.length === 0 || nextBounds === null) return

    const stampPx = posterPxForLevel(level, lod)
    const rebuild = needsRebuildFor(tier, nextBounds)
    if (rebuild) {
      for (const index of toStamp) tier.stamped.add(index)
      rebuildTier(
        level,
        slots,
        artworkOf,
        images,
        stampPx,
        lod,
        padBounds(nextBounds),
        lodCellPxRefOf(level, lod),
      )
      if (tier.context === null) {
        for (const index of toStamp) tier.stamped.delete(index)
      }
    } else if (tier.context !== null) {
      for (const index of toStamp) {
        tier.stamped.add(index)
        const slot = slots[index]!
        stampOne(tier, slot, artworkOf(slot.poster), images, stampPx, lod)
      }
    }
  }

  /**
   * 按新 bounds / 密度重建档画布并重盖已 stamp。
   */
  const rebuildTier = (
    level: LodLevel,
    slots: readonly SlotRecord[],
    artworkOf: (posterIndex: number) => Poster | undefined,
    images: PosterImages,
    posterPx: number,
    lod: LodConfig,
    nextBounds: WorldBounds,
    cellPxRef: number,
  ): void => {
    const tier = tiers[level]!
    const fit = fitCanvasSize(nextBounds, rowHeight, cellPxRef)
    const canvas = createOffscreenSurface(fit.width, fit.height)
    const context = canvas === null ? null : canvas.getContext('2d')
    tier.canvas = canvas
    tier.context = context
    tier.bounds = nextBounds
    tier.scale = fit.scale
    tier.cellPx = fit.cellPx
    if (context !== null && canvas !== null) {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      for (const index of tier.stamped) {
        const slot = slots[index]
        if (slot === undefined) continue
        stampOne(tier, slot, artworkOf(slot.poster), images, posterPx, lod)
      }
    }
  }

  /**
   * 本档是否需要因包围盒/缺失画布而整档重建。
   *
   * @param tier 档
   * @param contentBounds 已 stamp（含本批）的紧包围盒
   */
  const needsRebuildFor = (tier: TierState, contentBounds: WorldBounds): boolean => {
    const prev = tier.bounds
    if (tier.canvas === null || tier.context === null || prev === null || tier.cellPx <= 0) {
      return true
    }
    return !boundsContains(prev, contentBounds)
  }

  return {
    get ready() {
      const tier = tiers[activeLevel]!
      return tier.canvas !== null && tier.context !== null && tier.stamped.size > 0
    },
    get level() {
      return activeLevel
    },
    get cellPx() {
      return tiers[activeLevel]!.cellPx
    },
    get stampedCount() {
      return tiers[activeLevel]!.stamped.size
    },
    bytesEstimate: () => {
      let total = 0
      for (let level = 0; level < 5; level += 1) {
        const canvas = tiers[level as LodLevel]!.canvas
        if (canvas !== null) total += canvas.width * canvas.height * 4
      }
      return total
    },
    diagnostics: () => {
      const tier = tiers[activeLevel]!
      const width = tier.canvas?.width ?? 0
      const height = tier.canvas?.height ?? 0
      return {
        level: activeLevel,
        cellPx: tier.cellPx,
        width,
        height,
        aspect: height > 0 ? width / height : 0,
        stamped: tier.stamped.size,
        cap: caps[activeLevel] ?? 0,
        bytes: width * height * 4,
      }
    },
    sync: (slots, visibleFilled, artworkOf, images, posterPx, lodInput) => {
      const lod = lodInput ?? DEFAULT_LOD_CONFIG
      const nextKey = lodFingerprintOf(lod)
      if (nextKey !== lodKey) {
        for (let level = 0; level < 5; level += 1) {
          tiers[level as LodLevel] = emptyTier()
        }
        lodKey = nextKey
      }
      // 五档都随 fill 增量盖章：切 LOD 时目标档已有像素，不会「一整片突然出现」。
      for (let level = 0; level < 5; level += 1) {
        syncTier(
          level as LodLevel,
          slots,
          visibleFilled,
          artworkOf,
          images,
          lod,
        )
      }
      activeLevel = lodLevelOf(posterPx, lod)
      return tiers[activeLevel]!.stamped
    },
    blit: (target) => {
      const tier = tiers[activeLevel]!
      if (tier.canvas === null || tier.bounds === null) return
      const w = tier.bounds.right - tier.bounds.left
      const h = tier.bounds.bottom - tier.bounds.top
      target.drawImage(tier.canvas as CanvasImageSource, tier.bounds.left, tier.bounds.top, w, h)
    },
    clear: () => {
      for (let level = 0; level < 5; level += 1) {
        tiers[level as LodLevel] = emptyTier()
      }
      activeLevel = 0
      lodKey = lodFingerprintOf(DEFAULT_LOD_CONFIG)
    },
  }
}
