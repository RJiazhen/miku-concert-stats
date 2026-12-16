/**
 * 墙格命运：开场板块可按填充进度门槛参与槽位匹配；未匹配开场格飞散；其余按种类匹配；多余删除。
 */

import type { FrameBox } from '../../shared/camera'
import { hash } from '../../shared/normalize'
import { rectAt, rectsOverlap } from '../../shared/rect'
import type { SlotRecord } from './types'
import type { WallLatticeCell } from './wall-lattice'

/** 开场飞散格（未匹配槽位）。 */
export type OpeningScatterAssign = {
  kind: 'opening-scatter'
  cell: WallLatticeCell
}

/** 飞向槽位的墙格。 */
export type SlotFlightAssign = {
  kind: 'slot-flight'
  cell: WallLatticeCell
  slot: number
  /** 填充名次（越早越小）。 */
  rank: number
}

/** 一次分配结果。 */
export type WallAssignResult = {
  opening: OpeningScatterAssign[]
  flights: SlotFlightAssign[]
  /** 被丢弃的非开场格数（诊断）。 */
  discarded: number
  /** 外延后仍缺的图种 → 欠缺张数。 */
  shortfall: Map<number, number>
}

/** 前 N 名槽位的近距匹配约束。 */
export type NearMatchRule = {
  /** 填充名次 `< count` 的槽位须在半径内抽格。 */
  count: number
  /** 相对槽位中心的世界半径。 */
  radius: number
}

/**
 * 开场板块参与匹配的进度门闩。
 *
 * 仅当 `arriveOfRank(rank) >= minProgress` 时，才允许抽 `openingKeys` 中的格。
 */
export type OpeningMatchRule = {
  /** 允许开场格的最早填充进度。 */
  minProgress: number
  /**
   * 名次 → 槽位填充进度。
   *
   * @param rank 填充名次
   */
  arriveOfRank: (rank: number) => number
}

/**
 * 就地洗牌（确定性 hash）。
 *
 * @param poster 图种（参与种子）
 * @param list 可变池
 */
const shufflePool = (poster: number, list: WallLatticeCell[]): void => {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(hash(poster * 2654435761 + i * 40503 + 17) * (i + 1))
    const tmp = list[i]!
    list[i] = list[j]!
    list[j] = tmp
  }
}

/**
 * 无约束：从池尾弹出一张（O(1)）。
 *
 * @param pool 可变池
 */
const popAny = (pool: WallLatticeCell[]): WallLatticeCell | undefined => pool.pop()

/**
 * 近距约束：从池尾向前找第一张落在半径内的格，swap-remove（避免 splice 搬移）。
 *
 * @param pool 可变池
 * @param slotX 槽位中心 x
 * @param slotY 槽位中心 y
 * @param radiusSq 半径平方
 */
const takeNear = (
  pool: WallLatticeCell[],
  slotX: number,
  slotY: number,
  radiusSq: number,
): WallLatticeCell | undefined => {
  for (let i = pool.length - 1; i >= 0; i -= 1) {
    const cell = pool[i]!
    const dx = cell.x - slotX
    const dy = cell.y - slotY
    if (dx * dx + dy * dy > radiusSq) continue
    const last = pool.length - 1
    pool[i] = pool[last]!
    pool.pop()
    return cell
  }
  return undefined
}

/**
 * 按是否近距从池中取一张。
 *
 * @param pool 可变池
 * @param requireNear 是否启用近距
 * @param slotX 槽位 x
 * @param slotY 槽位 y
 * @param radiusSq 半径平方
 */
const takeFromSplitPool = (
  pool: WallLatticeCell[],
  requireNear: boolean,
  slotX: number,
  slotY: number,
  radiusSq: number,
): WallLatticeCell | undefined => {
  if (pool.length === 0) return undefined
  if (!requireNear) return popAny(pool)
  return takeNear(pool, slotX, slotY, radiusSq)
}

