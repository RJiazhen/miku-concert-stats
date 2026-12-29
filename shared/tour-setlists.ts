/**
 * Tour detail setlist grouping: one shared table when stops share a programme;
 * city-named tabs only when programmes differ.
 * A curated tour programme (`tour_setlists`) forces a single group for every stop.
 */
import { derivedItemsByShow, setlistRowKey, type ShowSetlistPrintItem, type ShowSetlistPrintRow } from './performance-setlist-query.ts'
import { tourProgrammeOf } from './tour-programme.ts'
import type { Catalog, PerformanceRow, PerformanceShowSetlistItemRow, PerformanceShowSetlistRow } from './types.ts'

/** One track of one show placed at its reviewed programme base slot. */
type ReviewedTrack = {
  item: PerformanceShowSetlistItemRow
  show: PerformanceShowSetlistRow
  base: string
  part: number
}

/**
 * Signature of one show's medley sequence at a base slot, to tell shared from show-specific medleys.
 * Singers are ignored: a choir substitution on the same medley parts stays an alternative at the
 * real part number, while a different medley or a different part count keeps separate shows apart.
 */
const medleySignatureOf = (tracks: readonly ReviewedTrack[]): string =>
  tracks.map(({ item, part }) => JSON.stringify([
    part,
    item.song_id,
    item.notes,
    item.performed_title,
  ])).join('|')

/**
 * Align expanded tracks by programme slot and part, retaining each show's actual running order.
 * A medley slot whose sequence differs between shows prints each show's complete medley in turn
 * instead of interleaving alternatives part by part; shared medleys keep merged alternatives.
 */
export const reviewedProgrammeRows = (
  catalog: Catalog,
  shows: readonly PerformanceShowSetlistRow[],
  label: (show: PerformanceShowSetlistRow) => string,
  exclusiveLabel?: (played: PerformanceShowSetlistRow[]) => string,
): ShowSetlistPrintRow[] => {
  const entriesByShow: ReviewedTrack[][] = shows.map((show) => {
    const tracks = derivedItemsByShow(catalog, show.performance_id).get(show.show_key) ?? []
    let programme = 0
    return tracks.map((item) => {
      // A one-song slot and a three-part medley both advance the programme once.
      const part = item.medleyPart?.position ?? 1
      if (part === 1) programme++
      return { item, show, base: String(item.source_position ?? programme), part }
    })
  })
  const order = new Intl.Collator('en', { numeric: true })
  const bases = [...new Set(entriesByShow.flatMap((entries) => entries.map((entry) => entry.base)))]
    .sort((left, right) => order.compare(left, right))
  const rows: ShowSetlistPrintRow[] = []
  let position = 0
  for (const base of bases) {
    const atBase = entriesByShow.map((entries) => entries.filter((entry) => entry.base === base))
    const allEntries = atBase.flat()
    if (allEntries.length === 0) continue
    const allMedley = allEntries.every((entry) => entry.item.medleyPart !== undefined)
    const signatures = new Set(atBase.filter((entries) => entries.length > 0).map(medleySignatureOf))
    if (allMedley && signatures.size > 1 && atBase.every((entries) => entries.length > 0)) {
      // Show-specific medley: finish one show's whole medley, then print the next show's.
      for (const [showIndex, entries] of atBase.entries()) {
        const show = shows[showIndex]!
        for (const entry of [...entries].sort((left, right) => left.part - right.part)) {
          rows.push({
            position: ++position,
            items: [{
              item: entry.item,
              shows: [show],
              whenDisplay: shows.length > 1 ? label(show) : null,
            }],
          })
        }
      }
      continue
    }
    const byPart = new Map<number, Map<string, ShowSetlistPrintItem>>()
    for (const entries of atBase) {
      for (const entry of entries) {
        const variants = byPart.get(entry.part) ?? new Map<string, ShowSetlistPrintItem>()
        const key = JSON.stringify([setlistRowKey(entry.item), entry.item.notes, entry.item.performed_title])
        const existing = variants.get(key)
        variants.set(key, { item: existing?.item ?? entry.item, shows: [...(existing?.shows ?? []), entry.show] })
        byPart.set(entry.part, variants)
      }
    }
    for (const part of [...byPart.keys()].sort((left, right) => left - right)) {
      const entries = [...byPart.get(part)!.values()]
      // A replacement still fills this position. Only an absent part makes the slot exclusive.
      const partial = entries.reduce((count, entry) => count + (entry.shows?.length ?? 0), 0) < shows.length
      rows.push({
        position: ++position,
        items: entries.map((entry) => {
          const played = entry.shows ?? []
          const scope = partial && exclusiveLabel ? exclusiveLabel(played) : played.map(label).join(' / ')
          return { ...entry, whenDisplay: played.length === shows.length ? null : scope }
        }),
      })
    }
  }
  return rows
}

