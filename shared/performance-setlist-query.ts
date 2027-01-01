import type { Translate } from './i18n/index.ts'
import { showSlotOrder, performanceSchedules, type PerformanceShow } from './event-schedule.ts'
import { performanceDateLabel, performanceStatusOf } from './performance-date-label.ts'
import { isGeneratedMedley } from './medley-programme.ts'
import type { RotationReview } from './rotation.ts'
import type { Catalog, PerformanceShowSetlistItemRow, PerformanceShowSetlistRow } from './types.ts'

/**
 * 場次 of every 演出 read from the derived layer, only for 演出 that have derived rows.
 * The keys are the same `PerformanceShow` objects the pages print.
 */
export const catalogSchedules = (catalog: Catalog, t?: Translate): Map<number, PerformanceShow[]> => {
  const map = new Map<number, PerformanceShow[]>()
  /** Schedule label when no translator is passed (stats/build keep Chinese source labels). */
  const halfLabel = (half: 'morning' | 'day' | 'night'): string => {
    if (half === 'morning') return t ? t('common.morningShow') : '早场'
    if (t) return t(half === 'day' ? 'common.dayShow' : 'common.nightShow')
    return half === 'day' ? '日场' : '夜场'
  }
  /** Missing show date: cancelled only when the 演出 has a sourced cancellation row. */
  const missingDate = (performanceId: number): string => {
    const status = performanceStatusOf(catalog.performanceStatus, performanceId)
    if (t) return performanceDateLabel(null, t, { status })
    return status === 'cancelled' ? '已取消' : '尚未确定'
  }
  for (const row of catalog.performanceShowSetlists) {
    const bucket = map.get(row.performance_id) ?? []
    const dateText = row.date ?? missingDate(row.performance_id)
    bucket.push({
      key: row.show_key,
      performanceId: row.performance_id,
      date: row.date ?? '',
      half: row.half,
      label: row.half === null ? dateText : `${dateText} ${halfLabel(row.half)}`,
    })
    map.set(row.performance_id, bucket)
  }
  for (const bucket of map.values()) {
    bucket.sort((left, right) => left.date.localeCompare(right.date) || showSlotOrder(left.half) - showSlotOrder(right.half))
  }
  return map
}

/**
 * 場次 count per 演出 for the index pages.
 *
 * The derived layer wins wherever it has rows, because it carries the hand-checked day/night
 * split and the exhibition-only days that were removed. 演出 without derived rows fall back to
 * the note-derived schedule, so the indexes and `/shows` always agree on one number.
 */
export const showCountsByPerformance = (catalog: Catalog, review: RotationReview): Map<number, number> => {
  const counts = new Map<number, number>()
  for (const [id, shows] of performanceSchedules(catalog, review)) counts.set(id, shows.length)
  for (const [id, shows] of catalogSchedules(catalog)) counts.set(id, shows.length)
  return counts
}

/**
 * Ids of 演出 that have a setlist at all: VocaDB's own `songList` or a derived wiki / curated
 * one. A wiki-sourced 演出 has no `song_list_id`, so checking that column alone would call every
 * Wikipedia-only stop "无歌单".
 */
export const setlistPerformanceIds = (catalog: Catalog): Set<number> => {
  const ids = new Set<number>()
  for (const row of catalog.performances) {
    if (row.song_list_id !== null) ids.add(row.id)
  }
  for (const row of catalog.performanceSetlists) ids.add(row.performance_id)
  const populated = new Set<number>()
  for (const show of catalog.performanceShowSetlists ?? []) {
    if (show.item_count > 0) populated.add(show.performance_id)
    else ids.delete(show.performance_id)
  }
  for (const id of populated) ids.add(id)
  for (const row of catalog.performanceStatus ?? []) {
    if (row.status === 'cancelled') ids.delete(row.performance_id)
  }
  return ids
}

/** Most common value. Ties keep the larger one, matching the rotation review. */
export const modeOf = (values: readonly number[]): number => {
  const frequency = new Map<number, number>()
  for (const value of values) frequency.set(value, (frequency.get(value) ?? 0) + 1)
  let expected = values[0] ?? 0
  let best = -1
  for (const [value, times] of frequency) {
    if (times > best || (times === best && value > expected)) {
      best = times
      expected = value
    }
  }
  return expected
}

/** Parses a stored JSON reason array, tolerating a corrupted value. */
export const parseReasons = (raw: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((value): value is string => typeof value === 'string')
  } catch {
    return []
  }
}

