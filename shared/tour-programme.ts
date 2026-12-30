/**
 * Tour-level programme: one setlist skeleton with slot alternatives and curated
 * appearance rules (`when_display` / `when_show_keys`).
 */
import { showSlotOrder } from './event-schedule.ts'
import { splitEncoreNote } from './setlist-encore.ts'
import type { ShowSetlistPrintItem, ShowSetlistPrintRow } from './performance-setlist-query.ts'
import type {
  Catalog,
  PerformanceShowSetlistItemRow,
  PerformanceShowSetlistRow,
  TourSetlistAltRow,
  TourSetlistRow,
  TourShowRow,
} from './types.ts'

/** One curated alternative inside a programme slot (JSON / in-memory). */
export type TourProgrammeAlt = {
  songId: number | null
  medleyId: number | null
  whenDisplay: string | null
  whenShowKeys: readonly string[]
  notes: string | null
}

/** One ordered slot of a tour programme. */
export type TourProgrammeSlot = {
  position: number
  alts: readonly TourProgrammeAlt[]
}

/** One 场次 listed on a tour programme. */
export type TourProgrammeShow = {
  showKey: string
  performanceId: number
  date: string | null
  half: 'morning' | 'day' | 'night' | null
  shortName: string
}

/** Parsed tour programme ready for resolve / print. */
export type TourProgramme = {
  tourId: string
  sourceUrl: string | null
  accessedAt: string | null
  confidence: string
  note: string | null
  shows: readonly TourProgrammeShow[]
  slots: readonly TourProgrammeSlot[]
}

/**
 * Parses `when_show_keys` JSON from a catalog row into show_key strings.
 * Invalid JSON yields an empty list (treat as “all shows”).
 */
export const parseWhenShowKeys = (raw: string): string[] => {
  try {
    const value = JSON.parse(raw) as unknown
    if (!Array.isArray(value)) return []
    return value.filter((entry): entry is string => typeof entry === 'string')
  } catch {
    return []
  }
}

/**
 * Builds a `TourProgramme` from catalog rows for one tour id.
 * Returns null when the catalog has no `tour_setlists` row for that id.
 */
export const tourProgrammeOf = (catalog: Catalog, tourId: string): TourProgramme | null => {
  const header = catalog.tourSetlists.find((row) => row.tour_id === tourId)
  if (header === undefined) return null
  const shows = catalog.tourShows
    .filter((row) => row.tour_id === tourId)
    .map(
      (row): TourProgrammeShow => ({
        showKey: row.show_key,
        performanceId: row.performance_id,
        date: row.date,
        half: row.half,
        shortName: row.short_name,
      }),
    )
  const altsByPosition = new Map<number, TourSetlistAltRow[]>()
  for (const row of catalog.tourSetlistAlts) {
    if (row.tour_id !== tourId) continue
    const bucket = altsByPosition.get(row.position) ?? []
    bucket.push(row)
    altsByPosition.set(row.position, bucket)
  }
  const slots: TourProgrammeSlot[] = [...altsByPosition.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([position, rows]) => ({
      position,
      alts: [...rows]
        .sort((left, right) => left.alt_index - right.alt_index)
        .map(
          (row): TourProgrammeAlt => ({
            songId: row.song_id,
            medleyId: row.medley_id,
            whenDisplay: row.when_display,
            whenShowKeys: parseWhenShowKeys(row.when_show_keys),
            notes: row.notes,
          }),
        ),
    }))
  return {
    tourId: header.tour_id,
    sourceUrl: header.source_url,
    accessedAt: header.accessed_at,
    confidence: header.confidence,
    note: header.note,
    shows,
    slots,
  }
}

/**
 * Picks the alt that applies to one show at a slot.
 * Empty `whenShowKeys` matches every show; otherwise the show_key must be listed.
 * Prefer the matching non-default alt; fall back to alt_index 0.
 */
export const resolveSlotAlt = (
  slot: TourProgrammeSlot,
  showKey: string,
): TourProgrammeAlt | null => {
  const matching = slot.alts.filter(
    (alt) => alt.whenShowKeys.length === 0 || alt.whenShowKeys.includes(showKey),
  )
  if (matching.length === 0) return slot.alts[0] ?? null
  if (matching.length === 1) return matching[0] ?? null
  const scoped = matching.find((alt) => alt.whenShowKeys.includes(showKey))
  return scoped ?? matching[0] ?? null
}