/** One stop candidate for tour setlist grouping / tabs. */
export type TourSetlistStopInput = {
  performanceId: number
  /** Localized city label shown on the tab (already disambiguation-ready base). */
  cityLabel: string
  /** Concert start date `YYYY-MM-DD`, used when two stops share a city name. */
  startDate: string | null
  hasSetlist: boolean
  halfLabel?: (half: PerformanceShowSetlistRow['half']) => string
}

/** One Nuxt UI tab item for a distinct programme group. */
export type TourSetlistTab = {
  /** Stable tab value (programme fingerprint). */
  value: string
  label: string
  /** Performance id used to render `ShowSetlistSection`. */
  performanceId: number
  /** Every stop that shares this programme. */
  performanceIds: readonly number[]
}

/** One group of tour stops that share an identical derived programme. */
export type TourSetlistGroup = {
  fingerprint: string
  showKeys?: readonly string[]
  representativeId: number
  performanceIds: readonly number[]
  cityLabels: readonly string[]
  label: string
}

/* Exclude withdrawn stops even when an earlier import supplied a planned setlist. */
const cancelled = (catalog: Catalog, id: number): boolean =>
  catalog.performanceStatus?.some((row) => row.performance_id === id && row.status === 'cancelled') ?? false

/** Compact `M/D` from an ISO date, or null when the date is missing. */
const shortDateLabel = (startDate: string | null): string | null => {
  if (startDate === null || startDate.length < 10) return null
  const month = Number(startDate.slice(5, 7))
  const day = Number(startDate.slice(8, 10))
  if (!Number.isFinite(month) || !Number.isFinite(day)) return null
  return `${month}/${day}`
}

/**
 * Stable fingerprint of one 演出's derived programme.
 * Identical song/medley sequences across 场次 collapse to one sequence so a
 * day+night stop matches a night-only stop with the same songs. Returns null
 * when the catalog has no derived 场次 rows.
 */
export const fingerprintPerformanceSetlist = (
  catalog: Catalog,
  performanceId: number,
): string | null => {
  const byShow = derivedItemsByShow(catalog, performanceId)
  if (byShow.size === 0) return null
  const sequences = [...byShow.values()].map((items) => items.map(setlistRowKey).join(','))
  const unique = [...new Set(sequences)].sort()
  if (unique.length === 1 && unique[0] === '') return null
  return unique.join('||')
}

/** City tab label with an optional date suffix when the same city appears twice. */
const cityTabLabel = (
  stop: TourSetlistStopInput,
  cityCounts: ReadonlyMap<string, number>,
): string => {
  const needsDate = (cityCounts.get(stop.cityLabel) ?? 0) > 1
  const datePart = needsDate ? shortDateLabel(stop.startDate) : null
  return datePart !== null ? `${stop.cityLabel} ${datePart}` : stop.cityLabel
}

/**
 * Groups setlist-bearing tour stops by programme fingerprint.
 * Stops without a derived fingerprint are omitted.
 */
