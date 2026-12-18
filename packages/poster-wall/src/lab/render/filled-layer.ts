/**
 * 已填槽位的世界空间缓存底图：增量盖章 + 每帧一次 blit。
 *
 * 分辨率随 LOD 档（0–4）或表单门槛/烘焙高度切换时整层重烤，避免拉近发糊。
 */

import { createOffscreenCanvas } from '../../wall/offscreen'
import { POSTER_FILL } from '../../wall/config'
import type { PosterImages } from '../../wall/images'
import {
  DEFAULT_LOD_CONFIG,
  lodCellPxOf,
  lodFingerprintOf,
  lodIsSolid,
  lodLevelOf,
  type LodConfig,
  type LodLevel,
} from '../../wall/lod'
import type { Poster } from '../../wall/types'
import type { SlotRecord } from '../data/plan/types'

/** 世界包围盒（与槽位同坐标系）。 */
export type WorldBounds = {
  left: number
  right: number
  top: number
  bottom: number
}

/** `createFilledLayer` 的固定几何。 */
export type FilledLayerConfig = {
  bounds: WorldBounds
  rowHeight: number
}

/**
 * 已填槽缓存：盖章新槽、blit 到世界变换下的 context。
 */
export type FilledLayer = {
  /** 当前烘焙所用的 LOD 档。 */
  level: LodLevel
  /**
   * 同步已填槽到缓存：新填增量盖章；回 scrub / 换档时清空并重盖当前已填。
   *
   * @param slots 计划槽位
   * @param slotFilled 本帧填满标记（与 `computePosterFrame` 同序）
   * @param artworkOf 槽位海报 → 资源
   * @param images 图源（含 thumb）
   * @param posterPx 整帧行高屏像素
   * @param lod LOD 门槛与烘焙高度
   */
  sync: (
    slots: readonly SlotRecord[],
    slotFilled: Uint8Array,
    artworkOf: (posterIndex: number) => Poster | undefined,
    images: PosterImages,
    posterPx: number,
    lod?: LodConfig,
  ) => void
  /** 已盖章槽数（诊断 / 测回 scrub）。 */
  get stampedCount(): number
  /**
   * 在已进入世界变换的 context 上画整层（世界坐标）。
   *
   * @param context 2d
   */
  blit: (context: CanvasRenderingContext2D) => void
  /** 计划重建时丢弃像素。 */
  clear: () => void
  /** 当前是否有可 blit 的离屏像素（Node 无 document 时为 false）。 */
  get ready(): boolean
}

/**
 * 浏览器用 document 分配离屏画布；无 DOM 时返回 null（测例改走逐槽绘制）。
 *
 * @param width 像素宽
 * @param height 像素高
 */
const createOffscreenSurface = (width: number, height: number) =>
  createOffscreenCanvas(width, height)

/**
 * 从槽位表算世界包围盒（含半格边距）。
 *
 * @param slots 槽位
 */
export const boundsFromSlots = (slots: readonly SlotRecord[]): WorldBounds => {
  if (slots.length === 0) {
    return { left: 0, right: 1, top: 0, bottom: 1 }
  }
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const slot of slots) {
    const halfW = slot.width / 2
    const halfH = slot.height / 2
    left = Math.min(left, slot.x - halfW)
    right = Math.max(right, slot.x + halfW)
    top = Math.min(top, slot.y - halfH)
    bottom = Math.max(bottom, slot.y + halfH)
  }
  return { left, right, top, bottom }
}

/**
 * 创建已填槽世界缓存。
 *
 * @param config 包围盒与行高
 */
