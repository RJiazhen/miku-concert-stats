/**
 * Decides how many requests the assistant needs for one 演出's setlist.
 * Kept pure so the decision is unit-tested without a model or an HTTP server.
 */

/** What to fetch next for one performance. */
export type SetlistFetchPlan =
  /** The catalogue has no recorded setlist, so answer with a plain "no record" sentence. */
  | { kind: 'none' }
  /** Exactly one 場次: fetch its songs inline and answer without another model round. */
  | { kind: 'all-in-one' }
  /** Several 場次: hand the labels back so the assistant asks which one, then fetches it. */
  | { kind: 'list'; showsTotal: number; setlistHref: string }

/** Path template the assistant fills with a 1-based show number. */
export const setlistHrefFor = (performanceId: number): string => {
  return `/api/v1/setlist?id=${performanceId}&show={show number}`
}

/** Two shows or fewer are cheap enough to fetch together when the question is broad. */
export const SINGLE_SHOW_ONLY = 1

/** Plans the next fetch for one performance from its index row. */
export const planSetlistFetch = (performanceId: number, hasSetlist: boolean, showsTotal: number): SetlistFetchPlan => {
  if (!hasSetlist || showsTotal === 0) return { kind: 'none' }
  if (showsTotal <= SINGLE_SHOW_ONLY) return { kind: 'all-in-one' }
  return { kind: 'list', showsTotal, setlistHref: setlistHrefFor(performanceId) }
}