/** Songs one derived row contributes; a medley row expands to its parts. */
export const derivedItemSongIds = (catalog: Catalog, item: PerformanceShowSetlistItemRow): number[] => {
  if (item.song_id !== null) return [item.song_id]
  if (item.medley_id === null) return []
  return catalog.medleySongs
    .filter((row) => row.medley_id === item.medley_id)
    .sort((left, right) => left.position - right.position)
    .map((row) => row.song_id)
}

/** Derived rows of one 演出, grouped by 场次 and kept in printed order. */
export const derivedItemsByShow = (catalog: Catalog, performanceId: number): Map<string, PerformanceShowSetlistItemRow[]> => {
  const map = new Map<string, PerformanceShowSetlistItemRow[]>()
  for (const item of catalog.performanceShowSetlistItems) {
    if (item.performance_id !== performanceId) continue
    const bucket = map.get(item.show_key) ?? []
    bucket.push(item)
    map.set(item.show_key, bucket)
  }
  for (const bucket of map.values()) bucket.sort((left, right) => left.position - right.position)
  return map
}

/** One song or medley printed on a row, with the 場次 that played it. */
export type ShowSetlistPrintItem = {
  item: PerformanceShowSetlistItemRow
  /** 场次 that played this item; omitted when the table prints a single 场次. */
  shows?: PerformanceShowSetlistRow[]
  /**
   * Curated appearance note from a tour programme alt (`when_display`).
   * When set, the table prints this instead of joining show scopes at render time.
   */
  whenDisplay?: string | null
}

/**
 * One printed row of a 场次 table, or of a merged 演出 table.
 * An ordinary row holds one item; a replacement slot holds every alternative it covers.
 * The page prints one table row per item and merges the 序号 cell across the slot's rows,
 * so the numbering still ends at the song count of a single 場次.
 */
export type ShowSetlistPrintRow = {
  /** Printed 序号; in a merged table this is the slot number the alternatives share. */
  position: number
  /** Song or medley alternatives printed under this 序号, in calendar order of their 場次. */
  items: ShowSetlistPrintItem[]
}

/** Result of merging the 场次 setlists of one 演出. */
export type MergedShowSetlist = {
  rows: ShowSetlistPrintRow[]
  /** False when the shows are too different for one shared programme to be honest. */
  mergeable: boolean
}

/** Keep distinct live arrangements separate when merging shows or grouping tour stops. */
export const setlistRowKey = (item: PerformanceShowSetlistItemRow): string => {
  const key = item.medley_id === null ? `song:${item.song_id}` : `medley:${item.medley_id}`
  return item.liveVocals === undefined ? key : `${key}:${JSON.stringify([...item.liveVocals].sort())}`
}

/** Keep show-specific credits together under a single printed song at this position. */
export const groupSlotCredits = (row: ShowSetlistPrintRow): ShowSetlistPrintItem[][] => {
  const groups = new Map<string, ShowSetlistPrintItem[]>()
  for (const entry of row.items) {
    const { song_id, medley_id, performed_title } = entry.item
    const key = JSON.stringify([song_id, medley_id, performed_title])
    const group = groups.get(key)
    if (group) group.push(entry)
    else groups.set(key, [entry])
  }
  return [...groups.values()]
}

/**
 * Programme and medley metadata for one printed setlist row.
 * Derived from that row's own medleyPart data instead of assuming every show shares one medley
 * length, so a show with four parts and a show with three each keep their own boundaries.
 */
export type SetlistProgrammeRow = {
  /** 1-based numeric programme ordinal printed once in the 序号 column, e.g. `3`, `10`, `16`. */
  number: string
  /** 1-based order inside a medley group from the row's own data; 1 for an ordinary row. */
  part: number
  /** Table rows covered by this programme group, counting each show alternative separately. */
  rowSpan: number
  /** True for the first printed row of its programme group. */
  startsGroup: boolean
  /** True for the last printed row of its programme group. */
  endsGroup: boolean
  /** True when this printed row starts a new medley part inside its group. */
  startsPart: boolean
  /** Number of distinct medley parts in this group, counted from its own rows. */
  partCount: number
  /** True when the group carries medleyPart data. */
  medley: boolean
}

/**
 * Dedicated subtitle of one curated medley group, or null for an unnamed medley.
 * A medley the source did not name carries a generated label; that label is not a medley
 * title, so the table does not print it as a remark.
 */
export const curatedMedleyTitle = (
  catalog: Pick<Catalog, 'medleys'>,
  medleyPart: NonNullable<PerformanceShowSetlistItemRow['medleyPart']>,
): string | null => {
  const medley = catalog.medleys.find((row) => row.id === medleyPart.id)
  if (medley === undefined) return null
  return isGeneratedMedley(medley.note) ? null : medley.name
}

