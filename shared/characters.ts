import type { SongVocalistCredit, SongVocalistRole } from './types.ts'

/** One vocalist credit from a VocaDB song `artists` array. */
export type ArtistCredit = {
  name?: string
  categories?: string
  roles?: string
  /** VocaDB support / guest credit; stored as `harmony` and shown specially in the UI. */
  isSupport?: boolean
  artist?: { name?: string }
}

/** A base character and the rules that fold voicebank names into it. */
export type CharacterRule = {
  name: string
  patterns: RegExp[]
  /** Image (応援) colour as `#rrggbb`, or null when the config does not list one. */
  color: string | null
}

/** Matched base names, in config order, and vocalist tokens that matched nothing. */
export type CharacterAssignment = {
  characters: string[]
  unmatched: string[]
}

/** Base character with its lead / 和声 role for chip display. */
export type SongCharacterItem = {
  name: string
  role: SongVocalistRole
}

/** Credits used to name the characters on one song. Collected credits win in the order they are available. */
export type CharacterSource = {
  /** Already-resolved vocalist names (usually lead-only for stats), e.g. lead names from `SongRow.vocalists`. */
  vocalists?: readonly string[] | null
  artistString?: string | null
  artists?: readonly ArtistCredit[] | null
}

const FEAT = /feat\./i

/** Escapes a literal alias so it can be used as a prefix pattern. */
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Compiles `data/characters.json`.
 * Each key is the display name. `patterns` are regular expressions, and each alias matches that text or the same text plus a voicebank suffix.
 * `color` is optional; when present it must be `#rrggbb` and is used for the character chips.
 * Throws when an entry has no rules, a pattern does not compile, or a colour is malformed.
 */
export const parseCharacterConfig = (value: unknown): CharacterRule[] => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Character config must be an object')
  const rules: CharacterRule[] = []
  for (const [name, entry] of Object.entries(value)) {
    if (!name.trim()) throw new Error('Character name is empty')
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`Character ${name} is not an object`)
    const record = entry as { patterns?: unknown; aliases?: unknown; color?: unknown }
    const sources: { source: string; flags: string }[] = []
    if (record.patterns !== undefined) {
      if (!Array.isArray(record.patterns)) throw new Error(`Character ${name} patterns must be an array`)
      for (const pattern of record.patterns) {
        if (typeof pattern !== 'string' || pattern.trim() === '') throw new Error(`Character ${name} has an empty pattern`)
        sources.push({ source: pattern, flags: '' })
      }
    }
    if (record.aliases !== undefined) {
      if (!Array.isArray(record.aliases)) throw new Error(`Character ${name} aliases must be an array`)
      for (const alias of record.aliases) {
        if (typeof alias !== 'string' || alias.trim() === '') throw new Error(`Character ${name} has an empty alias`)
        sources.push({ source: `^${escapeRegExp(alias)}(?:\\s|$)`, flags: 'i' })
      }
    }
    if (sources.length === 0) throw new Error(`Character ${name} has no patterns or aliases`)
    const patterns = sources.map((source) => {
      try {
        return new RegExp(source.source, source.flags)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`Character ${name} pattern failed: ${message}`)
      }
    })
    if (record.color !== undefined && (typeof record.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(record.color))) {
      throw new Error(`Character ${name} color must be #rrggbb`)
    }
    rules.push({ name, patterns, color: typeof record.color === 'string' ? record.color.toLowerCase() : null })
  }
  return rules
}

/**
 * Names whose categories or roles include Vocalist, excluding VocaDB support credits.
 * Used when assigning 演出角色 for stats/filters; support singers stay out of the lead cast.
 * Returns null when the array is missing or contains no lead vocalist, so the caller can use `artist_string`.
 */
export const vocalistNames = (artists: readonly ArtistCredit[] | null | undefined): string[] | null => {
  if (!artists || artists.length === 0) return null
  const names: string[] = []
  for (const credit of artists) {
    if (credit.isSupport) continue
    const label = `${credit.categories ?? ''} ${credit.roles ?? ''}`
    if (!/\bVocalist\b/i.test(label)) continue
    const name = (credit.name || credit.artist?.name || '').trim()
    if (name) names.push(name)
  }
  return names.length === 0 ? null : names
}