/**
 * 在可用墙格中为每个槽位随机抽一张同图种海报。
 *
 * 开场 / 外延分成两个池：晚段优先弹开场池，没有再弹外延池；早段只弹外延池。
 * 这样不会在「已无开场格」时还对整池做 O(n) 扫描（旧 `takeFromPool` + `openingKeys.has` 谓词
 * 在 ~4 万槽 × ~十几万格时会卡数秒）。
 *
 * 前 `nearMatch.count` 个名次另受近距半径约束。未匹配的开场格记入 `opening`（飞散）。
 *
 * @param cells 当前格子（含开场与外延；按 key 去重）
 * @param openingKeys 开场板块键集合
 * @param slots 槽位表
 * @param fillOrder 填充名次 → 槽位下标
 * @param nearMatch 前 N 名近距约束（可选）
 * @param openingMatch 开场格进度门闩（可选；缺省则开场格永不匹配）
 */
export const assignWallCells = (
  cells: readonly WallLatticeCell[],
  openingKeys: ReadonlySet<string>,
  slots: readonly SlotRecord[],
  fillOrder: readonly number[],
  nearMatch?: NearMatchRule,
  openingMatch?: OpeningMatchRule,
  occupiedSlots?: ReadonlySet<number>,
  excludeCellKeys?: ReadonlySet<string>,
): WallAssignResult => {
  const openingPools = new Map<number, WallLatticeCell[]>()
  const outsidePools = new Map<number, WallLatticeCell[]>()
  const seen = new Set<string>()
  for (const cell of cells) {
    if (seen.has(cell.key) || excludeCellKeys?.has(cell.key) === true) continue
    seen.add(cell.key)
    const into = openingKeys.has(cell.key) ? openingPools : outsidePools
    const list = into.get(cell.poster)
    if (list !== undefined) list.push(cell)
    else into.set(cell.poster, [cell])
  }

  for (const [poster, list] of openingPools) shufflePool(poster, list)
  for (const [poster, list] of outsidePools) shufflePool(poster, list)

  const flights: SlotFlightAssign[] = []
  const shortfall = new Map<number, number>()
  const nearCount = nearMatch === undefined ? 0 : Math.max(0, Math.floor(nearMatch.count))
  const nearRadius = nearMatch === undefined ? 0 : Math.max(0, nearMatch.radius)
  const nearRadiusSq = nearRadius * nearRadius
  const minOpenProgress = openingMatch === undefined
    ? Number.POSITIVE_INFINITY
    : Math.max(0, openingMatch.minProgress)

  for (let rank = 0; rank < fillOrder.length; rank += 1) {
    const slotIndex = fillOrder[rank]!
    if (occupiedSlots?.has(slotIndex) === true) continue
    const slot = slots[slotIndex]!
    const requireNear = rank < nearCount && nearRadiusSq > 0
    const arrive = openingMatch === undefined ? 0 : openingMatch.arriveOfRank(rank)
    const allowOpening = arrive + 1e-12 >= minOpenProgress
    const openingPool = openingPools.get(slot.poster) ?? []
    const outsidePool = outsidePools.get(slot.poster) ?? []

    let pick: WallLatticeCell | undefined
    if (allowOpening) {
      pick = takeFromSplitPool(openingPool, requireNear, slot.x, slot.y, nearRadiusSq)
    }
    if (pick === undefined) {
      pick = takeFromSplitPool(outsidePool, requireNear, slot.x, slot.y, nearRadiusSq)
    }
    if (pick === undefined) {
      shortfall.set(slot.poster, (shortfall.get(slot.poster) ?? 0) + 1)
      continue
    }
    flights.push({ kind: 'slot-flight', cell: pick, slot: slotIndex, rank })
  }

  const opening: OpeningScatterAssign[] = []
  let discarded = 0
  for (const list of openingPools.values()) {
    for (const cell of list) {
      opening.push({ kind: 'opening-scatter', cell })
    }
  }
  for (const list of outsidePools.values()) {
    discarded += list.length
  }

  return { opening, flights, discarded, shortfall }
}

/** Artwork traits used to stand an unused wall poster in for a used one. */
export type StandInTrait = {
  aspect: number
  fill?: readonly [number, number, number]
}

/** Inputs for late stand-in assignment of unused opening-view posters. */
export type StandInAssignInput = {
  /** Unmatched opening cells, including unused posters still waiting to scatter. */
  opening: readonly OpeningScatterAssign[]
  flights: SlotFlightAssign[]
  slots: readonly SlotRecord[]
  openingKeys: ReadonlySet<string>
  openingView: FrameBox
  /** Poster indices the finished picture actually places. */
  usedPosters: ReadonlySet<number>
  traitOf: (poster: number, cell: WallLatticeCell) => StandInTrait
  arriveOfRank: (rank: number) => number
}