export const groupTourSetlists = (
  catalog: Catalog,
  stops: readonly TourSetlistStopInput[],
): TourSetlistGroup[] => {
  const eligible = stops.filter((stop) => stop.hasSetlist && !cancelled(catalog, stop.performanceId))
  const cityCounts = new Map<string, number>()
  for (const stop of eligible) cityCounts.set(stop.cityLabel, (cityCounts.get(stop.cityLabel) ?? 0) + 1)

  const groups = new Map<string, TourSetlistGroup>()
  for (const stop of eligible) {
    const id = stop.performanceId
    const rows = catalog.performanceShowSetlists?.filter((row) => row.performance_id === id) ?? []
    const bound = rows.filter((row) => row.programme_id && row.item_count > 0)
    if (rows.length && !rows.some((row) => row.item_count > 0)) continue
    // Legacy imports only have resolved sequences. Never infer membership for a bound show.
    const keys = bound.length
      ? new Set(bound.map((row) => `programme:${row.programme_id}`))
      : new Set([fingerprintPerformanceSetlist(catalog, id)])
    for (const fingerprint of keys) {
      if (fingerprint === null) continue
      const matching = bound.filter((row) => `programme:${row.programme_id}` === fingerprint)
      const existing = groups.get(fingerprint)
      const cityLabels = [...(existing?.cityLabels ?? []), cityTabLabel(stop, cityCounts)]
      const labels = [...(existing?.label ? [existing.label] : []), keys.size > 1
        ? matching.map((row) => [stop.cityLabel, shortDateLabel(row.date), stop.halfLabel?.(row.half) ?? row.half].filter(Boolean).join(' ')).join(' / ')
        : cityTabLabel(stop, cityCounts)]
      groups.set(fingerprint, {
        fingerprint,
        ...(matching.length ? { showKeys: [...(existing?.showKeys ?? []), ...matching.map((row) => row.show_key)] } : {}),
        representativeId: existing?.representativeId ?? id,
        performanceIds: [...(existing?.performanceIds ?? []), id],
        cityLabels,
        label: labels.join(' / '),
      })
    }
  }
  return [...groups.values()]
}

/**
 * Builds setlist tabs from programme groups.
 * `useTabs` is true only when two or more distinct programmes exist.
 * When every stop shares one programme, returns a single tab and `useTabs: false`.
 * When `tourId` has a curated tour programme, collapses every setlist stop into one group.
 */
export const buildTourSetlistTabs = (
  catalog: Catalog,
  stops: readonly TourSetlistStopInput[],
  tourId?: string,
): { groups: TourSetlistGroup[]; tabs: TourSetlistTab[]; useTabs: boolean } => {
  const programme = tourId === undefined ? null : tourProgrammeOf(catalog, tourId)
  if (programme) {
    const members = new Set(programme.shows.map((show) => show.performanceId))
    const withSetlist = stops.filter((stop) => stop.hasSetlist && members.has(stop.performanceId) && !cancelled(catalog, stop.performanceId))
    const cityCounts = new Map<string, number>()
    for (const stop of withSetlist) {
      cityCounts.set(stop.cityLabel, (cityCounts.get(stop.cityLabel) ?? 0) + 1)
    }
    const labels = withSetlist.map((stop) => cityTabLabel(stop, cityCounts))
    const performanceIds = withSetlist.map((stop) => stop.performanceId)
    const representativeId = performanceIds[0]
    if (representativeId === undefined) {
      return { groups: [], tabs: [], useTabs: false }
    }
    const group: TourSetlistGroup = {
      fingerprint: `tour-programme:${tourId}`,
      representativeId,
      performanceIds,
      cityLabels: labels,
      label: labels.join(' / '),
    }
    return {
      groups: [group],
      tabs: [
        {
          value: group.fingerprint,
          label: group.label,
          performanceId: representativeId,
          performanceIds,
        },
      ],
      useTabs: false,
    }
  }
  const groups = groupTourSetlists(catalog, stops)
  const tabs: TourSetlistTab[] = groups.map((group) => ({
    value: group.fingerprint,
    label: group.label,
    performanceId: group.representativeId,
    performanceIds: group.performanceIds,
  }))
  return { groups, tabs, useTabs: tabs.length >= 2 }
}

/** Finds the programme group that contains a performance id. */
export const tourSetlistGroupForPerformance = (
  groups: readonly TourSetlistGroup[],
  performanceId: number,
): TourSetlistGroup | null =>
  groups.find((group) => group.performanceIds.includes(performanceId)) ?? null

/** Chronological order for tour stops: start date, then performance id. */
export const compareTourStops = (left: PerformanceRow, right: PerformanceRow): number =>
  (left.start_date ?? '').localeCompare(right.start_date ?? '') || left.id - right.id
