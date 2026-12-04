/**
 * Text search over the public `/api/v1/performances.json` index, used by the chat
 * assistant's `find_performances` tool. The tool mirrors the API: the browser (or the
 * server) fetches the public index, and this module narrows it to the rows a question
 * is about, so the assistant can ask which 演出 the visitor means when several match.
 */

/** One row of the public performance index (only the fields search reads). */
export type PerformanceIndexRow = {
  id: number
  name: string
  nameJa?: string | null
  nameEn?: string | null
  nameZh?: string | null
  venue?: string | null
  venueEn?: string | null
  series?: { id?: number; name?: string; nameEn?: string | null; nameZh?: string | null } | null
  startDate?: string | null
  endDate?: string | null
  showCount?: number
  hasSetlist?: boolean
  url?: string | null
}

/** Question words that carry no searchable meaning in a setlist question. */
const QUESTION_NOISE = [
  '请问',
  '請問',
  '帮我',
  '幫我',
  '查一下',
  '查询',
  '查詢',
  '告诉我',
  '告訴我',
  '有哪些',
  '是什么',
  '是什麼',
  '什么',
  '什麼',
  '哪些',
  '怎么样',
  '怎麼樣',
  '歌单',
  '歌單',
  '曲目',
  'セトリ',
  'setlist',
  'set list',
  'song list',
  'tracklist',
  '演唱会',
  '演唱會',
  '公演',
  '场次',
  '場次',
  '场',
  '場',
  '的',
  '吗',
  '嗎',
  '呢',
  '是',
  '在',
]

/** Matches a CJK letter, used to split titles from their year or numbering. */
const CJK_CLASS = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}'

/** Inserts a boundary between CJK text and digits, so 「魔法未来2024东京」 becomes three tokens. */
const splitCjkAndDigits = (text: string): string => {
  return text
    .replace(new RegExp(`([${CJK_CLASS}])([a-z0-9])`, 'gu'), '$1 $2')
    .replace(new RegExp(`([a-z0-9])([${CJK_CLASS}])`, 'gu'), '$1 $2')
}

/** Splits free text into lowercase search tokens: latin words plus CJK runs. */
const rawTokens = (query: string): string[] => {
  let text = query.toLowerCase()
  for (const noise of QUESTION_NOISE) text = text.split(noise).join(' ')
  return splitCjkAndDigits(text)
    .split(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}a-z0-9]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
}

/** Keeps every token and adds CJK 2-grams, so 「东京场」 still matches 「东京」. */
export const performanceQueryTokens = (query: string): string[] => {
  const expanded = new Set<string>()
  for (const token of rawTokens(query)) {
    if (token.length >= 2) expanded.add(token)
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(token) && token.length > 2) {
      for (let index = 0; index + 2 <= token.length; index += 1) expanded.add(token.slice(index, index + 2))
    }
  }
  return [...expanded].filter((token) => token.length >= 2)
}

/** Lower-cased fields one performance row can match on. */
const searchableFields = (row: PerformanceIndexRow): { names: string[]; venues: string[]; series: string[]; dates: string[] } => {
  const lower = (value: string | null | undefined): string => (value ?? '').toLowerCase()
  return {
    names: [row.name, row.nameJa, row.nameEn, row.nameZh].map(lower),
    venues: [row.venue, row.venueEn].map(lower),
    series: [row.series?.name, row.series?.nameEn, row.series?.nameZh].map(lower),
    dates: [row.startDate, row.endDate].map(lower),
  }
}

/** Scores one row against tokens: 0 when any token is missing, higher is better. */
export const performanceMatchScore = (row: PerformanceIndexRow, tokens: string[]): number => {
  if (tokens.length === 0) return 0
  const fields = searchableFields(row)
  let score = 0
  for (const token of tokens) {
    if (fields.names.some((value) => value.includes(token))) {
      score += 3
      continue
    }
    if (fields.venues.some((value) => value.includes(token))) {
      score += 2
      continue
    }
    if (fields.series.some((value) => value.includes(token)) || fields.dates.some((value) => value.includes(token))) {
      score += 1
      continue
    }
    return 0
  }
  return score
}

/** Returns true when the text carries at least one token that matches no row at all. */
export const queryLooksCorrupted = (rows: PerformanceIndexRow[], query: string): boolean => {
  const tokens = performanceQueryTokens(query)
  if (tokens.length === 0) return true
  return tokens.some((token) => !rows.some((row) => performanceMatchScore(row, [token]) > 0))
}

/** Returns matching performances, best first, capped at `limit`. */
export const searchPerformances = (
  rows: PerformanceIndexRow[],
  query: string,
  limit = 6,
): PerformanceIndexRow[] => {
  const tokens = performanceQueryTokens(query)
  if (tokens.length === 0) return []

  // Tokens that match no row at all cannot discriminate: they are typos, literal escape
  // text such as `\u2014`, or characters the model mis-typed when retyping a title.
  // Dropping them keeps a long, slightly corrupted query from matching nothing.
  const meaningful = tokens.filter((token) => rows.some((row) => performanceMatchScore(row, [token]) > 0))
  if (meaningful.length === 0) return []

  // Every meaningful token must match. Garbage tokens were already dropped above, so this
  // stays strict about real words: leaving the city out must not match another city's row.
  const scored: Array<{ row: PerformanceIndexRow; score: number; start: string }> = []
  for (const row of rows) {
    let score = 0
    let matched = 0
    for (const token of meaningful) {
      const weight = performanceMatchScore(row, [token])
      if (weight === 0) continue
      matched += 1
      score += weight
    }
    if (matched === meaningful.length && score > 0) scored.push({ row, score, start: row.startDate ?? '' })
  }
  scored.sort((left, right) => right.score - left.score || right.start.localeCompare(left.start))
  return scored.slice(0, limit).map((entry) => entry.row)
}

/** Dates of one performance as `start` or `start – end`. */
export const performanceDateRange = (row: PerformanceIndexRow): string => {
  if (row.startDate === null || row.startDate === undefined) return ''
  if (row.endDate === null || row.endDate === undefined || row.endDate === row.startDate) return row.startDate
  return `${row.startDate} – ${row.endDate}`
}

/**
 * One-line label for a performance, carrying every title a visitor may recognize,
 * e.g. `魔法未来 2024 东京 / 初音ミク「マジカルミライ 2024」in TOKYO · 幕張メッセ · 2024-08-30 – 2024-09-01`.
 */
export const performanceLabel = (row: PerformanceIndexRow): string => {
  const titles = [row.nameZh, row.name, row.nameEn].filter(
    (title, index, list): title is string => typeof title === 'string' && title.trim() !== '' && list.indexOf(title) === index,
  )
  const parts = [titles.join(' / '), row.venue ?? '', performanceDateRange(row)].filter((part) => part !== '')
  return parts.join(' · ')
}

/**
 * Compact one-line label for a candidate list: the Chinese title plus dates only.
 *
 * The full label repeats the same tour name in three scripts plus the venue, which cost
 * ~150 tokens per candidate and pushed a setlist question's third-round prompt to 16k
 * tokens. A candidate list only needs enough to tell options apart, so this keeps the
 * localized title and the date range. `performanceLabel` stays for the single-match case,
 * where the assistant quotes the full name in its answer.
 */
export const performanceBrief = (row: PerformanceIndexRow): string => {
  const title = row.nameZh ?? row.name ?? row.nameEn ?? ''
  const dates = performanceDateRange(row)
  return dates === '' ? title : `${title} · ${dates}`
}