/**
 * Squared RGB distance, or 0 when either colour is unknown.
 *
 * @param left First fill
 * @param right Second fill
 */
const fillDistance = (
  left: readonly [number, number, number] | undefined,
  right: readonly [number, number, number] | undefined,
): number => {
  if (left === undefined || right === undefined) return 0
  const dr = left[0] - right[0]
  const dg = left[1] - right[1]
  const db = left[2] - right[2]
  return dr * dr + dg * dg + db * db
}

/**
 * Sends unused posters in the initial view to a similar used poster’s late slot.
 *
 * The stand-in keeps its own artwork while flying. Arrival stays after progress 0.7,
 * so the move happens at the smaller zoom and the slot poster replaces it in place.
 * The displaced flyer is dropped; an opening cell it came from scatters again because
 * it is no longer a matched flight.
 *
 * @param input Opening cells, flights, and artwork traits
 * @returns Opening cells that should still scatter
 */
export const assignUnusedStandIns = (input: StandInAssignInput): OpeningScatterAssign[] => {
  const takenSlots = new Set<number>()
  const usedCells = new Set<string>()
  const unused = input.opening.filter((item) => {
    if (input.usedPosters.has(item.cell.poster)) return false
    return rectsOverlap(
      rectAt(item.cell.x, item.cell.y, item.cell.width, item.cell.height),
      input.openingView,
    )
  })

  for (const item of unused) {
    const trait = input.traitOf(item.cell.poster, item.cell)
    let bestIndex = -1
    let bestScore = Number.POSITIVE_INFINITY
    let bestLate = Number.NEGATIVE_INFINITY
    let bestRank = 4
    for (let index = 0; index < input.flights.length; index += 1) {
      const flight = input.flights[index]!
      if (takenSlots.has(flight.slot)) continue
      const arrive = input.arriveOfRank(flight.rank)
      if (!(arrive > 0.7)) continue
      const slot = input.slots[flight.slot]
      if (slot === undefined || !input.usedPosters.has(slot.poster)) continue
      const candidate = input.traitOf(slot.poster, flight.cell)
      const aspectDiff = Math.abs(candidate.aspect - trait.aspect)
      const score = aspectDiff * aspectDiff * 1000 + fillDistance(trait.fill, candidate.fill) / 1000
      const opening = input.openingKeys.has(flight.cell.key)
      const visible = rectsOverlap(
        rectAt(flight.cell.x, flight.cell.y, flight.cell.width, flight.cell.height),
        input.openingView,
      )
      const displaceRank = flight.cell.key.startsWith('synth:')
        ? 0
        : !opening
          ? 1
          : visible
            ? 3
            : 2
      const better = score < bestScore - 1e-9
        || (Math.abs(score - bestScore) <= 1e-9 && displaceRank < bestRank)
        || (Math.abs(score - bestScore) <= 1e-9 && displaceRank === bestRank && arrive > bestLate)
      if (!better) continue
      bestIndex = index
      bestScore = score
      bestLate = arrive
      bestRank = displaceRank
    }
    if (bestIndex < 0) continue
    const chosen = input.flights[bestIndex]!
    takenSlots.add(chosen.slot)
    usedCells.add(item.cell.key)
    input.flights[bestIndex] = { ...chosen, cell: item.cell }
  }

  return input.opening.filter((item) => !usedCells.has(item.cell.key))
}

/**
 * Splits a match count across progress groups in proportion to each group's slot count.
 *
 * Largest remainders receive the leftover posters, and a group never receives more
 * posters than it has slots.
 *
 * @param sizes Slot count of each progress group
 * @param total Posters to place
 */
