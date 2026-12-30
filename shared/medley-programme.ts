/**
 * Canonical medley data.
 *
 * A medley in `data/performance-setlists.json` is a dedicated object
 * `{ "medleyNumber": "...", "name": "...", "songs": [...] }`. This module owns the one
 * shape the parser, the builder, and the pages agree on:
 *
 * - the printed programme slot, either a plain slot (`12`) or an encore slot (`E1`);
 * - the display name: the curated name when the source gives one, otherwise a generated
 *   label that never carries the wiki page title;
 * - the song list, in printed order.
 *
 * Keeping the rules here means the JSON is validated once, the derived rows carry the
 * same shape, and a page never has to guess whether a name came from the source.
 */

/** A medley's printed programme slot. */
export type MedleyProgrammeNumber = {
  /** The printed slot, e.g. 12 in the main programme and 1 in the first encore. */
  number: number
  /** Whether the slot belongs to an encore. */
  encore: boolean
}

/** Marker written into `medleys.note` when the name was generated instead of curated. */
export const GENERATED_MEDLEY_NOTE = 'generated'

/**
 * Parses a printed programme number such as `12` or `E1`.
 * Returns null when the text is not one, and only accepts the canonical spelling:
 * `e1` and `E01` are rejected so the JSON cannot drift into two spellings of one slot.
 */
export const parseMedleyProgrammeNumber = (text: string): MedleyProgrammeNumber | null => {
  const trimmed = text.trim()
  const match = /^E?([1-9]\d*)$/.exec(trimmed)
  if (match === null) return null
  const value = { number: Number(match[1]), encore: trimmed.startsWith('E') }
  return formatMedleyProgrammeNumber(value) === trimmed ? value : null
}

/** Renders a programme number in the canonical form: `12`, or `E1` for an encore. */
export const formatMedleyProgrammeNumber = (value: MedleyProgrammeNumber): string =>
  value.encore ? `E${value.number}` : String(value.number)

/**
 * Display name of a medley the source did not name.
 * The generated label stays short and never repeats the source page title, so the
 * setlist table shows one readable heading per medley group.
 */
export const generatedMedleyName = (number: string): string => `メドレー ${number}`

/** Whether a derived medley row carries a generated name instead of a curated one. */
export const isGeneratedMedley = (note: string | null): boolean => note === GENERATED_MEDLEY_NOTE