/**
 * Materializes one 场次 setlist from a tour programme.
 * Throws when a replacement slot has zero or more than one scoped match for the show.
 */
export const resolveShowItems = (
  programme: TourProgramme,
  showKey: string,
): PerformanceShowSetlistItemRow[] => {
  const show = programme.shows.find((entry) => entry.showKey === showKey)
  if (show === undefined) {
    throw new Error(`tour programme ${programme.tourId}: unknown show_key ${showKey}`)
  }
  return programme.slots.map((slot) => {
    const scoped = slot.alts.filter((alt) => alt.whenShowKeys.includes(showKey))
    const universal = slot.alts.filter((alt) => alt.whenShowKeys.length === 0)
    if (slot.alts.length > 1 && scoped.length !== 1) {
      throw new Error(
        `tour programme ${programme.tourId} position ${slot.position}: ` +
          `expected 1 alt for ${showKey}, got ${scoped.length}`,
      )
    }
    const alt = scoped[0] ?? universal[0] ?? slot.alts[0]
    if (alt === undefined) {
      throw new Error(`tour programme ${programme.tourId} position ${slot.position}: empty slot`)
    }
    const { segment, note } = splitEncoreNote(alt.notes)
    return {
      performance_id: show.performanceId,
      show_key: showKey,
      position: slot.position,
      source_position: slot.position,
      song_id: alt.songId,
      medley_id: alt.medleyId,
      evidence: 'wiki' as const,
      notes: note,
      encore: segment ?? 0,
    }
  })
}

/**
 * Builds merged print rows for a tour programme: every alt is a sub-row;
 * `whenDisplay` is attached so the table does not join notes from show choices.
 */
export const programmePrintRows = (programme: TourProgramme): ShowSetlistPrintRow[] => {
  const showByKey = new Map(programme.shows.map((show) => [show.showKey, show]))
  return programme.slots.map((slot) => {
    const items: ShowSetlistPrintItem[] = slot.alts.map((alt) => {
      const keys = alt.whenShowKeys.length > 0 ? alt.whenShowKeys : programme.shows.map((s) => s.showKey)
      const shows: PerformanceShowSetlistRow[] = keys.flatMap((key) => {
        const show = showByKey.get(key)
        if (show === undefined) return []
        return [
          {
            performance_id: show.performanceId,
            show_key: show.showKey,
            date: show.date,
            half: show.half,
            item_count: programme.slots.length,
            omitted_count: 0,
            uncertain: 0,
            reasons: '[]',
          },
        ]
      })
      const { segment, note } = splitEncoreNote(alt.notes)
      const item: PerformanceShowSetlistItemRow = {
        performance_id: shows[0]?.performance_id ?? programme.shows[0]?.performanceId ?? 0,
        show_key: shows[0]?.show_key ?? '',
        position: slot.position,
        source_position: slot.position,
        song_id: alt.songId,
        medley_id: alt.medleyId,
        evidence: 'wiki',
        notes: note,
        encore: segment ?? 0,
      }
      return { item, shows, whenDisplay: alt.whenDisplay }
    })
    return { position: slot.position, items }
  })
}

/** Synthetic show rows for a programme (calendar order), for table helpers that need `shows`. */
export const programmeShowRows = (programme: TourProgramme): PerformanceShowSetlistRow[] =>
  [...programme.shows]
    .sort(
      (left, right) =>
        (left.date ?? '').localeCompare(right.date ?? '') || showSlotOrder(left.half) - showSlotOrder(right.half),
    )
    .map((show) => ({
      performance_id: show.performanceId,
      show_key: show.showKey,
      date: show.date,
      half: show.half,
      item_count: programme.slots.length,
      omitted_count: 0,
      uncertain: 0,
      reasons: '[]',
    }))

/** Looks up the tour programme that lists a given performance id, if any. */
export const tourProgrammeForPerformance = (
  catalog: Catalog,
  performanceId: number,
): TourProgramme | null => {
  const show = catalog.tourShows.find((row) => row.performance_id === performanceId)
  if (show === undefined) return null
  return tourProgrammeOf(catalog, show.tour_id)
}

/** Re-exports row types used by derive / loaders. */
export type { TourSetlistAltRow, TourSetlistRow, TourShowRow }
