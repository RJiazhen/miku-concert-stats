import { describe, expect, it } from 'vitest'
import { planSetlistFetch, setlistHrefFor } from '../shared/setlist-plan.ts'

describe('planSetlistFetch', () => {
  it('reports no plan when the catalogue has no setlist', () => {
    expect(planSetlistFetch(7215, false, 0)).toEqual({ kind: 'none' })
    expect(planSetlistFetch(7215, true, 0)).toEqual({ kind: 'none' })
  })

  it('fetches a single show inline, saving a model round', () => {
    expect(planSetlistFetch(8711, true, 1)).toEqual({ kind: 'all-in-one' })
  })

  it('hands back a show list and href when several 場次 exist', () => {
    const plan = planSetlistFetch(7215, true, 6)
    expect(plan).toEqual({
      kind: 'list',
      showsTotal: 6,
      setlistHref: '/api/v1/setlist?id=7215&show={show number}',
    })
  })
})

describe('setlistHrefFor', () => {
  it('builds the trimmed setlist path for one performance', () => {
    expect(setlistHrefFor(7215)).toBe('/api/v1/setlist?id=7215&show={show number}')
  })
})
