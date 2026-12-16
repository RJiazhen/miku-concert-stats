import { readFile, readdir, stat, mkdir, unlink } from 'node:fs/promises'
import sharp from 'sharp'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'
import {
  listFilesDeep,
  pruneCacheDirectory,
  readBinaryCacheMeta,
  readCacheJson,
  readCacheText,
  writeBinaryCache,
  writeCacheJson,
  writeCacheText,
} from './build-cache.ts'
import { generateMosaicPosters, generatePosters, OUTPUT_DIR, SOURCE_DIR, detailFile, wallFile, type PosterEntry } from './posters'
import { listWallPosterKinds, wallPosterKindInputs } from './wall-poster-kinds'
import { generateMosaic, mosaicModuleSource, planGeometry, planSlots, MOSAIC_TARGET, type MosaicPlan } from './mosaic'
import {
  generatePortraitAssets,
  portraitTileFile,
  PORTRAIT_FILES,
  type PortraitAssets,
} from './portrait-assets.ts'
import { FLIGHT_OPTIONS } from './portrait-flight.ts'
import {
  MOSAIC_MOTION,
  PORTRAIT_IMAGE_WIDTH,
  PORTRAIT_TILE_GRID,
  PORTRAIT_TILE_LEVEL_WIDTH,
} from '../src/wall/config.ts'
import { LAB_ANIMATION_FPS } from '../src/lab/shared/timeline.ts'
import { WHOLE_BANDS } from './mosaic'

/** Package root, so generation does not depend on the host process cwd. */
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
/** Repository root that holds the site poster registry and packaged posters. */
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '../..')

/**
 * Absolute filesystem import Vite can resolve from the package or from Nuxt.
 *
 * @param file Generated file name under `src/generated`
 */
const generatedImport = (file: string): string =>
  JSON.stringify(path.join(PACKAGE_ROOT, OUTPUT_DIR, file))

/** Public module ids the app imports; the resolved ids carry Vite's virtual-module prefix. */
const POSTERS_ID = 'virtual:posters'
const POSTERS_RESOLVED = `\0${POSTERS_ID}`
const MOSAIC_ID = 'virtual:mosaic'
const MOSAIC_RESOLVED = `\0${MOSAIC_ID}`
/**
 * Id of the plan's *geometry only*: size and poster rows, no assets.
 *
 * The animation lab needs to know how big a poster is inside the finished picture in order to work
 * out the zoom at which a wall poster matches it. Importing `virtual:mosaic` would also render the
 * portrait image, its tiles and its animation — minutes of work for two numbers — so this module
 * publishes the plan's geometry alone.
 */
const META_ID = 'virtual:portrait-meta'
const META_RESOLVED = `\0${META_ID}`
/**
 * Id of the plan's **slots**: every block of the picture, with its level.
 *
 * The animation lab fills the picture slot by slot, so it needs the block grid — but it must not
 * drag in the rendered portrait or its tiles. This module is the plan only, computed once and shared
 * with `virtual:portrait-meta`.
 */
const FRAMES_ID = 'virtual:wall-frames'
const FRAMES_RESOLVED = '\0' + FRAMES_ID
const SLOTS_ID = 'virtual:portrait-slots'
const SLOTS_RESOLVED = `\0${SLOTS_ID}`
/**
 * Build-time content fingerprint for assembly stream IDB cache.
 *
 * Derived from poster sources + mosaic target (+ bake schema constants). The browser must not
 * re-hash files at runtime — import this module instead.
 */
const ASSEMBLY_CACHE_ID = 'virtual:assembly-cache-key'
const ASSEMBLY_CACHE_RESOLVED = `\0${ASSEMBLY_CACHE_ID}`
/** Bump when IDB blob layout / bake contract changes. */
const ASSEMBLY_CACHE_SCHEMA = 1

/** Directory the portrait lives in, watched so a new target rebuilds the plan. */
const MOSAIC_SOURCE_DIR = path.dirname(MOSAIC_TARGET)
/** Site poster queue, when the plugin runs inside the catalog app. */
const SITE_POSTER_DIR = path.resolve(PACKAGE_ROOT, '../../public/posters')
/** Tour id to packaged poster path, used to key queue traits by wall poster id. */
const TOUR_POSTERS_FILE = path.resolve(PACKAGE_ROOT, '../../data/tour-posters.json')

/**
 * Directory holding content-addressed build derivatives.
 *
 * Workers Builds only caches a fixed set of framework directories, and Nuxt's is
 * `node_modules/.cache/nuxt`. Keeping the cache underneath it lets Cloudflare restore the portrait
 * plan, wall frames and rendered portrait assets across CI builds, and gives local dev servers the
 * same layout as CI.
 */
