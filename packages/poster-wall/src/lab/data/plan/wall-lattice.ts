/**
 * 墙格子枚举与外延：假设空间铺满墙，按需以最大视野中心为圆心向外生长直到种类配额满足。
 */

import { ROW_GAP } from '../../../wall/config'
import type { FrameBox } from '../../shared/camera'
import { rectAt, rectsOverlap } from '../../shared/rect'
import type { LabScene } from '../../scene'

/** 一面墙瓦片上的一格（世界中心 + 图种）。 */
export type WallLatticeCell = {
  rowIndex?: number
  /** `slotPlan.posters` 下标。 */
  poster: number
  x: number
  y: number
  width: number
  height: number
  /** 稳定键：row/tier/copy/posterId。 */
  key: string
}

/** 默认最大视野画面中心（lab 设计原点；showcase 随开场 pan 平移）。 */
export const LATTICE_CENTER = { x: 0, y: 0 } as const

/** 墙格生长圆心（世界坐标）。 */
export type LatticeCentre = { readonly x: number; readonly y: number }

/**
 * 枚举与 `box` 相交的墙格（行周期 × 列周期瓦片）。
 *
 * @param scene lab 场景行带
 * @param box 世界轴对齐框
 * @param posterIndex 海报 id → 计划下标
 */
/** Enumerates wall cells that overlap `box`, yielding after each row. */
export function* cellsInBoxSteps(
  scene: LabScene,
  box: FrameBox,
  posterIndex: ReadonlyMap<string, number>,
): Generator<void, WallLatticeCell[], void> {
  const cells: WallLatticeCell[] = []
  const { rows, rowHeight, stackPeriod, travel } = scene
  for (const row of rows) {
    yield
    if (row.posters.length === 0) continue
    const rowTravel = travel.get(row.index) ?? 0
    const rowBaseY = row.index * (rowHeight + ROW_GAP) + rowHeight / 2 - stackPeriod / 2
    const tierLow = Math.floor((box.top - rowBaseY) / stackPeriod) - 1
    const tierHigh = Math.ceil((box.bottom - rowBaseY) / stackPeriod) + 1
    // 与墙 `paintWall` 的 `rowOffset` 对齐：把冻结 travel 折进格子世界 x。
    const copyLow = Math.floor((box.left - rowTravel) / row.period) - 1
    const copyHigh = Math.ceil((box.right - rowTravel) / row.period) + 1
    for (let tier = tierLow; tier <= tierHigh; tier += 1) {
      yield
      const y = tier * stackPeriod + rowBaseY
      for (let copy = copyLow; copy <= copyHigh; copy += 1) {
        yield
        const copyStart = copy * row.period + rowTravel
        for (const poster of row.posters) {
          const x = copyStart + poster.x + poster.width / 2
          if (!rectsOverlap(rectAt(x, y, poster.width, rowHeight), box)) continue
          const index = posterIndex.get(poster.id)
          if (index === undefined) continue
          cells.push({
            rowIndex: row.index,
            poster: index,
            x,
            y,
            width: poster.width,
            height: rowHeight,
            key: `${row.index}:${tier}:${copy}:${poster.id}`,
          })
        }
      }
    }
  }
  return cells
}

/**
 * Enumerates wall cells that overlap `box`.
 *
 * @param scene Lab rows
 * @param box World rectangle
 * @param posterIndex Poster id to plan index
 */
export const cellsInBox = (
  scene: LabScene,
  box: FrameBox,
  posterIndex: ReadonlyMap<string, number>,
): WallLatticeCell[] => {
  const steps = cellsInBoxSteps(scene, box, posterIndex)
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}

/**
 * 轴对齐外接正方形（圆盘枚举用）。
 *
 * @param cx 圆心 x
 * @param cy 圆心 y
 * @param radius 半径
 */
export const boxAroundDisk = (cx: number, cy: number, radius: number): FrameBox => ({
  left: cx - radius,
  right: cx + radius,
  top: cy - radius,
  bottom: cy + radius,
})

