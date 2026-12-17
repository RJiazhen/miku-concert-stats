/**
 * Content-addressed cache keys for the poster-wall build derivatives.
 *
 * Every derivative gets its own key built from only the inputs that actually shape it:
 * - the portrait plan depends on the mosaic target, the active poster files and the plan code;
 * - the rendered portrait depends on the plan, the poster encodes and the render/flight code;
 * - the wall-frame binary depends on the plan, the placeholder layout and the lab bake code;
 * - the slot module depends on the plan, the queue inputs and `planSlots`;
 * - the module text depends on the plan and the module-shape constants;
 * - the browser assembly key composes the animation inputs.
 *
 * Registry files are hashed through their semantic output (`listWallPosterKinds` and
 * `posterWallPlaceholders`) instead of raw bytes, so an unrelated tour title, catalog row or
 * helper function change no longer invalidates expensive work.
 */

import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import {
  DETAIL_SOURCE_WIDTH,
  MOSAIC_MOTION,
  PORTRAIT_IMAGE_WIDTH,
  PORTRAIT_TILE_GRID,
  PORTRAIT_TILE_LEVEL_WIDTH,
  STANDARD_SOURCE_WIDTH,
} from '../src/wall/config.ts'
import { LAB_ANIMATION_FPS } from '../src/lab/shared/timeline.ts'
import { FLIGHT_OPTIONS } from './portrait-flight.ts'
import { SOURCE_DIR } from './posters.ts'
import { listWallPosterKinds, type WallPosterKind } from './wall-poster-kinds.ts'
import { MOSAIC_TARGET, type MosaicPlan } from './mosaic.ts'

/** Bump when the IDB blob layout or the bake contract changes. */
export const ASSEMBLY_CACHE_SCHEMA = 1

/** Source modules that shape the portrait plan and poster encodes. */
const PLAN_CODE_FILES = [
  'packages/poster-wall/scripts/mosaic.ts',
  'packages/poster-wall/scripts/posters.ts',
  'packages/poster-wall/scripts/wall-poster-kinds.ts',
] as const

/** Source modules that render the portrait image, tiles and entrance animation. */
const PORTRAIT_ASSET_CODE_FILES = [
  'packages/poster-wall/scripts/portrait-assets.ts',
  'packages/poster-wall/scripts/portrait-flight.ts',
  'packages/poster-wall/scripts/posters.ts',
] as const

/** Source modules that compute the baked wall-frame flight. */
const WALL_FRAME_CODE_FILES = [
  'packages/poster-wall/scripts/bake-wall-frames.ts',
  'packages/poster-wall/scripts/mosaic.ts',
  'packages/poster-wall/src/lab/data/build-plan.ts',
  'packages/poster-wall/src/lab/data/flight.ts',
  'packages/poster-wall/src/lab/data/picture.ts',
  'packages/poster-wall/src/lab/data/plan/edges.ts',
  'packages/poster-wall/src/lab/data/plan/fill-schedule.ts',
  'packages/poster-wall/src/lab/data/plan/flight-field.ts',
  'packages/poster-wall/src/lab/data/plan/opening.ts',
  'packages/poster-wall/src/lab/data/plan/screen-speed.ts',
  'packages/poster-wall/src/lab/data/plan/types.ts',
  'packages/poster-wall/src/lab/data/plan/wall-assign.ts',
  'packages/poster-wall/src/lab/data/plan/wall-flyers.ts',
  'packages/poster-wall/src/lab/data/plan/wall-lattice.ts',
  'packages/poster-wall/src/lab/scene.ts',
  'packages/poster-wall/src/lab/shared/bezier.ts',
  'packages/poster-wall/src/lab/shared/camera.ts',
  'packages/poster-wall/src/lab/shared/normalize.ts',
  'packages/poster-wall/src/lab/shared/rect.ts',
  'packages/poster-wall/src/lab/shared/timeline.ts',
  'packages/poster-wall/src/lab/shared/viewport.ts',
  'packages/poster-wall/src/lab/shared/world.ts',
  'packages/poster-wall/src/wall/config.ts',
  'packages/poster-wall/src/wall/layout.ts',
  'packages/poster-wall/src/wall/wall-frames.ts',
] as const

/** Source modules that shape the serialised slot module. */
const SLOT_CODE_FILES = [
  'packages/poster-wall/scripts/assembly-queue.ts',
  'packages/poster-wall/scripts/mosaic.ts',
] as const

/** Source modules that shape the portrait module text. */
const MODULE_TEXT_CODE_FILES = [
  'packages/poster-wall/scripts/mosaic.ts',
  'packages/poster-wall/scripts/portrait-assets.ts',
] as const

/** Image extensions the assembly queue analyser accepts. */
const QUEUE_IMAGE = /\.(jpe?g|png|webp)$/i