const BUILD_CACHE_DIR = path.join(REPO_ROOT, 'node_modules', '.cache', 'nuxt', 'poster-wall')
/** Content-addressed wall-frame binaries; old keys are pruned after a fresh bake. */
const WALL_FRAMES_CACHE_DIR = path.join(BUILD_CACHE_DIR, 'wall-frames')
/** Single-slot cache for the portrait plan, so every virtual module shares one read. */
const MOSAIC_PLAN_CACHE = path.join(BUILD_CACHE_DIR, 'mosaic-plan.json')
/** Single-slot cache for the serialised slot module, including poster queue traits. */
const SLOTS_CACHE = path.join(BUILD_CACHE_DIR, 'portrait-slots.cache.ts')
/** Marker recording which fingerprint produced the portrait files in src/generated/. */
const PORTRAIT_ASSETS_CACHE = path.join(BUILD_CACHE_DIR, 'portrait-assets.json')

/** Registry files whose change alters the poster list or queue traits. */
const REGISTRY_FILES = [
  'data/tours.json',
  'data/tour-posters.json',
  'data/poster-artworks.json',
  'public/data/catalog.sqlite',
] as const

/** Shared modules that participate in poster placeholders and queue traits. */
const SHARED_MODULES = [
  'shared/poster-wall-placeholders.ts',
  'shared/homepage-carousel.ts',
  'shared/poster-artworks.ts',
  'shared/tours.ts',
] as const

/** Matches the image extensions the assembly queue analyser accepts. */
const QUEUE_IMAGE = /\.(jpe?g|png|webp)$/i

/**
 * Hashes the source modules that compute cached poster-wall outputs.
 *
 * Content hashes make a cache entry invalid the moment the maths that produced it changes, even
 * when no artwork or registry file was touched.
 */
let codeVersionPromise: Promise<string> | null = null
const codeVersion = (): Promise<string> => (codeVersionPromise ??= (async () => {
  const hash = createHash('sha256')
  /** Appends one labelled part so file boundaries cannot collide. */
  const add = (value: string | Uint8Array): void => {
    hash.update(value)
    hash.update('\0')
  }
  const files = [
    ...await listFilesDeep(path.join(PACKAGE_ROOT, 'scripts')),
    ...await listFilesDeep(path.join(PACKAGE_ROOT, 'src', 'lab')),
    ...await listFilesDeep(path.join(PACKAGE_ROOT, 'src', 'wall')),
    ...SHARED_MODULES.map((file) => path.join(REPO_ROOT, file)),
  ].filter((file) => /\.(ts|mjs|json)$/.test(file)).sort()
  for (const file of files) {
    add(path.relative(REPO_ROOT, file))
    add(await readFile(file))
  }
  return hash.digest('hex')
})())

/**
 * Creates one short hex key from a namespace and its parts.
 *
 * @param parts Strings or numbers that fully identify a cached artifact
 */
const cacheKeyOf = (...parts: (string | number)[]): string =>
  createHash('sha256').update(parts.join('\0')).digest('hex')

/**
 * Stable digest of the plan fields the animation and slot modules derive from.
 *
 * @param plan Generated portrait plan
 */
const planDigest = (plan: MosaicPlan): string =>
  createHash('sha256').update(JSON.stringify(plan.data)).update(JSON.stringify(plan.size)).digest('hex')

/** Average colour and aspect of one queue image. */
type QueueTrait = { aspect: number; fill: [number, number, number] }

/**
 * Measures aspect and average colour of one poster file.
 *
 * @param file Absolute image path
 */