export const quotaByProgress = (sizes: readonly number[], total: number): number[] => {
  const quotas = sizes.map(() => 0)
  if (total <= 0 || sizes.length === 0) return quotas
  const sum = sizes.reduce((count, size) => count + Math.max(0, size), 0)
  if (sum <= 0) return quotas
  const raw = sizes.map((size) => (Math.max(0, size) / sum) * total)
  let used = 0
  for (let index = 0; index < raw.length; index += 1) {
    const capped = Math.min(Math.max(0, sizes[index] ?? 0), Math.floor(raw[index]!))
    quotas[index] = capped
    used += capped
  }
  let left = total - used
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index)
  let guard = 0
  while (left > 0 && guard < order.length * 2) {
    const item = order[guard % order.length]!
    guard += 1
    if (quotas[item.index]! >= Math.max(0, sizes[item.index] ?? 0)) continue
    quotas[item.index] = quotas[item.index]! + 1
    left -= 1
  }
  return quotas
}

/**
 * Matches initial-wall posters onto slots that land at or after the earliest match progress.
 *
 * Targets are spaced through the eligible slots in fill order, so each landing progress
 * receives matches in proportion to how many of those slots land then. Same-type slots
 * are preferred; a cell with no remaining same-type slot takes the nearest similar aspect.
 * A slot inside the near-match ranks only accepts a cell within the near-match radius.
 *
 * @param cells Initial-wall cells that may match a slot
 * @param slots Slot table
 * @param fillOrder Fill rank to slot index
 * @param arriveOfRank Rank to landing progress
 * @param minProgress Earliest landing progress an initial-wall poster may take
 * @param occupiedSlots Slots already taken by retained matches
 * @param nearMatch Near-match rule for the earliest ranks
 * @param traitOf Optional aspect lookup used when a cell has no same-type slot
 */
export const assignOpeningByProgress = (
  cells: readonly WallLatticeCell[],
  slots: readonly SlotRecord[],
  fillOrder: readonly number[],
  arriveOfRank: (rank: number) => number,
  minProgress: number,
  occupiedSlots: ReadonlySet<number>,
  nearMatch?: NearMatchRule,
  traitOf?: (poster: number, cell: WallLatticeCell) => StandInTrait,
): { flights: SlotFlightAssign[]; usedKeys: Set<string>; occupiedSlots: Set<number> } => {
  const sequence: { slotIndex: number; rank: number }[] = []
  for (let rank = 0; rank < fillOrder.length; rank += 1) {
    if (arriveOfRank(rank) + 1e-12 < minProgress) continue
    sequence.push({ slotIndex: fillOrder[rank]!, rank })
  }
  const byType = new Map<number, WallLatticeCell[]>()
  const seen = new Set<string>()
  for (const cell of cells) {
    if (seen.has(cell.key)) continue
    seen.add(cell.key)
    const list = byType.get(cell.poster)
    if (list === undefined) byType.set(cell.poster, [cell])
    else list.push(cell)
  }
  for (const [poster, list] of byType) shufflePool(poster, list)

  /** Interleaves shuffled types so neighbouring targets do not all take one poster type. */
  const queue: WallLatticeCell[] = []
  const lists = [...byType.values()]
  let added = true
  while (added) {
    added = false
    for (const list of lists) {
      const cell = list.pop()
      if (cell === undefined) continue
      queue.push(cell)
      added = true
    }
  }

  const flights: SlotFlightAssign[] = []
  const usedKeys = new Set<string>()
  const taken = new Set<number>()
  const nearCount = nearMatch === undefined ? 0 : Math.max(0, Math.floor(nearMatch.count))
  const nearRadius = nearMatch === undefined ? 0 : Math.max(0, nearMatch.radius)
  const nearRadiusSq = nearRadius * nearRadius
  const freeCount = sequence.filter((item) => !occupiedSlots.has(item.slotIndex)).length
  const matchCount = Math.min(queue.length, freeCount)

  /** Whether this cell may land on the eligible slot at `index`. */
  const canTake = (cell: WallLatticeCell, index: number): boolean => {
    const item = sequence[index]
    if (item === undefined) return false
    if (occupiedSlots.has(item.slotIndex) || taken.has(item.slotIndex)) return false
    const slot = slots[item.slotIndex]
    if (slot === undefined) return false
    if (item.rank < nearCount && nearRadiusSq > 0) {
      const dx = cell.x - slot.x
      const dy = cell.y - slot.y
      if (dx * dx + dy * dy > nearRadiusSq) return false
    }
    return true
  }

  /** Nearest free same-type slot to the proportional target, or -1 when none remain. */
  const findSame = (cell: WallLatticeCell, target: number): number => {
    let best = -1
    let bestDist = Number.POSITIVE_INFINITY
    for (let index = 0; index < sequence.length; index += 1) {
      const slot = slots[sequence[index]!.slotIndex]
      if (slot === undefined || slot.poster !== cell.poster) continue
      if (!canTake(cell, index)) continue
      const dist = Math.abs(index - target)
      if (dist < bestDist) {
        bestDist = dist
        best = index
      }
    }
    return best
  }

  /** Aspect of a poster index, falling back to the cell or slot rectangle. */
  const aspectOf = (poster: number, cell: WallLatticeCell, slot?: SlotRecord): number => {
    if (traitOf !== undefined) return traitOf(poster, cell).aspect
    if (slot !== undefined && slot.height > 0) return slot.width / slot.height
    return cell.height > 0 ? cell.width / cell.height : 1
  }

  /** Free slot near the target whose aspect is closest to the cell. */
  const findSimilar = (cell: WallLatticeCell, target: number): number => {
    let best = -1
    let bestScore = Number.POSITIVE_INFINITY
    const cellAspect = aspectOf(cell.poster, cell)
    for (let index = 0; index < sequence.length; index += 1) {
      if (!canTake(cell, index)) continue
      const slot = slots[sequence[index]!.slotIndex]
      if (slot === undefined) continue
      const score = Math.abs(index - target) + Math.abs(aspectOf(slot.poster, cell, slot) - cellAspect) * 40
      if (score < bestScore) {
        bestScore = score
        best = index
      }
    }
    return best
  }

  /** Records one initial-wall flight onto the eligible slot at `index`. */
  const place = (cell: WallLatticeCell, index: number): void => {
    const item = sequence[index]!
    usedKeys.add(cell.key)
    taken.add(item.slotIndex)
    flights.push({ kind: 'slot-flight', cell, slot: item.slotIndex, rank: item.rank })
  }

  const leftovers: WallLatticeCell[] = []
  for (let step = 0; step < matchCount; step += 1) {
    const cell = queue[step]!
    const target = Math.min(
      Math.max(0, sequence.length - 1),
      Math.floor((step + 0.5) * sequence.length / Math.max(1, matchCount)),
    )
    const same = findSame(cell, target)
    const at = same >= 0 ? same : findSimilar(cell, target)
    if (at < 0) {
      leftovers.push(cell)
      continue
    }
    place(cell, at)
  }
  for (const cell of leftovers) {
    const same = findSame(cell, 0)
    const at = same >= 0 ? same : findSimilar(cell, 0)
    if (at < 0) continue
    place(cell, at)
  }

  return { flights, usedKeys, occupiedSlots: taken }
}