/**
 * Marks the rows that start an encore segment.
 *
 * The encore node belongs to the first row of each segment, so a programme reads as main
 * part, encore, and a second encore when the source records one. A row carries the
 * highest segment among its alternatives, because one slot can differ between shows.
 */
export const encoreNodeRows = (segments: readonly number[]): boolean[] => {
  const nodes: boolean[] = []
  let seen = 0
  for (const segment of segments) {
    nodes.push(segment > seen)
    seen = Math.max(seen, segment)
  }
  return nodes
}

/** Anchor each new encore to the visible number shared by all alternatives and medley parts. */
export const programmeEncores = (
  rows: readonly ShowSetlistPrintRow[],
  programmes: readonly SetlistProgrammeRow[],
): number[] => {
  const segments = rows.map(() => 0)
  let first = 0
  for (const [index, row] of rows.entries()) {
    if (programmes[index]!.startsGroup) first = index
    for (const { item } of row.items) segments[first] = Math.max(segments[first]!, item.encore)
  }
  return encoreNodeRows(segments).map((starts, index) => starts ? segments[index]! : 0)
}

/** Medley numbers present on one printed row, in first-seen order. */
const rowMedleyNumbers = (row: ShowSetlistPrintRow): string[] => {
  const numbers: string[] = []
  for (const entry of row.items) {
    const number = entry.item.medleyPart?.number
    if (number !== undefined && !numbers.includes(number)) numbers.push(number)
  }
  return numbers
}

/**
 * Formats a track or programme number for display with at least two digits.
 * Pure numeric labels are left-padded (`1` → `01`, `12` → `12`); labels carrying prefixes
 * or other non-numeric text (`E1`, `EN1`, `A`) are returned unchanged so they stay readable.
 * Sorting, keys, and comparisons must keep using the underlying unformatted value.
 */
export const formatSetlistNumber = (value: string | number): string => {
  const text = String(value)
  return /^\d+$/.test(text) ? text.padStart(2, '0') : text
}

/**
 * Describes every printed row with its programme serial number and medley group.
 * Consecutive rows sharing a medley number (from each row's own medleyPart entries) form one
 * group. A row with a medleyPart in any show keeps that group inclusive of the extra part rows
 * that only the longer show has, without borrowing another show's part count.
 * The 序号 column always prints a plain 1-based group ordinal so numbering stays continuous and
 * numeric, including encore medleys whose source `medleyPart.number` uses an `E1` prefix.
 */
export const describeSetlistProgrammes = (
  rows: readonly ShowSetlistPrintRow[],
): SetlistProgrammeRow[] => {
  type PendingGroup = { medleyNumbers: string[]; rowIndexes: number[] }
  const groups: PendingGroup[] = []
  for (const [index, row] of rows.entries()) {
    const numbers = rowMedleyNumbers(row)
    const current = groups.at(-1)
    if (
      numbers.length > 0 &&
      current !== undefined &&
      current.medleyNumbers.length > 0 &&
      numbers.some((number) => current.medleyNumbers.includes(number))
    ) {
      current.rowIndexes.push(index)
      for (const number of numbers) {
        if (!current.medleyNumbers.includes(number)) current.medleyNumbers.push(number)
      }
      continue
    }
    groups.push({ medleyNumbers: numbers, rowIndexes: [index] })
  }
  const described: SetlistProgrammeRow[] = []
  for (const [groupIndex, group] of groups.entries()) {
    const medley = group.medleyNumbers.length > 0
    const number = String(groupIndex + 1)
    const rowSpan = group.rowIndexes.reduce(
      (total, rowIndex) => total + groupSlotCredits(rows[rowIndex]!).length,
      0,
    )
    const parts = new Set<number>()
    const partByRow = new Map<number, number>()
    group.rowIndexes.forEach((rowIndex, offset) => {
      const row = rows[rowIndex]!
      const positions = new Set<number>()
      for (const entry of row.items) {
        const position = entry.item.medleyPart?.position
        if (position !== undefined) positions.add(position)
      }
      const part = medley ? (positions.size === 1 ? [...positions][0]! : offset + 1) : 1
      if (medley) parts.add(part)
      partByRow.set(rowIndex, part)
    })
    const partCount = medley ? parts.size : 1
    group.rowIndexes.forEach((rowIndex, offset) => {
      const part = partByRow.get(rowIndex) ?? 1
      const previousPart = offset === 0 ? null : partByRow.get(group.rowIndexes[offset - 1]!) ?? null
      described[rowIndex] = {
        number,
        part,
        partCount,
        rowSpan,
        startsGroup: offset === 0,
        endsGroup: offset === group.rowIndexes.length - 1,
        startsPart: medley && previousPart !== part,
        medley,
      }
    })
  }
  return described
}

