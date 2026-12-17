import type { TimelineAsset } from './timeline-api.ts'

/** Resolves a model-supplied series name or catalog ID and collects distinct live songs for one year. */
const collectSongs = (asset: TimelineAsset, series: unknown, year: unknown) => {
  if (typeof series !== 'string' && typeof series !== 'number') return null
  if (!/^20\d{2}$/.test(String(year))) return null
  /** Ignore spacing and case in catalog labels. */
  const normalize = (name: string) => name.replace(/\s/g, '').toLowerCase()
  const label = normalize(String(series))
  const matches = asset.series.filter((row) =>
    [String(row.id), row.nameZh, row.nameEn, row.name].some((name) => normalize(name) === label),
  )
  const match = matches[0]
  if (!match || matches.length !== 1) return null
  const ids = new Set<number>()
  let shows = 0
  let recorded = 0
  for (const row of asset.performances) {
    if (row.seriesId !== match.id || row.role !== 'show' || !row.startDate?.startsWith(String(year))) continue
    for (const show of row.shows) {
      shows++
      if (show.songs.length) recorded++
      for (const id of show.songs) ids.add(id)
    }
  }
  return { ids, coverage: { series: match.name, year, shows, recorded } }
}

/** Gives the model shared song data, distinguishing unknown scopes and missing setlists from zero overlap. */
export const compareSetlists = (args: Record<string, unknown>, asset: TimelineAsset) => {
  const left = collectSongs(asset, args.seriesA, args.yearA)
  const right = collectSongs(asset, args.seriesB, args.yearB)
  if (!left || !right) {
    // Some models corrupt CJK arguments. Supply IDs for a retry without inferring user intent.
    const options = asset.series.flatMap(({ id, nameZh, nameEn }) => {
      const years = [...new Set([args.yearA, args.yearB].map(String))].filter((year) =>
        asset.performances.some((row) => row.seriesId === id && row.role === 'show' && row.startDate?.startsWith(year)),
      )
      return years.length ? [{ id, nameZh, nameEn, years }] : []
    })
    return { error: 'Unknown series or year. Retry compare_setlists with the matching numeric IDs in seriesA and seriesB, keeping the years separate.', options }
  }
  const coverage = [left.coverage, right.coverage]
  if (!left.ids.size || !right.ids.size) return { coverage, error: 'Missing setlist data' }
  const shared = asset.songs
    .filter(({ id }) => left.ids.has(id) && right.ids.has(id))
    .map(({ id, name }) => ({ name, url: `/songs/${id}` }))
  return { coverage, sharedCount: shared.length, shared }
}