/**
 * Reserves late slots for posters in the farthest view.
 *
 * Each poster type keeps as many of its own slots as it has cells in that view,
 * chosen evenly among slots that land after progress 0.5. Extra late slots are
 * reserved until the reserved count covers every counted cell.
 *
 * @param slots Slot table
 * @param fillOrder Fill rank to slot index
 * @param arriveOfRank Rank to landing progress
 * @param needByType Cell counts by poster type
 * @param cellCount Posters counted in the farthest view
 */
export const reserveLateSlots = (
  slots: readonly SlotRecord[],
  fillOrder: readonly number[],
  arriveOfRank: (rank: number) => number,
  needByType: ReadonlyMap<number, number>,
  cellCount: number,
): Set<number> => {
  const reserved = new Set<number>()
  const lateByType = new Map<number, number[]>()
  const lateSlots: number[] = []
  for (let rank = 0; rank < fillOrder.length; rank += 1) {
    if (!(arriveOfRank(rank) > 0.5)) continue
    const slotIndex = fillOrder[rank]!
    const slot = slots[slotIndex]
    if (slot === undefined) continue
    lateSlots.push(slotIndex)
    const list = lateByType.get(slot.poster)
    if (list === undefined) lateByType.set(slot.poster, [slotIndex])
    else list.push(slotIndex)
  }

  /** Picks `take` entries spread evenly through `list`. */
  const pickEven = (list: readonly number[], take: number): number[] => {
    if (take <= 0 || list.length === 0) return []
    if (take >= list.length) return [...list]
    if (take === 1) return [list[Math.floor((list.length - 1) / 2)]!]
    const picked: number[] = []
    const used = new Set<number>()
    for (let index = 0; index < take; index += 1) {
      let at = Math.round(index * (list.length - 1) / (take - 1))
      while (used.has(at) && at < list.length - 1) at += 1
      while (used.has(at) && at > 0) at -= 1
      if (used.has(at)) continue
      used.add(at)
      picked.push(list[at]!)
    }
    return picked
  }

  for (const [type, need] of needByType) {
    for (const slotIndex of pickEven(lateByType.get(type) ?? [], need)) reserved.add(slotIndex)
  }
  if (reserved.size < cellCount) {
    const rest = lateSlots.filter((slotIndex) => !reserved.has(slotIndex))
    for (const slotIndex of pickEven(rest, cellCount - reserved.size)) reserved.add(slotIndex)
  }
  return reserved
}