export const createFilledLayer = (config: FilledLayerConfig): FilledLayer => {
  const { bounds, rowHeight } = config
  const worldW = Math.max(1, bounds.right - bounds.left)
  const worldH = Math.max(1, bounds.bottom - bounds.top)

  let level: LodLevel = 0
  let lodKey = lodFingerprintOf(DEFAULT_LOD_CONFIG)
  let canvas: ReturnType<typeof createOffscreenCanvas> = null
  let context: CanvasRenderingContext2D | null = null
  let scale = 1
  /** 已盖章的槽下标。 */
  const stamped = new Set<number>()

  /**
   * 按档分配/清空离屏画布。
   *
   * @param next 目标档
   * @param lod LOD 配置
   */
  const ensureCanvas = (next: LodLevel, lod: LodConfig): void => {
    const nextKey = lodFingerprintOf(lod)
    const cellPx = lodCellPxOf(next, lod)
    const nextScale = cellPx / Math.max(1e-6, rowHeight)
    const width = Math.max(1, Math.ceil(worldW * nextScale))
    const height = Math.max(1, Math.ceil(worldH * nextScale))
    if (
      canvas !== null
      && context !== null
      && level === next
      && lodKey === nextKey
      && canvas.width === width
      && canvas.height === height
    ) {
      return
    }
    canvas = createOffscreenSurface(width, height)
    context = canvas === null ? null : canvas.getContext('2d')
    level = next
    lodKey = nextKey
    scale = nextScale
    stamped.clear()
    if (context !== null) {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, width, height)
    }
  }

  /**
   * 盖一张已填槽（小图或单色）。
   *
   * @param slot 槽
   * @param poster 图
   * @param images 图源
   * @param posterPx 屏高
   * @param lod LOD 配置
   */
  const stampOne = (
    slot: SlotRecord,
    poster: Poster | undefined,
    images: PosterImages,
    posterPx: number,
    lod: LodConfig,
  ): void => {
    if (context === null || poster === undefined) return
    const left = (slot.x - slot.width / 2 - bounds.left) * scale
    const top = (slot.y - slot.height / 2 - bounds.top) * scale
    const w = slot.width * scale
    const h = slot.height * scale
    if (lodIsSolid(posterPx, lod)) {
      const fill = poster.fill
      context.fillStyle = fill !== undefined
        ? `rgb(${fill[0]} ${fill[1]} ${fill[2]})`
        : POSTER_FILL
      context.fillRect(left, top, w, h)
      return
    }
    const source = images.sourceFor(poster, posterPx, lod)
    if (source === null) return
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'low'
    context.drawImage(source, left, top, w, h)
  }

  /**
   * 清空像素与盖章记录（保留画布尺寸）。
   */
  const wipe = (): void => {
    stamped.clear()
    if (context !== null && canvas !== null) {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
    }
  }

  /**
   * 按当前 `slotFilled` 全量重盖。
   */
  const restampAll = (
    slots: readonly SlotRecord[],
    slotFilled: Uint8Array,
    artworkOf: (posterIndex: number) => Poster | undefined,
    images: PosterImages,
    posterPx: number,
    lod: LodConfig,
  ): void => {
    wipe()
    for (let index = 0; index < slots.length; index += 1) {
      if (slotFilled[index]! === 0) continue
      stampOne(slots[index]!, artworkOf(slots[index]!.poster), images, posterPx, lod)
      stamped.add(index)
    }
  }

  return {
    get level() {
      return level
    },
    get ready() {
      return canvas !== null && context !== null
    },
    get stampedCount() {
      return stamped.size
    },
    sync: (slots, slotFilled, artworkOf, images, posterPx, lodInput) => {
      const lod = lodInput ?? DEFAULT_LOD_CONFIG
      const nextLevel = lodLevelOf(posterPx, lod)
      const prevLevel = level
      const prevKey = lodKey
      const hadCanvas = canvas !== null
      ensureCanvas(nextLevel, lod)
      if (context === null) return

      const bandChanged = !hadCanvas
        || prevLevel !== nextLevel
        || prevKey !== lodFingerprintOf(lod)
      // 回拖进度：已盖章槽不再 filled → 必须重烤（canvas 无法局部擦除）。
      let rolledBack = false
      if (!bandChanged) {
        for (const index of stamped) {
          if (slotFilled[index]! === 0) {
            rolledBack = true
            break
          }
        }
      }
      if (bandChanged || rolledBack) {
        restampAll(slots, slotFilled, artworkOf, images, posterPx, lod)
        return
      }
      for (let index = 0; index < slots.length; index += 1) {
        if (slotFilled[index]! === 0 || stamped.has(index)) continue
        stampOne(slots[index]!, artworkOf(slots[index]!.poster), images, posterPx, lod)
        stamped.add(index)
      }
    },
    blit: (target) => {
      if (canvas === null) return
      target.drawImage(canvas as CanvasImageSource, bounds.left, bounds.top, worldW, worldH)
    },
    clear: () => {
      canvas = null
      context = null
      stamped.clear()
      level = 0
      lodKey = lodFingerprintOf(DEFAULT_LOD_CONFIG)
      scale = 1
    },
  }
}
