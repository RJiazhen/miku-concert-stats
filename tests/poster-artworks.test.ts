import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { artworkKeyOf, aspectOfPoster, parsePosterArtworkIndex } from '../shared/poster-artworks.ts'
import { postersForTourEntry, type TourPostersFile } from '../shared/homepage-carousel.ts'
import { posterWallPlaceholders } from '../shared/poster-wall-placeholders.ts'

/** Reads a repo file relative to the repository root. */
const readRepoFile = (relative: string): string =>
  readFileSync(new URL(`../${relative.replace(/^\//, '')}`, import.meta.url), 'utf8')

/** Repo-relative path of a public poster URL. */
const publicFile = (src: string): URL => new URL(`../public/${src.replace(/^\//, '')}`, import.meta.url)

/** Every packaged poster path in the tour registry. */
const registryPosters = (): string[] => {
  const data = JSON.parse(readRepoFile('data/tour-posters.json')) as TourPostersFile
  const paths = new Set<string>()
  for (const entry of Object.values(data.tours)) {
    for (const poster of postersForTourEntry(entry)) paths.add(poster.src)
  }
  return [...paths]
}

/** The committed index the app reads. */
const committedIndex = (): ReturnType<typeof parsePosterArtworkIndex> =>
  parsePosterArtworkIndex(JSON.parse(readRepoFile('data/poster-artworks.json')))

describe('poster artwork index', () => {
  it('covers the registry and groups only byte-identical posters', () => {
    const index = committedIndex()
    const byId = new Map<string, string[]>()
    for (const src of registryPosters()) {
      // A stale index (a poster replaced without rerunning `posters:package`)
      // would leave this key missing and re-open the duplicate problem.
      expect(index.artworks[src], `${src} is missing from the artwork index`).toBeDefined()
      expect(existsSync(publicFile(src)), `${src} is not packaged`).toBe(true)
      const id = index.artworks[src] ?? ''
      const bucket = byId.get(id)
      if (bucket === undefined) byId.set(id, [src])
      else bucket.push(src)
    }

    // Every shared id must really be the same bytes; otherwise a row could push
    // two different posters apart for no reason.
    for (const group of byId.values()) {
      if (group.length < 2) continue
      const hashes = group.map((src) =>
        createHash('sha256').update(readFileSync(publicFile(src))).digest('hex'),
      )
      expect(new Set(hashes).size, `${group.join(', ')} share an id but differ`).toBe(1)
    }
  })

  it('records the real pixel size of every packaged poster', async () => {
    const index = committedIndex()
    for (const src of registryPosters()) {
      const size = index.sizes[src]
      // The wall sizes (and skeletons) each slot from this, so a missing entry
      // would fall back to the default shape and visibly change on load.
      expect(size, `${src} has no recorded size`).toBeDefined()
      const actual = await sharp(publicFile(src).pathname).metadata()
      expect(size?.width).toBe(actual.width)
      expect(size?.height).toBe(actual.height)
      expect(aspectOfPoster(src, index)).toBeCloseTo((actual.width ?? 1) / (actual.height ?? 1), 6)
    }
  })

  it('falls back to the poster path when the index has no row', () => {
    const index = parsePosterArtworkIndex({
      version: 2,
      artworks: { '/posters/a.webp': 'art-1', '/posters/b.webp': 'art-1' },
      sizes: { '/posters/a.webp': { width: 900, height: 1200 } },
    })
    expect(artworkKeyOf('/posters/a.webp', index)).toBe('art-1')
    expect(artworkKeyOf('/posters/b.webp', index)).toBe('art-1')
    expect(artworkKeyOf('/posters/missing.webp', index)).toBe('/posters/missing.webp')
    expect(artworkKeyOf(null, index)).toBe('no-poster')
    expect(aspectOfPoster('/posters/a.webp', index)).toBeCloseTo(0.75, 6)
    expect(aspectOfPoster('/posters/b.webp', index)).toBeNull()
    expect(aspectOfPoster(null, index)).toBeNull()
  })

  it('rejects a malformed index', () => {
    const sizes = { '/a.webp': { width: 10, height: 10 } }
    expect(() => parsePosterArtworkIndex({ version: 1, artworks: {}, sizes })).toThrow()
    expect(() => parsePosterArtworkIndex({ version: 2, artworks: [] })).toThrow()
    expect(() => parsePosterArtworkIndex({ version: 2, artworks: {} })).toThrow()
    expect(() => parsePosterArtworkIndex({ version: 2, artworks: { '': 'art-1' }, sizes })).toThrow()
    expect(() => parsePosterArtworkIndex({ version: 2, artworks: { '/a.webp': '' }, sizes })).toThrow()
    // A listed poster without a size is allowed: a not-yet-packaged file keeps an
    // id but no shape, and the wall falls back to its default aspect.
    expect(
      parsePosterArtworkIndex({ version: 2, artworks: { '/a.webp': 'art-1' }, sizes: {} }).sizes,
    ).toEqual({})
    expect(() =>
      parsePosterArtworkIndex({
        version: 2,
        artworks: { '/a.webp': 'art-1' },
        sizes: { '/a.webp': { width: 0, height: 10 } },
      }),
    ).toThrow()
  })
})

describe('poster wall placeholders', () => {
  it('gives every registry tour a slot shaped like its poster', () => {
    const index = committedIndex()
    const all = posterWallPlaceholders()
    const tours = JSON.parse(readRepoFile('data/tours.json')) as { tours: { id: string; seriesId: number }[] }
    expect(all).toHaveLength(tours.tours.length)

    // One slot per tour, in registry order, with the precomputed aspect so the
    // skeleton and the image that replaces it share one box.
    all.forEach((slot, position) => {
      expect(slot.id).toBe(tours.tours[position]?.id)
      expect(slot.aspect).toBeGreaterThan(0)
    })
    const data = JSON.parse(readRepoFile('data/tour-posters.json')) as TourPostersFile
    const first = all[0]
    if (first === undefined) return
    const entry = data.tours[first.id]
    const poster = entry === undefined ? undefined : postersForTourEntry(entry)[0]
    expect(first.aspect).toBeCloseTo(aspectOfPoster(poster?.src ?? null, index) ?? 0, 6)

    // Series scoping keeps the same shapes, only fewer of them.
    const seriesId = tours.tours[0]?.seriesId ?? 0
    const scoped = posterWallPlaceholders(seriesId)
    expect(scoped.length).toBeGreaterThan(0)
    expect(scoped.length).toBeLessThanOrEqual(all.length)
    expect(scoped.every((slot) => tours.tours.some((t) => t.id === slot.id && t.seriesId === seriesId))).toBe(
      true,
    )
  })
})