const analyseQueueFile = async (file: string): Promise<QueueTrait | null> => {
  try {
    const image = sharp(file, { failOn: 'none' }).rotate()
    const meta = await image.metadata()
    const sideways = (meta.orientation ?? 1) >= 5
    const width = sideways ? meta.height ?? 1 : meta.width ?? 1
    const height = sideways ? meta.width ?? 1 : meta.height ?? 1
    const sample = await sharp(file, { failOn: 'none' })
      .rotate()
      .resize({ width: 24, height: 24, fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    let r = 0
    let g = 0
    let b = 0
    const channels = sample.info.channels
    const pixels = Math.max(1, sample.info.width * sample.info.height)
    for (let index = 0; index < sample.data.length; index += channels) {
      r += sample.data[index]!
      g += sample.data[index + 1] ?? sample.data[index]!
      b += sample.data[index + 2] ?? sample.data[index]!
    }
    return {
      aspect: width / Math.max(1, height),
      fill: [Math.round(r / pixels), Math.round(g / pixels), Math.round(b / pixels)],
    }
  } catch {
    return null
  }
}

/**
 * Analyses the current poster queue for assembly matching.
 *
 * Site builds read packaged tour posters and key them by tour id. The lab falls
 * back to `posters-source`, keyed by file name.
 */
const analyseAssemblyQueue = async (): Promise<Record<string, QueueTrait>> => {
  const queue: Record<string, QueueTrait> = {}
  const sourceDir = path.join(PACKAGE_ROOT, SOURCE_DIR)
  const sourceFiles = await readdir(sourceDir).catch(() => [] as string[])
  for (const file of sourceFiles) {
    if (!/\.(jpe?g|png|webp)$/i.test(file)) continue
    const trait = await analyseQueueFile(path.join(sourceDir, file))
    if (trait !== null) queue[path.parse(file).name] = trait
  }

  const siteFiles = await readdir(SITE_POSTER_DIR).catch(() => null)
  if (siteFiles === null) return queue
  const byFile = new Map<string, QueueTrait>()
  for (const file of siteFiles) {
    if (!/\.(jpe?g|png|webp)$/i.test(file)) continue
    const trait = await analyseQueueFile(path.join(SITE_POSTER_DIR, file))
    if (trait === null) continue
    byFile.set(file, trait)
    queue[path.parse(file).name] = trait
  }

  const raw = await readFile(TOUR_POSTERS_FILE, 'utf8').catch(() => null)
  if (raw === null) return queue
  try {
    const parsed = JSON.parse(raw) as {
      tours?: Record<string, { posters?: { src?: string }[] }>
    }
    for (const [tourId, tour] of Object.entries(parsed.tours ?? {})) {
      const src = tour.posters?.[0]?.src
      if (typeof src !== 'string') continue
      const trait = byFile.get(path.basename(src))
      if (trait !== undefined) queue[tourId] = trait
    }
  } catch {
    return queue
  }
  return queue
}

/** Lab animated-WebP 导出 job 目录（gitignored）。 */
const EXPORT_JOB_DIR = path.join('temp', 'lab-export-jobs')

/** 进行中的导出任务。 */
type ExportJob = {
  id: string
  status: 'running' | 'done' | 'error' | 'cancelled'
  current: number
  total: number
  /** 阶段文案：准备素材 / 出帧 / 封装… */
  phase: string
  error?: string
  outputPath: string
  controller: AbortController
}

/** 进程内 job 表（dev server 生命周期）。 */
const exportJobs = new Map<string, ExportJob>()

/** One build step's output: the plan and the three asset URLs. */
type MosaicBundle = { plan: MosaicPlan; assets: PortraitAssets }

/**
 * 读完 HTTP 请求体为 UTF-8 字符串。
 *
 * @param req 请求
 */
const readRequestBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', reject)
  })

/**
 * 写 JSON 响应。
 *
 * @param res 响应
 * @param status HTTP 状态
 * @param body JSON 可序列化对象
 */
const sendJson = (
  res: ServerResponse,
  status: number,
  body: unknown,
): void => {
  const text = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(text)
}

/**
 * 挂载 `/api/lab/export-webp` job API（仅 dev server）。
 *
 * @param server Vite dev server（用于 ssrLoadModule）
 */