/** One printed row's inputs for merging the 备注 cell with following medley rows. */
export type RemarkSpanInput = {
  /** True when this row's printed item carries `medleyPart` data. */
  medleyPart: boolean
  /** Printed programme number shared by the medley group. */
  programmeNumber: string
  /** Identity of the medley sequence (`medleyPart.id`), or null outside a medley. */
  medleyId: number | null
  /** Displayed 备注 lines in the active locale. */
  remarks: readonly string[]
}

/** `rowspan` and visibility of one 备注 cell after merging repeated medley remarks. */
export type RemarkSpan = {
  /** Number of rows this cell covers, 1 when it stays on its own row. */
  rowSpan: number
  /** Whether this row prints the 备注 cell; false when an earlier row's span absorbs it. */
  starts: boolean
}

/**
 * Computes 备注 cell spans for printed rows.
 * Consecutive rows merge only when they belong to the same medley sequence and programme group
 * and show identical non-placeholder remark lines; medley boundaries, other shows' medleys,
 * ordinary rows, and empty `—` placeholders stay separate cells.
 */
export const medleyRemarkSpans = (rows: readonly RemarkSpanInput[]): RemarkSpan[] => {
  const spans: RemarkSpan[] = rows.map(() => ({ rowSpan: 1, starts: true }))
  const mergeable = (row: RemarkSpanInput): boolean =>
    row.medleyPart &&
    row.medleyId !== null &&
    row.remarks.length > 0 &&
    !(row.remarks.length === 1 && row.remarks[0] === '—')
  const sameCell = (left: RemarkSpanInput, right: RemarkSpanInput): boolean =>
    left.programmeNumber === right.programmeNumber &&
    left.medleyId === right.medleyId &&
    left.remarks.length === right.remarks.length &&
    left.remarks.every((line, index) => line === right.remarks[index])
  let start = 0
  while (start < rows.length) {
    const first = rows[start]!
    if (!mergeable(first)) {
      start += 1
      continue
    }
    let end = start + 1
    while (end < rows.length && mergeable(rows[end]!) && sameCell(first, rows[end]!)) end += 1
    if (end - start > 1) {
      spans[start] = { rowSpan: end - start, starts: true }
      for (let index = start + 1; index < end; index += 1) {
        spans[index] = { rowSpan: 1, starts: false }
      }
    }
    start = end
  }
  return spans
}

/**
 * Merges the 场次 setlists of one 演出 into one programme.
 *
 * The longest 场次 (earliest on a tie) gives the printed order. A row only other 场次 played
 * is inserted after the nearest row those 场次 share, so the running order stays intact.
 * Rows that sit at the same single position in every 场次 that played them are alternatives of
 * one 序号: they print on separate table rows under one merged 序号 cell, so the numbering
 * still ends at the song count of a single 場次.
 * `mergeable` is false when any 场次 shares less than half its rows with the representative:
 * the shows were different programmes then, and the page keeps them apart instead of
 * inventing one setlist. Returns null for a 演出 with fewer than two 场次.
 */