/**
 * 墙格中心是否落在圆盘内（含边界）。
 *
 * @param cell 墙格
 * @param cx 圆心 x
 * @param cy 圆心 y
 * @param radius 半径
 */
export const cellInDisk = (
  cell: Pick<WallLatticeCell, 'x' | 'y'>,
  cx: number,
  cy: number,
  radius: number,
): boolean => {
  const dx = cell.x - cx
  const dy = cell.y - cy
  return dx * dx + dy * dy <= radius * radius
}

/**
 * 枚举圆心在圆盘内的墙格。
 *
 * @param scene lab 场景
 * @param cx 圆心 x
 * @param cy 圆心 y
 * @param radius 半径
 * @param posterIndex 海报 id → 下标
 */
/** Collects disk cells, yielding while the bounding box is enumerated. */
export function* cellsInDiskSteps(
  scene: LabScene,
  cx: number,
  cy: number,
  radius: number,
  posterIndex: ReadonlyMap<string, number>,
): Generator<void, WallLatticeCell[], void> {
  const box = boxAroundDisk(cx, cy, radius)
  const boxed = yield* cellsInBoxSteps(scene, box, posterIndex)
  return boxed.filter((cell) => cellInDisk(cell, cx, cy, radius))
}

/**
 * Collects wall cells whose centres fall inside a disk.
 *
 * @param scene Lab rows
 * @param cx Disk centre x
 * @param cy Disk centre y
 * @param radius Disk radius
 * @param posterIndex Poster id to plan index
 */
export const cellsInDisk = (
  scene: LabScene,
  cx: number,
  cy: number,
  radius: number,
  posterIndex: ReadonlyMap<string, number>,
): WallLatticeCell[] => {
  const steps = cellsInDiskSteps(scene, cx, cy, radius, posterIndex)
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}

/**
 * 统计各图种出现次数。
 *
 * @param cells 墙格列表
 */
export const countPostersByType = (cells: readonly WallLatticeCell[]): Map<number, number> => {
  const counts = new Map<number, number>()
  for (const cell of cells) {
    counts.set(cell.poster, (counts.get(cell.poster) ?? 0) + 1)
  }
  return counts
}

/**
 * 矩形四角相对某点的最大距离。
 *
 * @param box 轴对齐框
 * @param cx 参考点 x
 * @param cy 参考点 y
 */
const maxCornerRadius = (box: FrameBox, cx: number, cy: number): number => {
  const xs = [box.left, box.right]
  const ys = [box.top, box.bottom]
  let max = 0
  for (const x of xs) {
    for (const y of ys) {
      const r = Math.hypot(x - cx, y - cy)
      if (r > max) max = r
    }
  }
  return max
}

/**
 * 槽位墙格种子半径：以生长圆心为圆心，包住开场视野与开场板块。
 *
 * @param openingView 首帧画框
 * @param openingPatch 开场板块框
 * @param meanPosterWidth 平均海报宽（最小垫边）
 * @param rowHeight 行高（最小垫边）
 * @param centre 生长圆心（缺省 `LATTICE_CENTER`）
 */
export const latticeSeedRadiusOf = (
  openingView: FrameBox,
  openingPatch: FrameBox,
  meanPosterWidth: number,
  rowHeight: number,
  centre: LatticeCentre = LATTICE_CENTER,
): number => {
  const { x: cx, y: cy } = centre
  const pad = 2 * Math.max(meanPosterWidth, rowHeight + ROW_GAP, 1e-3)
  return Math.max(
    maxCornerRadius(openingView, cx, cy) + pad,
    maxCornerRadius(openingPatch, cx, cy),
  )
}

/**
 * 圆盘外延：以生长圆心为圆心半径递增，直到种类配额满足或触顶。
 *
 * @param scene lab 场景
 * @param posterIndex 海报 id → 下标
 * @param seedRadius 起始半径
 * @param needByType 槽位所需图种计数
 * @param excludeKeys 不可用于槽位匹配的格（开场板块）
 * @param meanPosterWidth 半径外延步长参考
 * @param maxSteps 最大外延步数
 * @param centre 生长圆心（缺省 `LATTICE_CENTER`）
 */