const attachLabExportApi = (server: ViteDevServer): void => {
  server.middlewares.use(async (req, res, next) => {
    const rawUrl = req.url ?? ''
    const pathname = rawUrl.split('?')[0] ?? ''
    if (!pathname.startsWith('/api/lab/export-webp')) {
      next()
      return
    }

    try {
      // POST /api/lab/export-webp — 创建 job
      if (pathname === '/api/lab/export-webp' && req.method === 'POST') {
        const raw = await readRequestBody(req)
        let form: Record<string, unknown> = {}
        let maxFrames: number | undefined
        if (raw.trim() !== '') {
          const parsed = JSON.parse(raw) as {
            form?: Record<string, unknown>
            maxFrames?: number
          }
          form = parsed.form ?? parsed
          if (typeof parsed.maxFrames === 'number' && Number.isFinite(parsed.maxFrames)) {
            maxFrames = parsed.maxFrames
          }
        }
        const id = randomUUID()
        const outputPath = path.resolve(EXPORT_JOB_DIR, `${id}.webp`)
        await mkdir(EXPORT_JOB_DIR, { recursive: true })
        const controller = new AbortController()
        const job: ExportJob = {
          id,
          status: 'running',
          current: 0,
          total: maxFrames ?? 0,
          phase: '排队',
          outputPath,
          controller,
        }
        exportJobs.set(id, job)
        sendJson(res, 202, { id, status: job.status, phase: job.phase, total: job.total })

        void (async () => {
          try {
            const mod = await server.ssrLoadModule('/src/lab/export/render-lab-frames.ts') as {
              exportLabWebp: (options: {
                outputPath: string
                form?: Record<string, unknown>
                maxFrames?: number
                signal?: AbortSignal
                onProgress?: (current: number, total: number) => void
                onPhase?: (phase: string) => void
              }) => Promise<{ frames: number }>
            }
            await mod.exportLabWebp({
              outputPath,
              form,
              maxFrames,
              signal: controller.signal,
              onProgress: (current, total) => {
                job.current = current
                job.total = total
              },
              onPhase: (phase) => {
                job.phase = phase
              },
            })
            if (controller.signal.aborted) {
              job.status = 'cancelled'
              job.error = '已取消'
              return
            }
            job.status = 'done'
          } catch (error) {
            if (controller.signal.aborted) {
              job.status = 'cancelled'
              job.error = '已取消'
            } else {
              job.status = 'error'
              job.error = error instanceof Error ? error.message : String(error)
            }
            await unlink(outputPath).catch(() => {})
          }
        })()
        return
      }

      // DELETE /api/lab/export-webp/:id — 取消
      const deleteMatch = pathname.match(/^\/api\/lab\/export-webp\/([^/]+)$/)
      if (deleteMatch !== null && req.method === 'DELETE') {
        const job = exportJobs.get(deleteMatch[1]!)
        if (job === undefined) {
          sendJson(res, 404, { error: 'job 不存在' })
          return
        }
        job.controller.abort()
        job.status = 'cancelled'
        job.error = '已取消'
        sendJson(res, 200, { id: job.id, status: job.status })
        return
      }

      // GET /api/lab/export-webp/:id — 状态
      const statusMatch = pathname.match(/^\/api\/lab\/export-webp\/([^/]+)$/)
      if (statusMatch !== null && req.method === 'GET') {
        const job = exportJobs.get(statusMatch[1]!)
        if (job === undefined) {
          sendJson(res, 404, { error: 'job 不存在' })
          return
        }
        sendJson(res, 200, {
          id: job.id,
          status: job.status,
          current: job.current,
          total: job.total,
          phase: job.phase,
          error: job.error ?? null,
        })
        return
      }

      // GET /api/lab/export-webp/:id/file — 下载
      const fileMatch = pathname.match(/^\/api\/lab\/export-webp\/([^/]+)\/file$/)
      if (fileMatch !== null && req.method === 'GET') {
        const job = exportJobs.get(fileMatch[1]!)
        if (job === undefined) {
          sendJson(res, 404, { error: 'job 不存在' })
          return
        }
        if (job.status !== 'done') {
          sendJson(res, 409, { error: '尚未完成', status: job.status })
          return
        }
        const bytes = await readFile(job.outputPath)
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/octet-stream')
        res.setHeader('Content-Length', String(bytes.byteLength))
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="entrance-lab.webp"; filename*=UTF-8\'\'entrance-lab.webp',
        )
        res.setHeader('Cache-Control', 'no-store')
        res.end(bytes)
        return
      }

      sendJson(res, 404, { error: 'unknown export route' })
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

/**
 * Cache file for the finished `virtual:mosaic` module text.
 *
 * Rendering the portrait takes tens of seconds, and every restart or production build would
 * otherwise pay it again. The text is keyed by a content fingerprint of its inputs and code, so a
 * stale file can never be served: change the artwork, the target, any constant that shapes the
 * output, or the script that computes it and the fingerprint changes with it.
 *
 * It lives beside the build cache rather than `src/generated/` because the poster step rebuilds
 * that directory, which would delete the cache on every start.
 */
const CACHE_FILE = path.join(BUILD_CACHE_DIR, 'portrait-module.cache.ts')

/**
 * Placeholder for the package root in cached module text.
 *
 * Workers Builds checks out the repository under a different absolute path than a local machine,
 * while the cached module text imports generated files by absolute path. Storing a placeholder and
 * expanding it for the current root keeps one cache entry portable across machines.
 */
const PACKAGE_ROOT_TOKEN = '@@POSTER_WALL_PACKAGE_ROOT@@'

/** Replaces the current package root with the cache-safe placeholder. */
const toPortableText = (text: string): string => text.replaceAll(PACKAGE_ROOT, PACKAGE_ROOT_TOKEN)

/** Replaces the cache-safe placeholder with this machine's package root. */
const fromPortableText = (text: string): string => text.replaceAll(PACKAGE_ROOT_TOKEN, PACKAGE_ROOT)

/**
 * Serves `virtual:posters` and `virtual:mosaic`, and keeps both up to date.
 *
 * The poster module text is a list of real `import`s (see `posterModuleSource`), so Vite owns asset
 * resolution, existence checking and production hashing. The mosaic module is the portrait plan
 * plus the prerendered image and animations derived from those same posters and the target
 * portrait, so one invalidation covers all of it.
 *
 * Everything is cached for one asset set and dropped when an input changes. Rendering the portrait
 * is the expensive half (the plan takes ~2 s, the assets a few seconds more), which is why it only
 * runs when one of its inputs moved.
 *
 * Shared by `vite.config.ts` and `vitest.config.ts`: the test runner serves the app through the
 * same pipeline, so the modules must exist there too.
 */
export const posterWall = (): Plugin => {
  /** In-flight or finished poster manifest for the current asset set. */
  let posters: Promise<PosterEntry[]> | null = null
  /** In-flight or finished plan plus assets for the current asset set. */
  let mosaic: Promise<MosaicBundle> | null = null
  /** In-flight or finished module text, cached across restarts by fingerprint. */
  let moduleText: Promise<string> | null = null
  /** In-flight or finished plan geometry, for the lab. */
  let metaText: Promise<string> | null = null
  /** In-flight or finished plan, shared by the lab's two virtual modules. */
  let planPromise: Promise<MosaicPlan> | null = null
  /** In-flight or finished slot data, for the lab. */
  let framesText: Promise<string> | null = null
  let slotsText: Promise<string> | null = null
  /** In-flight or finished assembly IDB cache key module text. */
  let assemblyCacheText: Promise<string> | null = null
  /** In-flight or finished content fingerprint for the current asset set. */
  let fingerprintPromise: Promise<string> | null = null

  /** Encodes the artwork once per asset set; concurrent callers share the same promise. */
  const ensurePosters = (): Promise<PosterEntry[]> => (posters ??= generatePosters(PACKAGE_ROOT).then(async (entries) => {
    await generateMosaicPosters(PACKAGE_ROOT)
    return entries
  }))

  /**
   * Plans the portrait and renders its assets once per asset set.
   *
   * Awaits the encodes first: the plan samples `posters-source/` and the renderer reads
   * `src/generated/`, so neither may run before the encodes exist.
   */
  /**
   * Builds tile descriptors that match `generatePortraitAssets` without re-encoding.
   *
   * Used when `src/generated/portrait-*.webp` is already on disk so a cache miss does not pay
   * another multi-minute render just to re-export the module.
   */
  const reusePortraitAssets = (plan: MosaicPlan): PortraitAssets => {
    const levelScale = PORTRAIT_TILE_LEVEL_WIDTH / plan.size.width
    const levelHeight = Math.round(plan.size.height * levelScale)
    const tileWidth = Math.ceil(PORTRAIT_TILE_LEVEL_WIDTH / PORTRAIT_TILE_GRID.columns)
    const tileHeight = Math.ceil(levelHeight / PORTRAIT_TILE_GRID.rows)
    const tiles: PortraitAssets['tiles'] = []
    for (let row = 0; row < PORTRAIT_TILE_GRID.rows; row += 1) {
      for (let column = 0; column < PORTRAIT_TILE_GRID.columns; column += 1) {
        const x = column * tileWidth
        const y = row * tileHeight
        tiles.push({
          file: portraitTileFile(column, row),
          x,
          y,
          width: Math.min(tileWidth, PORTRAIT_TILE_LEVEL_WIDTH - x),
          height: Math.min(tileHeight, levelHeight - y),
        })
      }
    }
    return {
      image: PORTRAIT_FILES.image,
      intro: PORTRAIT_FILES.intro,
      tiles,
    }
  }

  /**
   * Returns the portrait plan, reusing the cached copy when inputs and code are unchanged.
   *
   * The plan analysis reads the target and every poster and packs tens of thousands of blocks, so
   * sharing one cached plan between `virtual:mosaic`, `virtual:portrait-slots`,
   * `virtual:wall-frames` and `virtual:portrait-meta` removes both the duplicate work inside one
   * build and the repeat work across builds.
   */
  const ensurePlan = (): Promise<MosaicPlan> => (planPromise ??= ensurePosters().then(async () => {
    const key = cacheKeyOf('mosaic-plan-v1', await fingerprint())
    const cached = await readCacheJson<MosaicPlan>(MOSAIC_PLAN_CACHE, key)
    if (cached !== null) return cached
    const plan = await generateMosaic(PACKAGE_ROOT)
    await writeCacheJson(MOSAIC_PLAN_CACHE, key, plan)
    return plan
  }).catch((error) => {
    planPromise = null
    throw error
  }))

  /**
   * Plans the portrait and renders its assets once per asset set.
   *
   * Awaits the encodes first: the plan samples `posters-source/` and the renderer reads
   * `src/generated/`, so neither may run before the encodes exist.
   */
  const ensureMosaic = (): Promise<MosaicBundle> => (mosaic ??= ensurePlan().then(async (plan) => {
    const key = await fingerprint()
    if (await readCacheJson<{ generated: boolean }>(PORTRAIT_ASSETS_CACHE, key) !== null
      && await portraitFilesExist()) {
      if (process.env.PORTRAIT_ASSETS_VERBOSE === '1') {
        console.log('portrait assets: reused files already in src/generated/')
      }
      return { plan, assets: reusePortraitAssets(plan) }
    }
    const assets = await generatePortraitAssets(PACKAGE_ROOT, {
      posters: plan.data.posters.map((poster) => poster.id),
      blocks: plan.blocks,
      size: plan.size,
      source: plan.data,
    })
    await writeCacheJson(PORTRAIT_ASSETS_CACHE, key, { generated: true })
    return { plan, assets }
  }))

  /**
   * Content fingerprint of everything the poster-wall derivatives depend on.
   *
   * The source modules, both artwork directories, the site poster queue, the registry files and
   * the constants that shape the output all participate, so a cache hit can only come from
   * identical inputs — regardless of file mtimes or the machine that built it.
   */
  const fingerprint = (): Promise<string> => (fingerprintPromise ??= (async () => {
    const hash = createHash('sha256')
    /** Appends one labelled part so part boundaries cannot collide. */
    const add = (value: string | Uint8Array): void => {
      hash.update(value)
      hash.update('\0')
    }
    add('poster-wall-build-v1')
    add(await codeVersion())
    add(String(PORTRAIT_IMAGE_WIDTH))
    add(String(PORTRAIT_TILE_LEVEL_WIDTH))
    add(`${PORTRAIT_TILE_GRID.columns}x${PORTRAIT_TILE_GRID.rows}`)
    add(String(WHOLE_BANDS))
    add(JSON.stringify(FLIGHT_OPTIONS))
    add(JSON.stringify(MOSAIC_MOTION))
    for (const directory of [MOSAIC_SOURCE_DIR, SOURCE_DIR]) {
      const absolute = path.join(PACKAGE_ROOT, directory)
      for (const file of await listFilesDeep(absolute)) {
        add(path.relative(PACKAGE_ROOT, file))
        add(await readFile(file))
      }
    }
    const siteFiles = await readdir(SITE_POSTER_DIR).catch(() => [] as string[])
    for (const file of siteFiles.filter((name) => QUEUE_IMAGE.test(name)).sort()) {
      add(`site/${file}`)
      add(await readFile(path.join(SITE_POSTER_DIR, file)))
    }
    for (const kind of listWallPosterKinds(REPO_ROOT)) {
      add(`${kind.id}:${kind.src}:${kind.posterKey}:${kind.aspect}`)
      add(await readFile(kind.file).catch(() => Buffer.alloc(0)))
    }
    for (const file of REGISTRY_FILES) {
      add(file)
      add(await readFile(path.join(REPO_ROOT, file)).catch(() => Buffer.alloc(0)))
    }
    return hash.digest('hex')
  })())

  /**
   * Content key for stream prebake IDB: portrait inputs + bake timeline/schema.
   *
   * Travel/pan are excluded (canonical bake). Poster + mosaic-target files drive the hash.
   */
  const assemblyCacheFingerprint = async (): Promise<string> => {
    const base = await fingerprint()
    const kinds = listWallPosterKinds(REPO_ROOT)
      .map((kind) => `${kind.id}:${kind.src}:${kind.aspect}`)
      .join(',')
    const parts = [
      'assembly-stream',
      `schema:${ASSEMBLY_CACHE_SCHEMA}`,
      `fps:${LAB_ANIMATION_FPS}`,
      `fill:${MOSAIC_MOTION.fillSeconds}`,
      `density:${MOSAIC_MOTION.flightEdgeDensity}`,
      base,
      kinds,
    ]
    return createHash('sha1').update(parts.join('|')).digest('hex')
  }

  /**
   * Builds `virtual:posters` from the site wall kinds, plus mosaic artwork for filled slots.
   */
  const wallPosterModuleSource = async (): Promise<string> => {
    await ensurePosters()
    const mosaic = await generateMosaicPosters(PACKAGE_ROOT)
    const kinds = listWallPosterKinds(REPO_ROOT)
    const imports: string[] = []
    const rows = kinds.map((kind, index) => {
      imports.push(`import wall${index} from ${JSON.stringify(`/@fs${kind.file}`)}`)
      return `  { id: ${JSON.stringify(kind.id)}, title: ${JSON.stringify(kind.title)}, posterKey: ${JSON.stringify(kind.posterKey)}, aspect: ${kind.aspect}, src: wall${index} },`
    })
    const mosaicRows = mosaic.map((entry, index) => {
      imports.push(`import mosaic${index} from ${generatedImport(wallFile(entry.id))}`)
      const detail = entry.hasDetail
        ? (imports.push(`import mosaicDetail${index} from ${generatedImport(detailFile(entry.id))}`), `, srcHigh: mosaicDetail${index}`)
        : ''
      return `  { id: ${JSON.stringify(entry.id)}, title: ${JSON.stringify(entry.title)}, aspect: ${entry.aspect}, src: mosaic${index}${detail} },`
    })
    return [
      '// Generated by scripts/vite-plugin.ts from the site poster queue — do not edit.',
      ...imports,
      '',
      'export const posters = [',
      ...rows,
      ']',
      'export const mosaicPosters = [',
      ...mosaicRows,
      ']',
      '',
    ].join('\n')
  }

  /** Whether every rendered portrait file the module imports is on disk and non-empty. */
  const portraitFilesExist = async (): Promise<boolean> => {
    const required = [PORTRAIT_FILES.image, PORTRAIT_FILES.intro]
    for (let row = 0; row < PORTRAIT_TILE_GRID.rows; row += 1) {
      for (let column = 0; column < PORTRAIT_TILE_GRID.columns; column += 1) {
        required.push(portraitTileFile(column, row))
      }
    }
    const present = await Promise.all(required.map((file) =>
      stat(path.join(PACKAGE_ROOT, OUTPUT_DIR, file))
        .then((info) => info.size > 0, () => false)))
    return present.every(Boolean)
  }

  /** Builds the module text, importing the assets so Vite resolves and hashes them. */
  const buildModuleSource = async (): Promise<string> => {
    const { plan, assets } = await ensureMosaic()
    // The assets are real imports for the same reason the posters are: a missing file then fails
    // the build instead of shipping a 404, and production gets a content hash. Tiles are imported
    // the same way but only fetched when the runtime asks for one, which is what keeps a zoomed-in
    // view from downloading the whole high-resolution portrait.
    const lines = [
      `import imageUrl from ${generatedImport(assets.image)}`,
      `import introUrl from ${generatedImport(assets.intro)}`,
    ]
    assets.tiles.forEach((tile, index) => {
      lines.push(`import tile${index} from ${generatedImport(tile.file)}`)
    })
    return mosaicModuleSource(plan.data, {
      imports: lines.join('\n'),
      image: 'imageUrl',
      intro: 'introUrl',
      tiles: assets.tiles.map((tile, index) => ({
        url: `tile${index}`,
        x: tile.x,
        y: tile.y,
        width: tile.width,
        height: tile.height,
      })),
      introMs: FLIGHT_OPTIONS.frames * FLIGHT_OPTIONS.frameDelayMs,
      margin: FLIGHT_OPTIONS.margin,
    })
  }

  /**
   * Returns the module text, reusing the cached render when the inputs are unchanged.
   *
   * The cache stores the *text*, not the plan: the plan is embedded in it, so one file is the whole
   * result of the expensive step.
   */
  const moduleSource = (): Promise<string> => (moduleText ??= (async () => {
    try {
      // Module format v3 includes code and content fingerprints in its cache key.
      const key = 'v3-' + await fingerprint()
      const cached = await readCacheText(CACHE_FILE, key)
      // The cache holds the module *text*, which imports the rendered files by path. The poster step
      // rebuilds `src/generated/` on every start, so a matching fingerprint is not enough: the files
      // the text refers to have to still be there.
      if (cached !== null && await portraitFilesExist()) {
        if (process.env.PORTRAIT_ASSETS_VERBOSE === '1') console.log('portrait assets: reused the cached render')
        return fromPortableText(cached)
      }
      const text = await buildModuleSource()
      await writeCacheText(CACHE_FILE, key, toPortableText(text))
      return text
    } catch (error) {
      // Drop the rejected promise so the next click can retry after a transient failure
      // (e.g. a cache write that could not create its directory).
      moduleText = null
      throw error
    }
  })())

  /** Drops both caches and tells the page to reload (the module text is unchanged). */
  const invalidate = (server: ViteDevServer, resolvedId: string): void => {
    const module = server.moduleGraph.getModuleById(resolvedId)
    if (module !== undefined) server.moduleGraph.invalidateModule(module)
    server.ws.send({ type: 'full-reload' })
  }

  return {
    name: 'poster-wall',
    /** Lets Vite read generated artwork that lives inside this package. */
    config: () => ({
      server: {
        fs: { allow: [PACKAGE_ROOT, REPO_ROOT] },
      },
    }),
    /**
     * Encodes the poster artwork up front, because the wall paints on load.
     *
     * The portrait is deliberately *not* built here: rendering its tiles and animations takes tens
     * of seconds on the real artwork, and the app only imports `virtual:mosaic` when someone
     * presses the button. Building it lazily keeps `vp run dev` fast; a production build loads it
     * as part of the bundle, and reuses the content-keyed caches when nothing changed.
     */
    buildStart: async () => {
      posters = null
      mosaic = null
      moduleText = null
      metaText = null
      slotsText = null
      framesText = null
      planPromise = null
      assemblyCacheText = null
      fingerprintPromise = null
      await ensurePosters()
    },
    resolveId: (id) => {
      if (id === POSTERS_ID) return POSTERS_RESOLVED
      if (id === MOSAIC_ID) return MOSAIC_RESOLVED
      if (id === META_ID) return META_RESOLVED
      if (id === FRAMES_ID) return FRAMES_RESOLVED
      if (id === SLOTS_ID) return SLOTS_RESOLVED
      if (id === ASSEMBLY_CACHE_ID) return ASSEMBLY_CACHE_RESOLVED
      return null
    },
    load: async (id) => {
      if (id === POSTERS_RESOLVED) return wallPosterModuleSource()
      if (id === MOSAIC_RESOLVED) return moduleSource()
      if (id === META_RESOLVED) {
        // The plan alone: reading the artwork takes a couple of seconds, rendering its assets takes
        // minutes, and this module exists precisely to avoid the second.
        metaText ??= ensurePlan().then((plan) => [
          '// Generated by scripts/vite-plugin.ts from mosaic-source/ — do not edit.',
          `export const meta = ${JSON.stringify(planGeometry(plan))}`,
          '',
        ].join('\n'))
        return metaText
      }
      if (id === FRAMES_RESOLVED) {
        framesText ??= ensurePlan().then(async (plan) => {
          const { rows, aspect } = planGeometry(plan)
          const key = cacheKeyOf('wall-frames-v1', await fingerprint(), planDigest(plan), rows, aspect)
          const file = path.join(WALL_FRAMES_CACHE_DIR, `wall-frames-${key}.bin`)
          const cached = await readBinaryCacheMeta<{ bytes: number }>(file, key)
          if (cached !== null) {
            if (process.env.PORTRAIT_ASSETS_VERBOSE === '1') console.log('wall frames: reused the cached bake')
            return `import url from ${JSON.stringify(file + '?url')}; export { url }; export const bytes = ${cached.bytes}`
          }
          const { bakeWallFrames } = await import('./bake-wall-frames')
          const { asset, bytes } = bakeWallFrames(planSlots(plan), rows, aspect)
          await writeBinaryCache(file, key, asset, { bytes })
          const base = path.basename(file)
          await pruneCacheDirectory(WALL_FRAMES_CACHE_DIR, new Set([base, `${base}.json`]))
          return `import url from ${JSON.stringify(file + '?url')}; export { url }; export const bytes = ${bytes}`
        }).catch((error) => {
          framesText = null
          throw error
        })
        return framesText
      }
      if (id === SLOTS_RESOLVED) {
        slotsText ??= ensurePlan().then(async (plan) => {
          const key = cacheKeyOf('portrait-slots-v1', await fingerprint(), planDigest(plan))
          const cached = await readCacheText(SLOTS_CACHE, key)
          if (cached !== null) {
            if (process.env.PORTRAIT_ASSETS_VERBOSE === '1') console.log('portrait slots: reused the cached module')
            return fromPortableText(cached)
          }
          const slots = planSlots(plan)
          slots.queue = await analyseAssemblyQueue()
          const text = [
            '// Generated by scripts/vite-plugin.ts from mosaic-source/ and the poster queue — do not edit.',
            `export const slots = ${JSON.stringify(slots)}`,
            '',
          ].join('\n')
          await writeCacheText(SLOTS_CACHE, key, toPortableText(text))
          return text
        }).catch((error) => {
          slotsText = null
          throw error
        })
        return slotsText
      }
      if (id === ASSEMBLY_CACHE_RESOLVED) {
        assemblyCacheText ??= assemblyCacheFingerprint().then((key) => [
          '// Generated by scripts/vite-plugin.ts — do not edit.',
          `export const assemblyCacheSchema = ${ASSEMBLY_CACHE_SCHEMA}`,
          `export const assemblyContentFingerprint = ${JSON.stringify(key)}`,
          '',
        ].join('\n'))
        return assemblyCacheText
      }
      return null
    },
    configureServer: (server) => {
      attachLabExportApi(server)
      const artworkDir = path.join(PACKAGE_ROOT, SOURCE_DIR)
      const targetDir = path.join(PACKAGE_ROOT, MOSAIC_SOURCE_DIR)
      /**
       * Rebuilds after an artwork change and forces a reload: the module text and file names stay
       * the same, so nothing else would tell the page to pick up new pixels.
       */
      const onArtworkChange = (file: string): void => {
        const resolved = path.resolve(file)
        const kindInputs = wallPosterKindInputs(REPO_ROOT)
        const kindChanged = kindInputs.some((input) => resolved === input || resolved.startsWith(`${input}${path.sep}`))
        if (!resolved.startsWith(artworkDir) && !resolved.startsWith(SITE_POSTER_DIR) && !kindChanged) return
        posters = null
        mosaic = null
        moduleText = null
        metaText = null
        slotsText = null
        assemblyCacheText = null
        framesText = null
        planPromise = null
        fingerprintPromise = null
        invalidate(server, FRAMES_RESOLVED)
        invalidate(server, SLOTS_RESOLVED)
        invalidate(server, META_RESOLVED)
        invalidate(server, POSTERS_RESOLVED)
        invalidate(server, ASSEMBLY_CACHE_RESOLVED)
      }
      /** The target portrait is an input of the portrait only; the wall does not change. */
      const onTargetChange = (file: string): void => {
        if (!path.resolve(file).startsWith(targetDir)) return
        mosaic = null
        moduleText = null
        metaText = null
        slotsText = null
        assemblyCacheText = null
        framesText = null
        planPromise = null
        fingerprintPromise = null
        invalidate(server, FRAMES_RESOLVED)
        invalidate(server, SLOTS_RESOLVED)
        invalidate(server, META_RESOLVED)
        invalidate(server, MOSAIC_RESOLVED)
        invalidate(server, ASSEMBLY_CACHE_RESOLVED)
      }
      server.watcher.add(SITE_POSTER_DIR)
      for (const input of wallPosterKindInputs(REPO_ROOT)) server.watcher.add(input)
      for (const directory of [artworkDir, targetDir]) server.watcher.add(directory)
      for (const event of ['add', 'change', 'unlink'] as const) {
        server.watcher.on(event, onArtworkChange)
        server.watcher.on(event, onTargetChange)
      }
    },
  }
}