export const mergeShowSetlists = (
  shows: readonly PerformanceShowSetlistRow[],
  itemsByShow: ReadonlyMap<string, readonly PerformanceShowSetlistItemRow[]>,
): MergedShowSetlist | null => {
  const ordered = [...shows].sort(
    (left, right) =>
      (left.date ?? '9999').localeCompare(right.date ?? '9999') || showSlotOrder(left.half) - showSlotOrder(right.half),
  )
  const first = ordered[0]
  if (first === undefined || ordered.length < 2) return null
  const representative = ordered.reduce((best, show) => (show.item_count > best.item_count ? show : best), first)

  /** Printed rows of one 场次, in order. */
  const itemsOf = (show: PerformanceShowSetlistRow): PerformanceShowSetlistItemRow[] =>
    [...(itemsByShow.get(show.show_key) ?? [])].sort((left, right) => left.position - right.position)

  /** Row keys of one 场次, de-duplicated while keeping their printed order. */
  const keysOf = (show: PerformanceShowSetlistRow): string[] => [...new Set(itemsOf(show).map(setlistRowKey))]

  const order = keysOf(representative)
  const representativeKeys = new Set(order)
  const mergeable = ordered.every((show) => {
    const keys = keysOf(show)
    return keys.filter((key) => representativeKeys.has(key)).length * 2 >= keys.length
  })
  /** 场次 that played each row, in calendar order. */
  const showsByKey = new Map<string, PerformanceShowSetlistRow[]>()
  /** Item printed for each row; the earliest 场次 carrying it wins. */
  const itemByKey = new Map<string, PerformanceShowSetlistItemRow>()
  for (const show of ordered) {
    for (const item of itemsOf(show)) {
      const key = setlistRowKey(item)
      if (!itemByKey.has(key)) itemByKey.set(key, item)
    }
    for (const key of keysOf(show)) showsByKey.set(key, [...(showsByKey.get(key) ?? []), show])
  }

  for (const show of ordered) {
    if (show.show_key === representative.show_key) continue
    const keys = keysOf(show)
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index]
      if (key === undefined || order.includes(key)) continue
      let insertAt = -1
      // Prefer the nearest earlier row the merged program already has.
      for (let before = index - 1; before >= 0; before -= 1) {
        const position = order.indexOf(keys[before] ?? '')
        if (position !== -1) {
          insertAt = position + 1
          break
        }
      }
      if (insertAt === -1) {
        // A row before every shared earlier row goes in front of the next shared row.
        for (let after = index + 1; after < keys.length; after += 1) {
          const position = order.indexOf(keys[after] ?? '')
          if (position !== -1) {
            insertAt = position
            break
          }
        }
      }
      order.splice(insertAt === -1 ? order.length : insertAt, 0, key)
    }
  }

  /** Positions a row occupies inside each 場次 that played it. */
  const positionsByKey = new Map<string, Set<number>>()
  for (const show of ordered) {
    for (const item of itemsOf(show)) {
      const key = setlistRowKey(item)
      const positions = positionsByKey.get(key) ?? new Set<number>()
      positions.add(item.position)
      positionsByKey.set(key, positions)
    }
  }

  // Equal-length shows can move a song between slots (Tokyo 2019, 劣等上等).
  // Preserve each slot's own dates instead of assigning every appearance to its first slot.
  if (
    mergeable &&
    [...positionsByKey.values()].some((positions) => positions.size > 1) &&
    ordered.every((show) => itemsByShow.get(show.show_key)?.length === representative.item_count)
  ) {
    const slots = new Map<number, Map<string, ShowSetlistPrintItem>>()
    for (const show of ordered) {
      for (const item of itemsOf(show)) {
        const alternatives = slots.get(item.position) ?? new Map<string, ShowSetlistPrintItem>()
        const key = setlistRowKey(item)
        const existing = alternatives.get(key)
        alternatives.set(key, { item: existing?.item ?? item, shows: [...(existing?.shows ?? []), show] })
        slots.set(item.position, alternatives)
      }
    }
    return {
      mergeable,
      rows: [...slots].map(([position, alternatives]) => ({ position, items: [...alternatives.values()] })),
    }
  }

  /** Slot key of a row: one single position means the other rows at that position are substitutes. */
  const slotKeyOf = (key: string): string => {
    const positions = positionsByKey.get(key)
    return positions?.size === 1 ? `position:${[...positions][0]}` : `row:${key}`
  }

  // Keep the merged order but pull the alternatives of one slot together.
  const slotKeys: string[] = []
  const keysBySlot = new Map<string, string[]>()
  for (const key of order) {
    const slotKey = slotKeyOf(key)
    const keys = keysBySlot.get(slotKey)
    if (keys === undefined) {
      keysBySlot.set(slotKey, [key])
      slotKeys.push(slotKey)
      continue
    }
    keys.push(key)
  }

  /** Calendar order of the first 場次 that played a row, used to order the alternatives. */
  const firstShowOf = (key: string): string => {
    const show = showsByKey.get(key)?.[0]
    return `${show?.date ?? '9999'}:${showSlotOrder(show?.half)}`
  }

  const rows: ShowSetlistPrintRow[] = slotKeys.map((slotKey, index) => {
    const keys = [...(keysBySlot.get(slotKey) ?? [])].sort((left, right) =>
      firstShowOf(left).localeCompare(firstShowOf(right)),
    )
    return {
      position: index + 1,
      items: keys.flatMap((key) => {
        const item = itemByKey.get(key)
        return item === undefined ? [] : [{ item, shows: showsByKey.get(key) ?? [] }]
      }),
    }
  })

  return { rows, mergeable }
}