/** Grows the lattice until needs are met, yielding after each disk expansion. */
export function* growLatticeUntilNeedsSteps(
  scene: LabScene,
  posterIndex: ReadonlyMap<string, number>,
  seedRadius: number,
  needByType: ReadonlyMap<number, number>,
  excludeKeys: ReadonlySet<string>,
  meanPosterWidth: number,
  maxSteps = 96,
  centre: LatticeCentre = LATTICE_CENTER,
): Generator<void, { radius: number; box: FrameBox; cells: WallLatticeCell[]; steps: number }, void> {
  const { x: cx, y: cy } = centre
  const rowPeriod = scene.rowHeight + ROW_GAP
  const step = Math.max(1e-3, meanPosterWidth, rowPeriod) * 2
  const seed = Math.max(0, seedRadius)
  /** Plan indices that the current wall rows can actually emit. */
  const present = new Set<number>()
  for (const row of scene.rows) {
    for (const poster of row.posters) {
      const index = posterIndex.get(poster.id)
      if (index !== undefined) present.add(index)
    }
  }
  /**
   * 排除开场键后，各图种是否够用。
   *
   * A slot whose poster is absent from the wall can never be collected, so that
   * need is ignored. Otherwise the disk doubles until the tab runs out of memory.
   *
   * @param pool 当前格
   */
  const meets = (pool: readonly WallLatticeCell[]): boolean => {
    const available = new Map<number, number>()
    for (const cell of pool) {
      if (excludeKeys.has(cell.key)) continue
      available.set(cell.poster, (available.get(cell.poster) ?? 0) + 1)
    }
    for (const [poster, need] of needByType) {
      if (!present.has(poster)) continue
      if ((available.get(poster) ?? 0) < need) return false
    }
    return true
  }

  // 指数外扩到首次满足——避免逐步 +step 时每次整盘重枚举（线性常见十数次 × 十几万格）。
  // 半径可能略大于最小可行值；多出来的格在分配里 O(1) 丢弃，比反复精修枚举更便宜。
  let steps = 0
  let cells = yield* cellsInDiskSteps(scene, cx, cy, seed, posterIndex)
  if (meets(cells)) {
    return { radius: seed, box: boxAroundDisk(cx, cy, seed), cells, steps: 0 }
  }
  let radius = seed
  let span = step
  /** Hard stop so a mismatched plan cannot allocate an unbounded disk. */
  const cellBudget = 80_000
  while (steps < maxSteps) {
    steps += 1
    radius = seed + span
    if (radius > Math.max(seed, step) * 64) break
    cells = yield* cellsInDiskSteps(scene, cx, cy, radius, posterIndex)
    yield
    if (meets(cells) || cells.length >= cellBudget) break
    span *= 2
  }
  return { radius, box: boxAroundDisk(cx, cy, radius), cells, steps }
}

/**
 * Grows the wall lattice until every present poster type meets its slot count.
 *
 * @param scene Lab rows
 * @param posterIndex Poster id to plan index
 * @param seedRadius Starting radius
 * @param needByType Slot counts by poster type
 * @param excludeKeys Opening cells that cannot fill slots
 * @param meanPosterWidth Growth step reference
 * @param maxSteps Growth step limit
 * @param centre Growth centre
 */
export const growLatticeUntilNeeds = (
  scene: LabScene,
  posterIndex: ReadonlyMap<string, number>,
  seedRadius: number,
  needByType: ReadonlyMap<number, number>,
  excludeKeys: ReadonlySet<string>,
  meanPosterWidth: number,
  maxSteps = 96,
  centre: LatticeCentre = LATTICE_CENTER,
): { radius: number; box: FrameBox; cells: WallLatticeCell[]; steps: number } => {
  const steps = growLatticeUntilNeedsSteps(
    scene,
    posterIndex,
    seedRadius,
    needByType,
    excludeKeys,
    meanPosterWidth,
    maxSteps,
    centre,
  )
  let next = steps.next()
  while (!next.done) next = steps.next()
  return next.value
}