/**
 * Matches farthest-view posters onto reserved slots.
 *
 * Same-type reserved slots are preferred. Otherwise the closest aspect and colour wins.
 * Cells that still have no reserved slot take any remaining slot so they stay in the flight.
 *
 * @param cells Farthest-view cells that must not disappear
 * @param slots Slot table
 * @param reserved Reserved slot indices
 * @param fillOrder Fill rank to slot index
 * @param traitOf Aspect and colour lookup
 */
export const assignReservedOpening = (
  cells: readonly WallLatticeCell[],
  slots: readonly SlotRecord[],
  reserved: ReadonlySet<number>,
  fillOrder: readonly number[],
  traitOf: (poster: number, cell: WallLatticeCell) => StandInTrait,
  matchCentre: { x: number; y: number } = { x: 0, y: 0 },
): { flights: SlotFlightAssign[]; usedKeys: Set<string>; occupiedSlots: Set<number> } => {
  const rankOf = new Map<number, number>()
  fillOrder.forEach((slotIndex, rank) => {
    rankOf.set(slotIndex, rank)
  })
  const freeReserved = [...reserved]
  const occupiedSlots = new Set<number>()
  const usedKeys = new Set<string>()
  const flights: SlotFlightAssign[] = []

  /** Distance from a slot to the assembly centre. */
  const slotDistance = (slotIndex: number): number => {
    const slot = slots[slotIndex]
    if (slot === undefined) return Number.POSITIVE_INFINITY
    return Math.hypot(slot.x - matchCentre.x, slot.y - matchCentre.y)
  }

  /** Takes one free slot, preferring the same poster type nearest the assembly centre. */
  const takeSlot = (cell: WallLatticeCell, pool: number[]): number | undefined => {
    let same = -1
    let sameDistance = Number.POSITIVE_INFINITY
    for (let index = 0; index < pool.length; index += 1) {
      if (slots[pool[index]!]?.poster !== cell.poster) continue
      const distance = slotDistance(pool[index]!)
      if (distance < sameDistance) {
        sameDistance = distance
        same = index
      }
    }
    if (same >= 0) return pool.splice(same, 1)[0]
    if (pool.length === 0) return undefined
    const trait = traitOf(cell.poster, cell)
    let best = 0
    let bestScore = Number.POSITIVE_INFINITY
    let bestDistance = Number.POSITIVE_INFINITY
    for (let index = 0; index < pool.length; index += 1) {
      const slot = slots[pool[index]!]
      if (slot === undefined) continue
      const candidate = traitOf(slot.poster, cell)
      const aspectDiff = Math.abs(candidate.aspect - trait.aspect)
      const score = aspectDiff * aspectDiff * 1000 + fillDistance(trait.fill, candidate.fill) / 1000
      const distance = slotDistance(pool[index]!)
      if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && distance < bestDistance)) {
        bestScore = score
        bestDistance = distance
        best = index
      }
    }
    return pool.splice(best, 1)[0]
  }

  const pending: WallLatticeCell[] = []
  for (const cell of cells) {
    if (freeReserved.some((slotIndex) => slots[slotIndex]?.poster === cell.poster)) {
      const slotIndex = takeSlot(cell, freeReserved)
      if (slotIndex === undefined) {
        pending.push(cell)
        continue
      }
      occupiedSlots.add(slotIndex)
      usedKeys.add(cell.key)
      flights.push({ kind: 'slot-flight', cell, slot: slotIndex, rank: rankOf.get(slotIndex) ?? 0 })
      continue
    }
    pending.push(cell)
  }
  for (const cell of pending) {
    const slotIndex = takeSlot(cell, freeReserved)
    if (slotIndex === undefined) break
    occupiedSlots.add(slotIndex)
    usedKeys.add(cell.key)
    flights.push({ kind: 'slot-flight', cell, slot: slotIndex, rank: rankOf.get(slotIndex) ?? 0 })
  }

  const unmatched = cells.filter((cell) => !usedKeys.has(cell.key))
  if (unmatched.length > 0) {
    const freeSlots = fillOrder.filter((slotIndex) => !occupiedSlots.has(slotIndex))
    for (const cell of unmatched) {
      const slotIndex = takeSlot(cell, freeSlots)
      if (slotIndex === undefined) break
      occupiedSlots.add(slotIndex)
      usedKeys.add(cell.key)
      flights.push({ kind: 'slot-flight', cell, slot: slotIndex, rank: rankOf.get(slotIndex) ?? 0 })
    }
  }

  return { flights, usedKeys, occupiedSlots }
}

