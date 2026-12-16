import { expect, test } from 'vitest'
import { readGeneratedPosters } from '../scripts/posters'
import { buildRows, familyRows } from '../src/wall/layout'

/**
 * Row construction, checked as a pure function.
 *
 * `familyRows` and `buildRows` take the artwork list and return the row plan, so they can be
 * exercised directly — no canvas, no browser, no dev server. The browser suite keeps its own
 * assertions for what the wall *paints*; these cover the plan behind it.
 */

/** Builds a fake poster family of `length` items distinguishable by id. */
const family = (length: number): string[] => Array.from({ length }, (_, index) => `poster-${index}`)

// The real wall has 20 portraits and 14 landscapes; both are covered here.
const familySizes = [14, 20, 34]
const rowCounts = [2, 3, 4, 5, 6, 7, 8, 9]

test('gives every row its own sequence instead of repeating the first batch', () => {
  for (const length of familySizes) {
    for (const rowTotal of rowCounts) {
      const rows = familyRows(family(length), rowTotal)
      expect(rows, `length ${length}, ${rowTotal} rows`).toHaveLength(rowTotal)

      // Every row is filled with the same number of posters: no empty row and no short row
      // that would leave a gap as it scrolls past.
      const sizes = new Set(rows.map((row) => row.length))
      expect(sizes.size, `length ${length}, ${rowTotal} rows`).toBe(1)
      expect([...sizes][0]).toBeGreaterThan(0)

      // The reported bug: a high row count used to repaint the first batch on the tail rows.
      const sequences = rows.map((row) => row.join('|'))
      expect(new Set(sequences).size, `length ${length}, ${rowTotal} rows`).toBe(rowTotal)
    }
  }
})

test('keeps contiguous slices for a family long enough to fill every row', () => {
  const rows = familyRows(family(20), 4)
  expect(rows).toEqual([
    ['poster-0', 'poster-1', 'poster-2', 'poster-3', 'poster-4'],
    ['poster-5', 'poster-6', 'poster-7', 'poster-8', 'poster-9'],
    ['poster-10', 'poster-11', 'poster-12', 'poster-13', 'poster-14'],
    ['poster-15', 'poster-16', 'poster-17', 'poster-18', 'poster-19'],
  ])
})

test('wraps the tail rows around the family instead of leaving them empty', () => {
  const rows = familyRows(family(20), 9)
  // 9 rows of 3 posters need 27 slots from 20 posters, so the tail rows wrap and shift.
  expect(rows[6]).toEqual(['poster-18', 'poster-19', 'poster-0'])
  expect(rows[7]).toEqual(['poster-1', 'poster-2', 'poster-3'])
  expect(rows[8]).toEqual(['poster-4', 'poster-5', 'poster-6'])
})

test('gives every row a distinct sequence for every row count the panel offers', async () => {
  // The artwork list is read back from the encodes on disk: the same set the virtual module
  // hands the wall, so the test covers the shipped data as well as the shipped builder.
  // `buildRows` asks for the full `Poster` because it shapes rows for painting, but layout only
  // reads `id`, `title` and `aspect` — the asset URLs are what the bundler fills in, not here.
  const artwork = (await readGeneratedPosters()).map((entry) => ({ ...entry, src: '' }))
  expect(artwork.length).toBeGreaterThan(0)

  for (let rowCount = 4; rowCount <= 18; rowCount += 2) {
    const rows = buildRows(artwork, { rowCount, speed: 18, rowHeight: 120 })
    expect(rows, `rows ${rowCount}`).toHaveLength(rowCount)

    // A short row would leave a visible gap as it scrolls; an empty one would leave a blank band.
    const lengths = new Set(rows.filter((row) => row.kind === 'portrait').map((row) => row.posters.length))
    expect(lengths.size, `rows ${rowCount}: portrait rows differ in length`).toBe(1)

    // Raising the row count used to repeat the first portrait/landscape batch on the tail rows,
    // which painted the same sequence three times on one screen.
    const sequences = rows.map((row) => row.posters.map((poster) => poster.id).join('|'))
    expect(new Set(sequences).size, `rows ${rowCount}: duplicate row sequences`).toBe(rowCount)
  }
})

test('separates tours sharing artwork without losing any tour or changing its orientation', () => {
  const posters = ['a', 'b', 'a', 'c', 'a', 'd', 'd'].map((posterKey, index) => ({
    id: String(index), title: String(index), src: String(index), posterKey,
    aspect: posterKey === 'd' ? 1.5 : 0.7,
  }))
  const rows = buildRows(posters, { rowCount: 8, speed: 18, rowHeight: 120 })
  for (const row of rows) {
    const keys = row.posters.map((poster) => poster.posterKey)
    expect(new Set(keys).size).toBe(keys.length)
    expect(row.posters.every((poster) => (poster.aspect < 1) === (row.kind === 'portrait'))).toBe(true)
  }
  expect(new Set(rows.flatMap((row) => row.posters.map((poster) => poster.id))))
    .toEqual(new Set(posters.map((poster) => poster.id)))
})
