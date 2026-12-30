/**
 * Encore segments in a setlist.
 *
 * Sources mark the encore in the note of the line that starts it, in the language of that
 * source: `安可`, `アンコール`, `Encore`, `first encore`, `双安可`, `Encore #2`, and so on.
 * The setlist layer reads that marker once and stores the segment on the row, so a page can
 * print the encore as a node in the programme instead of a remark on one line.
 */

/** The encore a line belongs to: 1 for the first encore, 2 for the second. */
export type EncoreSegment = 1 | 2

/** One recognised encore marker and the segment it names. */
type EncoreMarker = {
  /** The marker text as the sources write it. */
  marker: string
  /** The encore segment the marker names. */
  segment: EncoreSegment
}

/**
 * Recognised markers, longest first so a compound marker wins over its own prefix:
 * `ダブルアンコール` before `アンコール`, `Encore #2` before `Encore`.
 */
const ENCORE_MARKERS: readonly EncoreMarker[] = [
  { marker: 'ダブルアンコール', segment: 2 },
  { marker: '双安可', segment: 2 },
  { marker: 'Encore #2', segment: 2 },
  { marker: 'Encore #1', segment: 1 },
  { marker: 'second encore', segment: 2 },
  { marker: 'first encore', segment: 1 },
  { marker: 'アンコール', segment: 1 },
  { marker: '安可', segment: 1 },
  { marker: 'Encore', segment: 1 },
]

/** Separators a source may put between the encore marker and the rest of the note. */
const NOTE_SEPARATORS = /^[，,、・:：/／;；\s]+/u

/**
 * Splits the encore marker off a note.
 *
 * Returns the encore segment and the note without the marker. A note that names no encore
 * keeps its text and reports no segment; a marker followed by more text keeps that text,
 * so a remark such as `安可，首次披露` still shows the debut note.
 */
export const splitEncoreNote = (notes: string | null): { segment: EncoreSegment | null; note: string | null } => {
  if (notes === null) return { segment: null, note: null }
  const text = notes.trim()
  if (text === '') return { segment: null, note: null }
  for (const { marker, segment } of ENCORE_MARKERS) {
    if (text.length < marker.length) continue
    if (text.slice(0, marker.length).toLowerCase() !== marker.toLowerCase()) continue
    const rest = text.slice(marker.length).replace(NOTE_SEPARATORS, '').trim()
    return { segment, note: rest === '' ? null : rest }
  }
  return { segment: null, note: text }
}