/**
 * 为仍缺的槽位合成墙格（外延仍不够 / 近距无候选时的兜底飞入）。
 *
 * 前 `nearMatch.count` 名：落在槽位半径内；其余：沿保留圆盘外环均匀取角。
 *
 * @param slots 槽位表
 * @param fillOrder 名次序
 * @param shortfall 尚缺图种计数（会被就地减少）
 * @param existingFlights 已有飞行分配
 * @param disk 当前保留圆盘（缺省则相对槽位中心放射）
 * @param nearMatch 前 N 名近距合成（与分配同尺）
 */
export const synthesizeOutsideFlights = (
  slots: readonly SlotRecord[],
  fillOrder: readonly number[],
  shortfall: Map<number, number>,
  existingFlights: readonly SlotFlightAssign[],
  disk?: { cx: number; cy: number; radius: number },
  nearMatch?: NearMatchRule,
): SlotFlightAssign[] => {
  if (shortfall.size === 0) return []
  const taken = new Set(existingFlights.map((f) => f.slot))
  const out: SlotFlightAssign[] = []
  let synth = 0
  const nearCount = nearMatch === undefined ? 0 : Math.max(0, Math.floor(nearMatch.count))
  const nearRadius = nearMatch === undefined ? 0 : Math.max(0, nearMatch.radius)
  for (let rank = 0; rank < fillOrder.length; rank += 1) {
    const slotIndex = fillOrder[rank]!
    if (taken.has(slotIndex)) continue
    const slot = slots[slotIndex]!
    const needLeft = shortfall.get(slot.poster) ?? 0
    if (needLeft <= 0) continue
    const angle = (synth + hash(slotIndex * 2246822519 + 17)) * (Math.PI / 2)
    let x: number
    let y: number
    const requireNear = rank < nearCount && nearRadius > 0
    if (requireNear) {
      // 落在槽位半径内（约 0.55–0.85 R），避免开场飞距过大。
      const r = nearRadius * (0.55 + 0.3 * hash(slotIndex * 40503 + 29))
      x = slot.x + Math.cos(angle) * r
      y = slot.y + Math.sin(angle) * r
    } else if (disk !== undefined) {
      const margin = Math.max(slot.width, slot.height) * (1.25 + Math.floor(synth / 4) * 0.35)
      const r = disk.radius + margin + Math.max(slot.width, slot.height) / 2
      x = disk.cx + Math.cos(angle) * r
      y = disk.cy + Math.sin(angle) * r
    } else {
      const dist = Math.max(slot.width, slot.height) * (8 + synth * 0.15)
      x = slot.x + Math.cos(angle) * dist
      y = slot.y + Math.sin(angle) * dist
    }
    const cell: WallLatticeCell = {
      poster: slot.poster,
      x,
      y,
      width: slot.width,
      height: slot.height,
      key: requireNear
        ? `synth:near:${slotIndex}:${synth}`
        : `synth:ring:${slotIndex}:${synth}`,
    }
    out.push({ kind: 'slot-flight', cell, slot: slotIndex, rank })
    shortfall.set(slot.poster, needLeft - 1)
    if (needLeft - 1 <= 0) shortfall.delete(slot.poster)
    synth += 1
  }
  return out
}