/**
 * Structured vocalist credits from a VocaDB artists payload.
 * Support credits (`isSupport`) become `harmony`; everyone else with a Vocalist role is `lead`.
 * Returns null when nothing qualifies, so the caller can fall back to `artist_string`.
 */
export const vocalistCredits = (artists: readonly ArtistCredit[] | null | undefined): SongVocalistCredit[] | null => {
  if (!artists || artists.length === 0) return null
  const rows: SongVocalistCredit[] = []
  const seen = new Set<string>()
  for (const credit of artists) {
    const label = `${credit.categories ?? ''} ${credit.roles ?? ''}`
    if (!/\bVocalist\b/i.test(label)) continue
    const name = (credit.name || credit.artist?.name || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    rows.push({ name, role: credit.isSupport ? 'harmony' : 'lead' })
  }
  return rows.length === 0 ? null : rows
}

/** Lead vocalist names from collected credits, for stats and character filters. */
export const leadVocalistNames = (vocalists: readonly SongVocalistCredit[] | null | undefined): string[] =>
  (vocalists ?? []).filter((credit) => credit.role === 'lead').map((credit) => credit.name)

/** Harmony (和声) vocalist names from collected credits. */
export const harmonyVocalistNames = (vocalists: readonly SongVocalistCredit[] | null | undefined): string[] =>
  (vocalists ?? []).filter((credit) => credit.role === 'harmony').map((credit) => credit.name)

/**
 * Vocalist tokens after the first `feat.` in an artist string.
 * Producers before that marker are ignored. Commas split multiple vocalists.
 */
export const vocalistsAfterFeat = (artistString: string | null | undefined): string[] => {
  if (!artistString) return []
  const match = FEAT.exec(artistString)
  if (!match) return []
  return artistString
    .slice(match.index + match[0].length)
    .split(/[,、]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

/**
 * Maps one song's vocalists onto base character names.
 * Collected vocalist names replace the `feat.` fallback, which in turn follows structured credits.
 * Unmatched tokens are returned as written.
 */
export const assignCharacters = (rules: readonly CharacterRule[], source: CharacterSource): CharacterAssignment => {
  const collected = source.vocalists?.filter((name) => name.trim() !== '') ?? []
  const tokens = collected.length > 0 ? collected : vocalistNames(source.artists) ?? vocalistsAfterFeat(source.artistString)
  const matched = new Set<string>()
  const unmatched: string[] = []
  for (const token of tokens) {
    const rule = rules.find((entry) => entry.patterns.some((pattern) => pattern.test(token)))
    if (!rule) {
      if (!unmatched.includes(token)) unmatched.push(token)
      continue
    }
    matched.add(rule.name)
  }
  return {
    characters: rules.map((rule) => rule.name).filter((name) => matched.has(name)),
    unmatched,
  }
}

/**
 * Base characters for display chips, with lead / 和声 roles preserved.
 * Lead names come first in config order; harmony names follow, skipping anyone already listed as lead.
 * Falls back to `artist_string` as all-lead when the song has no structured vocalist rows.
 */
export const assignCharacterItems = (
  rules: readonly CharacterRule[],
  source: {
    vocalists?: readonly SongVocalistCredit[] | null
    artistString?: string | null
  },
): SongCharacterItem[] => {
  const vocalists = source.vocalists?.filter((credit) => credit.name.trim() !== '') ?? []
  if (vocalists.length === 0) {
    return assignCharacters(rules, { artistString: source.artistString }).characters.map((name) => ({
      name,
      role: 'lead' as const,
    }))
  }
  const leadNames = leadVocalistNames(vocalists)
  const harmonyNames = harmonyVocalistNames(vocalists)
  const leadSet = new Set(assignCharacters(rules, { vocalists: leadNames }).characters)
  const harmonySet = new Set(assignCharacters(rules, { vocalists: harmonyNames }).characters)
  const items: SongCharacterItem[] = []
  for (const rule of rules) {
    if (leadSet.has(rule.name)) items.push({ name: rule.name, role: 'lead' })
  }
  for (const rule of rules) {
    if (harmonySet.has(rule.name) && !leadSet.has(rule.name)) items.push({ name: rule.name, role: 'harmony' })
  }
  return items
}