/** Stable digest of the plan fields the animation and slot modules derive from. */
export const planDigest = (plan: MosaicPlan): string =>
  createHash('sha256')
    .update(JSON.stringify(plan.data))
    .update('\0')
    .update(JSON.stringify(plan.blocks))
    .update('\0')
    .update(JSON.stringify(plan.size))
    .digest('hex')

/** Cache key builders for one poster-wall build or dev-server asset set. */
export type PosterWallCacheKeys = {
  /** Key for the cached portrait plan. */
  plan: () => Promise<string>
  /** Key for the rendered portrait assets, given the plan digest. */
  portraitAssets: (digest: string) => Promise<string>
  /** Key for the baked wall-frame binary, given the plan digest and picture geometry. */
  wallFrames: (digest: string, rows: number, aspect: number) => Promise<string>
  /** Key for the serialised slot module, given the plan digest. */
  slots: (digest: string) => Promise<string>
  /** Key for the cached portrait module text, given the plan digest. */
  moduleText: (digest: string) => Promise<string>
  /** Browser IDB cache key for the assembly stream. */
  assembly: (digest: string, rows: number, aspect: number) => Promise<string>
}

/**
 * Creates cache-key builders for one repository/package pair.
 *
 * File hashes and derived inputs are memoised for the lifetime of the returned object; the Vite
 * plugin drops the object whenever an input changes so dev watchers pick up new content.
 *
 * @param packageRoot Root of the poster-wall package
 * @param repoRoot Repository root holding `data/` and `public/`
 */
