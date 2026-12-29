import { LOCALES, type Locale } from './i18n/locale.ts'
import { splitNote } from './rotation.ts'

/** Stored remark text to the translations that exist for it. A missing locale is not a blank. */
export type SetlistRemarkFile = Record<string, Partial<Record<Locale, string>>>

/**
 * Locales tried before the stored remark, in order.
 * Traditional Chinese can use the Simplified row. Japanese, English, and Korean do not borrow
 * another language's translation; a missing row keeps the stored text.
 */
const FALLBACK: Record<Locale, readonly Locale[]> = {
  zh: ['zh'],
  'zh-Hant': ['zh-Hant', 'zh'],
  ja: ['ja'],
  en: ['en'],
  ko: ['ko'],
}

/**
 * Validates the remark translation file.
 * Throws when the value is not an object, a key is blank, a locale is unknown, or a translation is blank.
 */
export const parseSetlistRemarks = (value: unknown): SetlistRemarkFile => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Setlist remark file must be an object')
  }
  const file: SetlistRemarkFile = {}
  for (const [source, row] of Object.entries(value)) {
    if (source.trim() === '') throw new Error('Setlist remark key is empty')
    file[source] = parseRow(source, row)
  }
  return file
}

/**
 * Reads one remark's translations.
 * An unknown locale or a blank string is a mistake; a missing locale is left out.
 */
const parseRow = (source: string, row: unknown): Partial<Record<Locale, string>> => {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error(`Setlist remark ${source} is not an object`)
  }
  const parsed: Partial<Record<Locale, string>> = {}
  for (const [locale, text] of Object.entries(row)) {
    if (!LOCALES.includes(locale as Locale)) throw new Error(`Setlist remark ${source} has an unknown locale ${locale}`)
    if (typeof text !== 'string' || text.trim() === '') throw new Error(`Setlist remark ${source} ${locale} text is empty`)
    parsed[locale as Locale] = text.trim()
  }
  return parsed
}

/**
 * Remark text for `locale`.
 * Uses that language's row, then the language's fallback chain, then the stored text.
 * A remark with no row is the stored text in every language.
 */
export const localizeSetlistRemark = (file: SetlistRemarkFile, source: string, locale: Locale): string => {
  const row = file[source]
  if (row === undefined) return source
  for (const candidate of FALLBACK[locale]) {
    const text = row[candidate]
    if (text !== undefined && text !== '') return text
  }
  return source
}

/**
 * Normalizes a localized remark or show-scope label for display and comparison.
 * Drops a leading `仅` / `僅` (with surrounding spaces), drops medley words such as `串烧` /
 * `組曲` / `メドレー` and their redundant wrapping punctuation, then trims leftover separators.
 * Returns an empty string when the fragment only said “this is a medley”.
 */
export const normalizeSetlistRemark = (text: string): string => {
  let normalized = text.trim().replace(/^[仅僅]\s*/u, '')
  normalized = normalized
    .replace(/^[（(]\s*(?:串烧|串燒|组曲|組曲|メドレー)\s*[）)]/u, '')
    .replace(/[（(]\s*(?:串烧|串燒|组曲|組曲|メドレー)\s*[）)]/gu, '')
    .replace(/^\s*(?:串烧|串燒|组曲|組曲|メドレー)\s*[：:]\s*/u, '')
    .replace(/(?:串烧|串燒|组曲|組曲|メドレー)/gu, '')
  return normalized.replace(/^[：:、・·\s]+|[：:、・·\s]+$/gu, '').trim()
}

/**
 * Splits one stored setlist remark into medley descriptors and ordinary remark fragments.
 * Handles the 2019 baseline shapes (`メドレー`, `メドレー：...`, `メドレー（...）`), removes the bare
 * marker from the remark list, and keeps specific medley titles as the group label candidate.
 * Any other fragment (e.g. `歌唱未確認`, `アンコール`, `合唱団（コーラス）`) stays ordinary.
 */
export const splitMedleyRemark = (notes: string | null): {
  /** Bare marker fragments that only say “this is a medley”. */
  marker: boolean
  /** Specific medley titles, e.g. `メドレー：巡音ルカメドレー` or `メドレー（圣诞歌曲）`. */
  titles: string[]
  /** Ordinary remark fragments kept for the 备注 column. */
  details: string[]
} => {
  if (notes === null || notes.trim() === '') return { marker: false, titles: [], details: [] }
  let marker = false
  const titles: string[] = []
  const details: string[] = []
  for (const segment of splitNote(notes)) {
    if (segment === 'メドレー') {
      marker = true
      continue
    }
    if (segment.startsWith('メドレー：') || segment.startsWith('メドレー（')) {
      titles.push(segment)
      continue
    }
    details.push(segment)
  }
  return { marker, titles, details }
}

/** Print shared details once. Keep show labels for exceptions and partial appearances. */
export const setlistRemarkLines = (
  credits: { scope: string, details: string[] }[],
  coversAllShows: boolean,
): string[] => {
  const common = coversAllShows && credits.length > 1
    ? credits[0]!.details.filter((detail) => credits.every(({ details }) => details.includes(detail)))
    : []
  const lines = common.length ? [common.join('、')] : []
  for (const { scope, details } of credits) {
    const remaining = details.filter((detail) => !common.includes(detail))
    if (coversAllShows && credits.length > 1 && !remaining.length) continue
    const line = [scope, remaining.join('、')].filter(Boolean).join(' · ')
    if (line) lines.push(line)
  }
  return lines.length ? lines : ['—']
}