export const createPosterWallCacheKeys = (
  packageRoot: string,
  repoRoot: string,
): PosterWallCacheKeys => {
  /** Per-file content hashes, shared across every artifact's key. */
  const fileDigests = new Map<string, Promise<string>>()
  /** Active poster kinds, derived from the registry and catalog once per key set. */
  let kindsCache: WallPosterKind[] | null = null
  /** Serialised placeholder layout, derived from the shared placeholder module once. */
  let placeholderPromise: Promise<string> | null = null

  /** Returns the active wall poster kinds, reading registries only once. */
  const kinds = (): WallPosterKind[] => (kindsCache ??= listWallPosterKinds(repoRoot))

  /** Hashes a file's bytes once, returning `missing` when it does not exist. */
  const digestFile = (file: string): Promise<string> => {
    let pending = fileDigests.get(file)
    if (pending === undefined) {
      pending = readFile(file).then(
        (bytes) => createHash('sha256').update(bytes).digest('hex'),
        () => 'missing',
      )
      fileDigests.set(file, pending)
    }
    return pending
  }

  /** Hashes the listed repository-relative source modules by path and content. */
  const digestCode = async (
    label: string,
    files: readonly string[],
    add: (value: string | number) => void,
  ): Promise<void> => {
    add(`code:${label}`)
    for (const file of files) {
      add(file)
      add(await digestFile(path.join(repoRoot, file)))
    }
  }

  /** Appends the semantic poster-kind list, excluding machine-specific absolute paths. */
  const addKinds = (add: (value: string | number) => void): void => {
    add('kinds')
    for (const kind of kinds()) {
      add(`${kind.id}|${kind.title}|${kind.src}|${kind.posterKey}|${kind.aspect}`)
    }
  }

  /** Appends the poster kinds plus each poster file's content hash. */
  const addPosterContent = async (add: (value: string | number) => void): Promise<void> => {
    addKinds(add)
    add('poster-content')
    for (const kind of kinds()) {
      add(kind.id)
      add(await digestFile(kind.file))
    }
  }

  /** Appends sorted image-file names and content hashes of one directory. */
  const addImageDirectory = async (
    label: string,
    directory: string,
    add: (value: string | number) => void,
  ): Promise<void> => {
    const entries = await readdir(directory).catch(() => [] as string[])
    add(`images:${label}`)
    for (const file of entries.filter((name) => QUEUE_IMAGE.test(name)).sort()) {
      add(file)
      add(await digestFile(path.join(directory, file)))
    }
  }

  /** Appends the queue inputs `analyseAssemblyQueue` reads. */
  const addQueueInputs = async (add: (value: string | number) => void): Promise<void> => {
    add('source-dir')
    add(SOURCE_DIR)
    await addImageDirectory('source', path.join(packageRoot, SOURCE_DIR), add)
    await addImageDirectory('site', path.join(repoRoot, 'public', 'posters'), add)
    add('queue-poster-map')
    const raw = await readFile(path.join(repoRoot, 'data', 'tour-posters.json'), 'utf8').catch(() => null)
    if (raw === null) return
    try {
      const parsed = JSON.parse(raw) as {
        tours?: Record<string, { posters?: { src?: string }[] }>
      }
      const entries = Object.entries(parsed.tours ?? {})
        .map(([tourId, tour]) => `${tourId}=${tour.posters?.[0]?.src ?? ''}`)
        .sort()
      add(entries.join('\n'))
    } catch {
      add('unreadable')
    }
  }

  /** Hashes the semantic output of the shared placeholder builder. */
  const placeholderDigest = (): Promise<string> => (placeholderPromise ??= (async () => {
    const { posterWallPlaceholders } = await import('../../../shared/poster-wall-placeholders.ts')
    return createHash('sha256').update(JSON.stringify(posterWallPlaceholders())).digest('hex')
  })())

  /** Composes a key from a schema label and labelled part hashes. */
  const compose = async (
    schema: string,
    build: (add: (value: string | number) => void) => Promise<void>,
  ): Promise<string> => {
    const hash = createHash('sha256')
    /** Appends one labelled part so part boundaries cannot collide. */
    const add = (value: string | number): void => {
      hash.update(String(value))
      hash.update('\0')
    }
    add(schema)
    await build(add)
    return hash.digest('hex')
  }

  /** Builds the portrait plan key. */
  const planKey = (): Promise<string> => compose('mosaic-plan-v2', async (add) => {
    await digestCode('plan-v1', PLAN_CODE_FILES, add)
    add('encode-widths')
    add(STANDARD_SOURCE_WIDTH)
    add(DETAIL_SOURCE_WIDTH)
    await addPosterContent(add)
    add('target')
    add(await digestFile(path.join(packageRoot, MOSAIC_TARGET)))
  })

  /** Builds the rendered-portrait key for one plan digest. */
  const portraitKey = (digest: string): Promise<string> => compose('portrait-assets-v2', async (add) => {
    add('plan')
    add(digest)
    await digestCode('portrait-v1', PORTRAIT_ASSET_CODE_FILES, add)
    add('portrait-width')
    add(PORTRAIT_IMAGE_WIDTH)
    add('tile-level-width')
    add(PORTRAIT_TILE_LEVEL_WIDTH)
    add('tile-grid')
    add(`${PORTRAIT_TILE_GRID.columns}x${PORTRAIT_TILE_GRID.rows}`)
    add('flight-options')
    add(JSON.stringify(FLIGHT_OPTIONS))
    add('encode-widths')
    add(STANDARD_SOURCE_WIDTH)
    add(DETAIL_SOURCE_WIDTH)
    await addPosterContent(add)
  })

  /** Builds the wall-frame bake key for one plan and picture geometry. */
  const wallFramesKey = (digest: string, rows: number, aspect: number): Promise<string> =>
    compose('wall-frames-v2', async (add) => {
      add('plan')
      add(digest)
      add('rows')
      add(rows)
      add('aspect')
      add(aspect)
      add('placeholders')
      add(await placeholderDigest())
      await digestCode('frames-v1', WALL_FRAME_CODE_FILES, add)
    })

  /** Builds the serialised-slot key for one plan digest. */
  const slotsKey = (digest: string): Promise<string> => compose('portrait-slots-v2', async (add) => {
    add('plan')
    add(digest)
    await digestCode('slots-v1', SLOT_CODE_FILES, add)
    await addQueueInputs(add)
  })

  return {
    plan: planKey,

    portraitAssets: portraitKey,

    wallFrames: wallFramesKey,

    slots: slotsKey,

    moduleText: (digest) => compose('portrait-module-v4', async (add) => {
      add('plan')
      add(digest)
      await digestCode('module-text-v1', MODULE_TEXT_CODE_FILES, add)
      add('portrait-width')
      add(PORTRAIT_IMAGE_WIDTH)
      add('tile-level-width')
      add(PORTRAIT_TILE_LEVEL_WIDTH)
      add('tile-grid')
      add(`${PORTRAIT_TILE_GRID.columns}x${PORTRAIT_TILE_GRID.rows}`)
      add('flight-timing')
      add(JSON.stringify({
        frames: FLIGHT_OPTIONS.frames,
        frameDelayMs: FLIGHT_OPTIONS.frameDelayMs,
        margin: FLIGHT_OPTIONS.margin,
      }))
    }),

    assembly: (digest, rows, aspect) => compose('assembly-stream-v2', async (add) => {
      add('schema')
      add(ASSEMBLY_CACHE_SCHEMA)
      add('fps')
      add(LAB_ANIMATION_FPS)
      add('fill')
      add(MOSAIC_MOTION.fillSeconds)
      add('density')
      add(MOSAIC_MOTION.flightEdgeDensity)
      add('plan')
      add(digest)
      add('slots')
      add(await slotsKey(digest))
      add('frames')
      add(await wallFramesKey(digest, rows, aspect))
      await addPosterContent(add)
    }),
  }
}
