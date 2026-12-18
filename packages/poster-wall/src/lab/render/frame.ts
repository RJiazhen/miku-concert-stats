/**
 * 帧绘制：绘制逻辑的**唯一入口**。
 *
 * 分成两个步骤，职责清晰：
 *
 * 1. `setupFrame(input)` —— 把表单归一化、按需重建取景/海报计划，返回一份**只读的布置**。
 *    昂贵（约 1 秒）且只在影响计划的参数变化时才重做。它同时给出总帧数，页面据此算进度。
 * 2. `renderFrame({ canvas, setup, view })` —— 只画画。**视野由调用方传入**，这个函数内部
 *    没有任何相机逻辑：它拿到的 `view` 已经包含了这一帧的 zoom、pan 和可见矩形。
 *
 * 画面里**没有墙**：画布每帧清成透明，背景交给舞台的底色。屏幕上只有成品图、飞行中的海报，
 * 以及开场画框里那几张即将飞散的墙上海报。读数由 `renderFrame` 的返回值带回。
 */

import { drawPortraitLayers } from '../../wall/mosaic'
import type { PosterPlan } from '../data/build-plan'
import { pictureWorldHeight } from '../data/picture'
import { maskPixelsPerRow } from './portrait-pass'
import { paintWebGLPosters } from './webgl-posters'
import { fullCanvasPixelRatio, POSTER_FILL } from '../../wall/config'
import type { PosterImages } from '../../wall/images'
import type { OffscreenSurface } from '../../wall/offscreen'
import type { Poster, ViewportSize } from '../../wall/types'
import type { AnimationInfo } from '../shared/animation-data'
import type { FramePosters } from '../data/posters'
import type { SlotPlan } from '../../../scripts/mosaic'
import { computePosterFrame, currentPlan, planEpochNow, rebuildPosters, rebuildPostersAsync } from '../data/posters'
import {
  LAB_DEFAULTS,
  placeAssemblyLayout,
  freeCameraFor,
  type Framing,
  type FramingOverride,
  type LabScene,
  type Picture,
  pictureCentreForStartPan,
} from '../scene'
import type { CameraLike, View } from '../shared/camera'
import { rowHeightFor } from '../../wall/config'
import { DESIGN_VIEWPORT } from '../shared/viewport'
import { normalizeOptions, type Options, type RawOptions } from '../shared/normalize'
import { labTotalFramesOf } from '../shared/timeline'
import {
  lodCellPxRefOf,
  lodConfigFromOptions,
  lodLevelOf,
  lodPaintPlanOf,
  smoothstep01,
  type LodKind,
} from '../../wall/lod'
import {
  createFilledTierCache,
  type FilledTierCache,
} from './filled-tier-cache'
import type { WorldBounds } from './filled-layer'
import { tierCapsFromPlan } from './tier-caps'
import { drawPoster } from './poster'
import { paintViewFrame } from './view-frame'

/** A small reveal mask in picture coordinates, independent of camera motion and DPR. */
const createReveal = (slots: PosterPlan['slots'], width: number, height: number) => {
  const mask = document.createElement('canvas')
  mask.width = Math.ceil(width)
  mask.height = Math.ceil(height)
  const brush = mask.getContext('2d')!
  brush.fillRect(0, 0, mask.width, mask.height)
  const arrivals = [...slots].sort((a, b) => a.fillAt - b.fillAt)
  let next = 0
  /** Expand by one row to cover narrow gaps, leaving the stills to define the silhouette. */
  return (progress: number, left: number, top: number, scale: number) => {
    if (next && arrivals[next - 1]!.fillAt > progress) {
      brush.fillRect(0, 0, mask.width, mask.height)
      next = 0
    }
    while (next < arrivals.length && arrivals[next]!.fillAt <= progress) {
      const slot = arrivals[next++]!
      brush.clearRect(
        (slot.x - slot.width / 2 - left) * scale - maskPixelsPerRow,
        (slot.y - slot.height / 2 - top) * scale - maskPixelsPerRow,
        slot.width * scale + 2 * maskPixelsPerRow, slot.height * scale + 2 * maskPixelsPerRow,
      )
    }
    return mask
  }
}

const reveals = new WeakMap<object, ReturnType<typeof createReveal>>()

/** World-space stream layer blit (pan-free bake; live view transform applies). */
export type StreamLayerBlit = {
  surface: OffscreenSurface
  bounds: WorldBounds
  /**
   * Extra world translation when live assembly offset differs from bake origin
   * (`assemblyWorldOffsetOf(live) - bakeOffset`).
   */
  worldOffset?: { x: number; y: number }
}

/** 正向播放分档 filled 底图；计划重建或离开门闩时清空。 */
let tierCache: FilledTierCache | null = null
/** 与 `tierCache` 绑定的计划槽位数。 */
let tierCacheSlotCount = -1
/** 当前计划的五档 cap；计划重建时重算。 */
let tierCaps: [number, number, number, number, number] | null = null

export const clearFrameCache = () => {
  tierCache?.clear()
  tierCache = null
  tierCacheSlotCount = -1
  tierCaps = null
}

/** 一帧需要的静态输入：图源与固定几何。 */
export type FrameSource = {
  remote?: { plan: AnimationInfo['plan']; frame: FramePosters }
  /** 墙上海报的元数据（长宽比等），与展示页共用。 */
  posters: readonly Poster[]
  /**
   * Mosaic artwork for filled slots, keyed by slot poster id.
   *
   * The wall queue can use tour ids, so filled slots look these up separately.
   * When omitted, filled slots keep resolving artwork from `posters`.
   */
  slotArtwork?: readonly Poster[]
  /** 成品图槽位计划。 */
  slotPlan: SlotPlan
  /** 成品图的固定几何。 */
  picture: Picture
}

/** 布置一帧的输入：表单（+ 可选地覆盖视口 / 起止取景）。 */
export type SetupInput = FrameSource & {
  /** 页面表单的原始值，未归一化。 */
  form: RawOptions
  /**
   * 覆盖逻辑视口。
   *
   * lab 页面默认不传（用 `DESIGN_VIEWPORT`）；showcase 根页面传入真实窗口尺寸。
   */
  viewport?: ViewportSize
  /**
   * 注入起止 zoom/pan（任意位置/缩放切入拼接）。
   *
   * 进入缓存键，换视野必重建计划与 opening 匹配。
   */
  framingOverride?: FramingOverride
  /**
   * 进入拼接时冻结的行漂移；写入 `LabScene.travel`，供墙格枚举对齐。
   */
  travel?: ReadonlyMap<number, number>
  /** Shared by the site and default lab playback. */
  frames?: import('../../wall/wall-frames').WallFrames
  /**
   * 优先把装饰模拟到该帧再出画；其余 idle 续跑。
   *
   * 测试与同步路径可省略（完整 `buildPlan`）。
   */
  priorityFrame?: number
  /** 装饰分片推进后回调（通常触发重绘）。 */
  onPlanProgress?: () => void
}

/** 布置的结果：一份只读的、可复用的计划。 */
export type FrameSetup = {
  /** 归一化之后的参数。 */
  options: Options
  /** 逻辑视口：镜头、取景、海报行高都按它算，与预览区域大小无关。 */
  viewport: ViewportSize
  scene: LabScene
  framing: Framing
  /** 动画相机（自由视野只是另一台相机，不改变这里）。 */
  camera: CameraLike
  /** 整段动画的帧数。 */
  totalFrames: number
  /** 完成这次布置花了多久（命中缓存时接近 0）。 */
  setupMs: number
}

/** 绘制一帧的输入。 */
export type PaintInput = FrameSource & {
  canvas: HTMLCanvasElement | OffscreenSurface
  images: PosterImages
  setup: FrameSetup
  /**
   * 这一帧的视野。
   *
   * **由调用方算好并传入**：绘制层不再决定相机在哪里，只决定"看得见的东西怎么画"。
   */
  view: View
  /** Backing pixels per logical viewport unit. */
  pixelRatio?: number
  /**
   * 强制色块 LOD（测试 / 诊断）。默认自由视野与动画预览共用 `LOD_PX` 判定。
   */
  previewLod?: boolean
  /**
   * 是否处于「动画顺序正向播放」（非自由视野）。
   * 为 true 时才启用分档 filled 底图；scrub / 暂停 / 自由视野走逐格旧路径。
   */
  forwardPlay?: boolean
  /** Site playback can present the fixed field on a dedicated WebGL surface. */
  directPlayback?: boolean
  /** Reuse the decoded stills for distant landed slots, underneath live flights. */
  portrait?: { solid: HTMLImageElement; image: ImageBitmap | HTMLImageElement }
  /** 跳过墙飞 stream（由 `streamLayer` 合成时使用）。 */
  skipStream?: boolean
  /** 跳过开场飞散（stream 层 bake 时使用）。 */
  skipOpening?: boolean
  /** 跳过已填槽绘制（stream 层 bake 时使用）。 */
  skipFilled?: boolean
  /**
   * 已烘焙的 stream 飞行层（世界空间 mip）。
   * 在世界变换内按 `bounds`（+ optional offset）blit。
   */
  streamLayer?: StreamLayerBlit | OffscreenSurface | null
}

/** 一帧画完之后回传的读数。 */
export type FrameReport = {
  /** 整段动画共多少帧。 */
  totalFrames: number
  /** 归一化之后的参数，页面可用于显示。 */
  options: Options
  /** 这一帧的视野（相机给什么就画什么，原样带回来方便读数）。 */
  view: View
  /** 逻辑视口（固定 16:9），读数用。 */
  viewport: ViewportSize
  /** Actual backing resolution in physical pixels. */
  backing: { width: number; height: number }
  /** Actual tier and blend passed to the renderer. Tier numbers start at one. */
  lod: { tier: number; kind: LodKind; logicalHeight: number; pixelHeight: number; imageAlpha: number }
  /** 实际画出来的海报数（成品图 + 飞行）。 */
  drawn: number
  /** 其中飞行中的海报数量（含开场飞散）。 */
  flying: number
  /** 成品图已填的槽位数。 */
  filled: number
  /** `computePosterFrame` 耗时（毫秒）。 */
  computeMs: number
  /** canvas 填充耗时（毫秒，不含 compute）。 */
  paintMs: number
  /**
   * 动画相机这一帧的视野（世界矩形）。
   *
   * 只有自由视野下才画出来的那个取景框用的就是它；正常预览时它等于 `view.box`。
   */
  animatedBox: { left: number; top: number; right: number; bottom: number }
  /** 行几何（一张海报多大由它的行高决定，页面的读数要用）。 */
  scene: LabScene
  framing: Framing
}

/** 缓存的布置结果：只有影响计划的输入变了才重建。 */
type Cache = {
  key: string
  setup: FrameSetup
}

let cache: Cache | null = null

/**
 * 判断这次布置能不能复用上一次的结果。
 *
 * 只把**会改变计划**的量放进键：图源、视口、成品图几何、以及全部装配参数。
 * 预览相机（自由视野的四个字段）刻意不在其中——它只换镜头，不换计划。
 */
const cacheKeyOf = (input: SetupInput, options: Options, viewport: ViewportSize): string => {
  const picture = input.picture
  // 预览字段（自由视野 / 框外也画 / 近距半径圆 / 绘制 LOD）只换镜头或绘制，不换计划。
  const {
    freeView: _freeView,
    freeze: _freeze,
    freeX: _freeX,
    freeY: _freeY,
    showOffscreen: _showOffscreen,
    showNearMatchRadius: _showNearMatchRadius,
    showFarView: _showFarView,
    lodGatePx1: _lodGatePx1,
    lodGatePx2: _lodGatePx2,
    lodGatePx3: _lodGatePx3,
    lodGatePx4: _lodGatePx4,
    lodGatePx5: _lodGatePx5,
    lodKind1: _lodKind1,
    lodKind2: _lodKind2,
    lodKind3: _lodKind3,
    lodKind4: _lodKind4,
    lodKind5: _lodKind5,
    lodBakePx1: _lodBakePx1,
    lodBakePx2: _lodBakePx2,
    lodBakePx3: _lodBakePx3,
    lodBakePx4: _lodBakePx4,
    lodBakePx5: _lodBakePx5,
    lodBlendPx: _lodBlendPx,
    ...planOptions
  } = options
  const framingOverride = input.framingOverride
  const travelKey = input.travel === undefined
    ? ''
    : [...input.travel.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([row, value]) => `${row}:${value.toFixed(3)}`)
      .join(',')
  const startPanForKey = framingOverride?.startPan
    ?? { x: options.startX, y: options.startY }
  const centre = picture.centre ?? pictureCentreForStartPan(startPanForKey, rowHeightFor(viewport))
  return [
    picture.rows, picture.aspect,
    centre.x, centre.y,
    viewport.width, viewport.height,
    JSON.stringify(planOptions),
    input.slotPlan.levels, input.slotPlan.size[0], input.slotPlan.size[1],
    framingOverride?.startZoom ?? '',
    framingOverride?.targetZoom ?? '',
    framingOverride?.startPan?.x ?? '',
    framingOverride?.startPan?.y ?? '',
    framingOverride?.endPan?.x ?? '',
    framingOverride?.endPan?.y ?? '',
    travelKey,
    input.frames ? 'compiled' : 'live',
  ].join('|')
}

/**
 * 布置一帧：归一化表单，按需重建取景/海报计划。
 *
 * 命中缓存时几乎零成本，所以页面可以在每次重绘前都调一次。
 */
export const setupFrame = (input: SetupInput): FrameSetup => {
  const started = performance.now()
  // 1. 归一化：页面传什么原样收，区间与缺省都交给归一化器。
  const options = normalizeOptions(input.form)
  // 2. 逻辑视口固定 16:9：换窗口不会改行高、取景或镜头，只会改它显示多大。
  const viewport = input.viewport ?? DESIGN_VIEWPORT
  const key = cacheKeyOf(input, options, viewport)
  if (cache !== null && cache.key === key && currentPlan()?.fixed?.frames === input.frames) {
    // 计划没变，但预览参数可能变了：把这一帧的 options 换上去再返回。
    cache.setup.options = options
    return cache.setup
  }

  const settings = { ...LAB_DEFAULTS, ...options }
  const { pictureCentre, planOptions, scene, framing, camera } = placeAssemblyLayout(
    input,
    settings,
    viewport,
  )
  rebuildPosters(
    {
      scene,
      camera,
      viewport,
      slotPlan: input.slotPlan,
      options: planOptions,
      pictureCentre,
      frames: input.frames,
    },
    input.priorityFrame != null
      ? { priorityFrame: input.priorityFrame, onProgress: input.onPlanProgress }
      : undefined,
  )
  clearFrameCache()
  const plan = currentPlan()
  const totalFrames = input.frames ? input.frames.count + 1 : labTotalFramesOf(plan?.durationSeconds ?? 1)
  const setup: FrameSetup = {
    options: planOptions,
    viewport,
    scene,
    framing,
    camera,
    totalFrames,
    setupMs: performance.now() - started,
  }
  cache = { key, setup }
  return setup
}

/**
 * Builds the assembly plan in short slices, then stores the same setup `setupFrame` would.
 *
 * Returns null when a newer plan was adopted while this build was paused.
 *
 * @param input Posters, slots, picture, and form
 */
export const setupFrameAsync = async (input: SetupInput): Promise<FrameSetup | null> => {
  if (input.frames) return setupFrame(input)
  const started = performance.now()
  const options = normalizeOptions(input.form)
  const viewport = input.viewport ?? DESIGN_VIEWPORT
  const key = cacheKeyOf(input, options, viewport)
  if (cache !== null && cache.key === key) {
    cache.setup.options = options
    return cache.setup
  }

  const settings = { ...LAB_DEFAULTS, ...options }
  const { pictureCentre, planOptions, scene, framing, camera } = placeAssemblyLayout(
    input,
    settings,
    viewport,
  )
  const epoch = planEpochNow()
  const report = await rebuildPostersAsync(
    {
      scene,
      camera,
      viewport,
      slotPlan: input.slotPlan,
      options: planOptions,
      pictureCentre,
    },
    epoch,
  )
  if (report === null) return null
  clearFrameCache()
  const plan = currentPlan()
  const totalFrames = labTotalFramesOf(plan?.durationSeconds ?? 1)
  const setup: FrameSetup = {
    options: planOptions,
    viewport,
    scene,
    framing,
    camera,
    totalFrames,
    setupMs: performance.now() - started,
  }
  cache = { key, setup }
  return setup
}

/**
 * 选一台相机：自由视野勾上时换预览相机，否则用动画相机。
 *
 * 这是"视野来自哪里"的唯一决策点，页面只调它然后 `viewAt`。
 */
export const cameraForView = (setup: FrameSetup): CameraLike =>
  setup.options.freeView
    ? freeCameraFor(setup.framing, setup.options, setup.viewport)
    : setup.camera

/**
 * 画一帧。
 *
 * Cull to the visible portion of the animation before resolving artwork.
 */
export const renderFrame = (input: PaintInput): FrameReport => {
  const { canvas, images, setup, view } = input
  const pixelRatio = input.pixelRatio ?? 1
  const { scene, framing, options, totalFrames, viewport } = setup
  const localPlan = input.remote ? null : currentPlan()
  const plan = input.remote?.plan ?? localPlan
  if (plan === null) throw new Error('lab: 计划尚未构建')

  // 后备分辨率 = 逻辑视口 × pixelRatio。
  // canvas 的 CSS 尺寸不在这里设：那由页面的黑边布局决定（`aspect-ratio: 16/9`），
  // 绘制层只负责像素。
  const backingWidth = Math.max(1, Math.round(viewport.width * pixelRatio))
  const backingHeight = Math.max(1, Math.round(viewport.height * pixelRatio))
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth
    canvas.height = backingHeight
  }

  const rawContext = canvas.getContext('2d')
  if (rawContext === null) throw new Error('lab: canvas 没有 2d context')
  // 嵌套绘制函数会捕获这两份；显式收窄，避免 union canvas 下闭包丢 null 收窄。
  const context: CanvasRenderingContext2D = rawContext
  const activePlan = plan
  const ratio = backingWidth / Math.max(1, viewport.width)
  const deviceScale = ratio * view.zoom
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, viewport.width, viewport.height)

  // ---- 绘制 ----
  const started = performance.now()
  // 1. 拿这一帧的全部海报状态（数据层唯一入口）。
  const showOffscreen = setup.options.showOffscreen
  const freeView = setup.options.freeView
  const animated = setup.camera.viewAt(view.progress)
  // A free camera can inspect the animated frame from outside. Only the explicit
  // debug override may expose artwork beyond that frame.
  const clip = freeView && !showOffscreen
  const cullBox = clip ? {
    left: Math.max(view.box.left, animated.box.left),
    top: Math.max(view.box.top, animated.box.top),
    right: Math.min(view.box.right, animated.box.right),
    bottom: Math.min(view.box.bottom, animated.box.bottom),
  } : view.box
  const skipStream = input.skipStream === true || input.streamLayer != null
  const skipOpening = input.skipOpening === true
  const skipFilled = input.skipFilled === true
  const paintMode = (typeof window !== 'undefined'
    && typeof (window as Window & { __labPaintMode?: string }).__labPaintMode === 'string'
    ? (window as Window & { __labPaintMode?: string }).__labPaintMode
    : 'webgl2') ?? 'webgl2'
  const gpuField = input.directPlayback && localPlan?.fixed && paintMode === 'webgl2'
    && !freeView && !skipStream && !skipFilled && !input.slotArtwork
  const posters = input.remote?.frame ?? computePosterFrame(view.progress, {
    gpuField,
    showOffscreen,
    cullBox,
    fastPath: input.previewLod === true,
    skipStream,
    skipOpening,
  })
  const computeMs = performance.now() - started
  const paintT0 = performance.now()
  // 2. 成品图与海报：世界空间。背景是空的（上面那次 clearRect），这里不画墙。
  context.save()
  context.translate(viewport.width / 2 + view.pan.x * view.zoom, viewport.height / 2 + view.pan.y * view.zoom)
  context.scale(view.zoom, view.zoom)
  if (clip) {
    const { left, top, right, bottom } = animated.box
    context.beginPath()
    context.rect(left, top, right - left, bottom - top)
    context.clip()
  }

  let drawn = 0
  // Both cameras classify by logical height. Only texture sampling uses backing pixels.
  const logicalHeight = scene.rowHeight * view.zoom
  const naturalPosterPx = scene.rowHeight * deviceScale
  const lod = lodConfigFromOptions(options)
  /**
   * 消融测量开关（仅诊断）：`window.__labPaintMode`
   * - `full-serial`：原图 + 逐张
   * - `thumb-serial`：小图 + 逐张
   * - `thumb-batch`：小图 + 分桶；正向播放时额外走分档 filled 底图
   * - `thumb-batch-filled`：同 thumb-batch（兼容旧消融名）
   * - `no-tier-cache`：强制逐格，关掉分档底图
   */
  const useThumbs = paintMode !== 'full-serial'
  const useBatch = paintMode === 'webgl2' || paintMode === 'thumb-batch'
    || paintMode === 'thumb-batch-filled'
    || paintMode === 'no-tier-cache'
  const forwardPlay = input.forwardPlay === true && !freeView
  const allowTierCache = forwardPlay
    && useThumbs
    && !skipFilled
    && paintMode !== 'no-tier-cache'
    && paintMode !== 'full-serial'
    && paintMode !== 'thumb-serial'
  const posterPx = useThumbs ? logicalHeight : 1e9
  const tier = lodLevelOf(posterPx, lod)
  const lodPlan = useThumbs
    ? lodPaintPlanOf(posterPx, lod)
    : { solidUnderlay: false, imageAlpha: 1, imageLevel: 0 as const }

  const level = lodPlan.imageLevel
  const sampleHeight = level !== null && lod.kinds[level] === 'thumb'
    ? Math.min(naturalPosterPx, lod.bakeHeights[level]!)
    : naturalPosterPx
  const portrait = input.portrait
  const fixed = localPlan?.fixed
  const portraitUnderlay = input.directPlayback === true && !skipFilled && tier >= 3 && !!portrait && !!fixed
  const height = pictureWorldHeight(input.slotPlan, scene)
  const width = height * input.slotPlan.size[0] / input.slotPlan.size[1]
  const revealAlpha = smoothstep01((view.progress - 0.95) / 0.04)
  const gpuPortrait = gpuField && portrait
  const gpuCount = paintMode === 'webgl2' && !input.streamLayer
    ? paintWebGLPosters(context, {
      images, view, viewport, plan, frame: posters, sampleHeight, gpuField,
      portrait: gpuPortrait ? { ...portrait, width, height, reveal: revealAlpha } : undefined,
      skipFilled: skipFilled || portraitUnderlay,
      imageAlpha: lodPlan.imageAlpha,
      capacity: Math.max(1, input.posters.length + (input.slotArtwork?.length ?? 0)),
      filled: index => artworkForSlot(input, index),
      flying: index => artworkOf(input, index),
    })
    : null
  if (portraitUnderlay && (!gpuPortrait || gpuCount === null)) {
    const x = fixed.pictureCentre.x - width / 2
    const y = fixed.pictureCentre.y - height / 2
    const scale = maskPixelsPerRow / scene.rowHeight
    let reveal = reveals.get(activePlan.slots)
    if (!reveal) {
      reveal = createReveal(activePlan.slots, width * scale, height * scale)
      reveals.set(activePlan.slots, reveal)
    }
    const mask = reveal(view.progress, x, y, scale)
    context.save()
    drawPortraitLayers(context, { x, y, width, height }, portrait.image, portrait.solid, lodPlan.imageAlpha)
    // Ease out the reveal mask during the final settle so even isolated wisps are complete.
    context.globalCompositeOperation = 'destination-out'
    context.globalAlpha = 1 - revealAlpha
    context.drawImage(mask, x, y, mask.width / scale, mask.height / scale)
    context.restore()
  }
  if (gpuField && gpuCount === null) {
    // Rebuild both passes on the same frame after context loss or WebGL initialization failure.
    computePosterFrame(view.progress, { showOffscreen, cullBox, skipOpening })
  }
  if (typeof HTMLCanvasElement !== 'undefined' && import.meta.env?.DEV && canvas instanceof HTMLCanvasElement) {
    const backend = gpuCount === null ? 'canvas2d' : 'webgl2'
    if (canvas.dataset.assemblyRenderer !== backend) canvas.dataset.assemblyRenderer = backend
  }
  if (!allowTierCache) {
    tierCache?.clear()
  }

  /**
   * 正向播放：同步当前档底图并 blit；成功则返回已 stamp 集合，否则 null（改走逐格）。
   *
   * 含纯单色档（离屏 fillRect）；单色↔小图混合带不走此路径。
   */
  const blitFilledTier = (): ReadonlySet<number> | null => {
    if (!allowTierCache) return null
    const cellPxRef = lodCellPxRefOf(tier, lod)
    if (posterPx > cellPxRef + 0.5) return null
    if (tierCaps === null) {
      tierCaps = tierCapsFromPlan({
        slots: activePlan.slots,
        camera: setup.camera,
        rowHeight: scene.rowHeight,
        lod,
      })
    }
    if (tierCache === null || tierCacheSlotCount !== activePlan.slots.length) {
      tierCache?.clear()
      tierCache = createFilledTierCache({
        rowHeight: scene.rowHeight,
        caps: tierCaps,
      })
      tierCacheSlotCount = activePlan.slots.length
    }
    const stamped = tierCache.sync(
      activePlan.slots,
      posters.visibleFilled,
      (posterIndex) => artworkForSlot(input, posterIndex),
      images,
      posterPx,
      lod,
    )
    if (posterPx > tierCache.cellPx + 0.5) return null
    if (!tierCache.ready) return null
    tierCache.blit(context)
    drawn += tierCache.stampedCount
    return stamped
  }

  /**
   * 单色已填槽：世界坐标直接 fillRect（与飞行色块相同）。
   *
   * @param skipStamped 已由分档底图盖过的槽；`null` = 全画
   */
  const paintFilledSolid = (skipStamped: ReadonlySet<number> | null): void => {
    const buckets = new Map<string, number[]>()
    for (const slot of posters.visibleFilled) {
      if (skipStamped?.has(slot)) continue
      const record = activePlan.slots[slot]!
      const poster = artworkForSlot(input, record.poster)
      const fill = poster?.fill
      const tint = fill !== undefined
        ? `rgb(${fill[0]} ${fill[1]} ${fill[2]})`
        : POSTER_FILL
      const list = buckets.get(tint)
      const left = record.x - record.width / 2
      const top = record.y - record.height / 2
      if (list === undefined) buckets.set(tint, [left, top, record.width, record.height])
      else list.push(left, top, record.width, record.height)
    }
    context.globalAlpha = 1
    for (const [tint, list] of buckets) {
      context.fillStyle = tint
      for (let index = 0; index < list.length; index += 4) {
        context.fillRect(list[index]!, list[index + 1]!, list[index + 2]!, list[index + 3]!)
      }
      drawn += list.length / 4
    }
  }

  /**
   * 已填槽逐格画：烘焙高只用于 `sourceFor` 选单张小图；`imageAlpha` 用于单色过渡淡入。
   *
   * @param imageAlpha 图源叠加上的不透明度
   * @param imageLevel 取图档；`null` 时按 posterPx 常规选择
   * @param skipStamped 已由分档底图盖过的槽（只画 overflow）；`null` = 全画
   */
  const paintFilledSlots = (
    imageAlpha: number,
    imageLevel: 0 | 1 | 2 | 3 | 4 | null,
    skipStamped: ReadonlySet<number> | null,
  ): void => {
    if (imageAlpha <= 0.004) return
    if (!useBatch) {
      const imageOnly = {
        solidUnderlay: false,
        imageAlpha: 1,
        imageLevel,
      } as const
      for (const slot of posters.visibleFilled) {
        if (skipStamped?.has(slot)) continue
        const record = activePlan.slots[slot]!
        if (drawPoster({
          context,
          images,
          poster: artworkForSlot(input, record.poster),
          x: record.x,
          y: record.y,
          width: record.width,
          height: record.height,
          angle: 0,
          alpha: imageAlpha,
          deviceScale,
          posterPx: useThumbs ? posterPx : undefined,
          lod: useThumbs ? lod : undefined,
          // 单色垫底已由 paintFilledSolid 画过；这里只叠图，避免重复与 alpha 平方。
          paintPlan: imageLevel !== null ? imageOnly : undefined,
        })) drawn += 1
      }
      return
    }
    const buckets = new Map<number, number[]>()
    for (const slot of posters.visibleFilled) {
      if (skipStamped?.has(slot)) continue
      const record = activePlan.slots[slot]!
      const list = buckets.get(record.poster)
      const left = record.x - record.width / 2
      const top = record.y - record.height / 2
      if (list === undefined) buckets.set(record.poster, [left, top, record.width, record.height])
      else list.push(left, top, record.width, record.height)
    }
    for (const [posterIndex, list] of buckets) {
      const poster = artworkForSlot(input, posterIndex)
      if (poster === undefined) continue
      const source = useThumbs
        ? images.sourceFor(poster, posterPx, lod, imageLevel)
        : images.imageFor(poster)
      if (source === null) {
        const imageOnly = {
          solidUnderlay: false,
          imageAlpha: 1,
          imageLevel,
        } as const
        for (let index = 0; index < list.length; index += 4) {
          if (drawPoster({
            context,
            images,
            poster,
            x: list[index]! + list[index + 2]! / 2,
            y: list[index + 1]! + list[index + 3]! / 2,
            width: list[index + 2]!,
            height: list[index + 3]!,
            angle: 0,
            alpha: imageAlpha,
            deviceScale,
            posterPx: useThumbs ? posterPx : undefined,
            lod: useThumbs ? lod : undefined,
            paintPlan: imageLevel !== null ? imageOnly : undefined,
          })) drawn += 1
        }
        continue
      }
      context.globalAlpha = imageAlpha
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'low'
      for (let index = 0; index < list.length; index += 4) {
        context.drawImage(
          source,
          list[index]!,
          list[index + 1]!,
          list[index + 2]!,
          list[index + 3]!,
        )
        drawn += 1
      }
      context.globalAlpha = 1
    }
  }

  // ---- 已填槽：正向播放可用分档底图；过锐 / 非播放 → 逐格 ----
  // 单色垫底（含混合带里的单色层）优先 blit；混合带上的小图仍逐格叠 alpha。
  if (gpuCount === null && !skipFilled && !portraitUnderlay) {
    if (lodPlan.solidUnderlay) {
      const stamped = blitFilledTier()
      if (stamped === null) paintFilledSolid(null)
      else paintFilledSolid(stamped)
    }
    if (lodPlan.imageLevel !== null && lodPlan.imageAlpha > 0.004) {
      // A cached solid layer still needs the same image blend as the WebGL pass.
      if (lodPlan.solidUnderlay) {
        paintFilledSlots(lodPlan.imageAlpha, lodPlan.imageLevel, null)
      } else {
        const stamped = blitFilledTier()
        if (stamped === null) paintFilledSlots(lodPlan.imageAlpha, lodPlan.imageLevel, null)
        else paintFilledSlots(lodPlan.imageAlpha, lodPlan.imageLevel, stamped)
      }
    } else if (!lodPlan.solidUnderlay) {
      paintFilledSlots(1, null, null)
    }
  }

  /**
   * Draws one flight poster at its current place in the stack.
   *
   * @param at Frame index
   */
  const paintFlightOne = (at: number): void => {
    if (drawPoster({
      context,
      images,
      poster: artworkOf(input, posters.poster[at]!),
      x: posters.x[at]!,
      y: posters.y[at]!,
      width: posters.width[at]!,
      height: posters.height[at]!,
      angle: 0,
      alpha: posters.alpha[at]!,
      deviceScale,
      posterPx: useThumbs ? posterPx : undefined,
      lod: useThumbs ? lod : undefined,
    })) drawn += 1
  }

  /**
   * Paints one stacking layer in encounter order.
   *
   * Generated flying posters use layer 1 and the starting poster wall uses layer 0.
   * Reuse the same artwork across nonadjacent flights without reordering them.
   *
   * @param layer 0 draws the starting poster wall; 1 draws generated flights
   */
  const paintFlightLayer = (layer: number): void => {
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'low'
    // Resolve each source once per frame while preserving the exact stacking order.
    const styles: Array<{ source: CanvasImageSource | null; tint: string | null } | undefined> = []
    for (let at = 0; at < posters.count; at++) {
      if (posters.layer[at] !== layer || posters.alpha[at]! <= 0.004) continue
      if (!useBatch || posters.alpha[at]! < 0.999) {
        paintFlightOne(at)
        continue
      }
      const index = posters.poster[at]!
      let style = styles[index]
      if (!style) {
        const poster = artworkOf(input, index)
        if (!poster) continue
        const source = lodPlan.imageAlpha > 0.004
          ? images.sourceFor(poster, posterPx, lod, lodPlan.imageLevel)
          : null
        const tint = lodPlan.solidUnderlay
          ? (poster.fill ? `rgb(${poster.fill[0]} ${poster.fill[1]} ${poster.fill[2]})` : POSTER_FILL)
          : null
        style = styles[index] = { source, tint }
      }
      if (!style.source && !style.tint) {
        paintFlightOne(at)
        continue
      }
      const width = posters.width[at]!
      const height = posters.height[at]!
      const left = posters.x[at]! - width / 2
      const top = posters.y[at]! - height / 2
      if (style.tint) {
        context.fillStyle = style.tint
        context.fillRect(left, top, width, height)
      }
      if (style.source) {
        if (lodPlan.imageAlpha !== 1) context.globalAlpha = lodPlan.imageAlpha
        context.drawImage(style.source, left, top, width, height)
        if (lodPlan.imageAlpha !== 1) context.globalAlpha = 1
      }
      drawn++
    }
  }

  if (gpuCount === null) {
    paintFlightLayer(0)
    paintFlightLayer(1)
  } else {
    drawn = gpuCount
  }

  // World-space stream mip (pan-free bake); live pan/zoom already on this context.
  const streamLayer = input.streamLayer
  if (streamLayer !== null && streamLayer !== undefined) {
    const blit: StreamLayerBlit = 'surface' in streamLayer && 'bounds' in streamLayer
      ? streamLayer
      : {
        surface: streamLayer as OffscreenSurface,
        bounds: {
          left: -viewport.width / (2 * Math.max(1e-6, view.zoom)),
          right: viewport.width / (2 * Math.max(1e-6, view.zoom)),
          top: -viewport.height / (2 * Math.max(1e-6, view.zoom)),
          bottom: viewport.height / (2 * Math.max(1e-6, view.zoom)),
        },
      }
    const ox = blit.worldOffset?.x ?? 0
    const oy = blit.worldOffset?.y ?? 0
    const worldW = Math.max(1e-6, blit.bounds.right - blit.bounds.left)
    const worldH = Math.max(1e-6, blit.bounds.bottom - blit.bounds.top)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'low'
    context.globalAlpha = 1
    context.drawImage(
      blit.surface as unknown as CanvasImageSource,
      blit.bounds.left + ox,
      blit.bounds.top + oy,
      worldW,
      worldH,
    )
  }

  // 近距匹配半径预览：以拼接起点为圆心（世界坐标，跟海报同一变换）。
  if (options.showNearMatchRadius && options.nearMatchRadius > 0) {
    context.beginPath()
    context.arc(options.anchorX, options.anchorY, options.nearMatchRadius, 0, Math.PI * 2)
    context.strokeStyle = '#8bffd399'
    context.lineWidth = 2 / Math.max(1e-6, view.zoom)
    context.setLineDash([12 / Math.max(1e-6, view.zoom), 8 / Math.max(1e-6, view.zoom)])
    context.stroke()
    context.setLineDash([])
  }

  context.restore()

  // ---- 自由视野：把动画相机这一帧的视野框出来 ----
  //
  // 只有在自由视野下才画：正常预览时画面本身就是动画视野，画个框只是噪音。
  if (options.showFarView) {
    const farthest = setup.camera.viewAt(1)
    paintViewFrame({
      context,
      viewport,
      view,
      animated: farthest,
      ratio,
      label: `最远视野 zoom ${farthest.zoom.toFixed(4)}`,
      stroke: '#ffd48b',
    })
  }
  if (options.freeView) {
    paintViewFrame({ context, viewport, view, animated, ratio })
  }
  const paintMs = performance.now() - paintT0
  if (typeof window !== 'undefined') {
    const w = window as Window & {
      __labFilledStamped?: number
      __labTierCache?: {
        bytes: number
        level: number
        cellPx: number
        width: number
        height: number
        aspect: number
        stamped: number
        cap: number
        forwardPlay: boolean
      }
    }
    w.__labFilledStamped = tierCache?.stampedCount ?? 0
    w.__labTierCache = allowTierCache && tierCache !== null
      ? { ...tierCache.diagnostics(), bytes: tierCache.bytesEstimate(), forwardPlay }
      : {
          bytes: 0,
          level: -1,
          cellPx: 0,
          width: 0,
          height: 0,
          aspect: 0,
          stamped: 0,
          cap: 0,
          forwardPlay,
        }
  }

  const report: FrameReport = {
    totalFrames,
    options,
    view,
    viewport,
    backing: { width: backingWidth, height: backingHeight },
    lod: {
      tier: tier + 1,
      kind: useThumbs ? lod.kinds[tier] : 'full',
      logicalHeight,
      pixelHeight: naturalPosterPx,
      imageAlpha: lodPlan.imageAlpha,
    },
    drawn,
    flying: posters.count,
    filled: posters.filledCount,
    computeMs,
    paintMs,
    animatedBox: animated.box,
    scene,
    framing,
  }
  return report
}

/** 成品图海报索引 → 真实图片。按 slotPlan 缓存，避免每帧重建一次映射表。 */
const artworkCache = new WeakMap<SlotPlan, (Poster | undefined)[]>()
/** Mosaic artwork for filled slots, cached separately from flying wall posters. */
const slotArtworkCache = new WeakMap<SlotPlan, (Poster | undefined)[]>()

/** 取某张成品图海报的图片（附带 mosaic 平均色，供最远 LOD 单色用）。 */
const artworkOf = (input: FrameSource, posterIndex: number): Poster | undefined => {
  let resolved = artworkCache.get(input.slotPlan)
  if (resolved === undefined) {
    const byId = new Map(input.posters.map((poster) => [poster.id, poster]))
    resolved = input.slotPlan.posters.map((entry) => {
      const base = byId.get(entry.id)
      if (base === undefined) return undefined
      return { ...base, fill: entry.fill }
    })
    artworkCache.set(input.slotPlan, resolved)
  }
  const cached = resolved[posterIndex]
  if (cached !== undefined || posterIndex < input.slotPlan.posters.length) return cached
  const extraId = (input.remote?.plan ?? currentPlan())?.extraPosterIds[posterIndex - input.slotPlan.posters.length]
  if (extraId === undefined) return undefined
  const base = input.posters.find((poster) => poster.id === extraId)
  return base
}

/**
 * Artwork drawn into a filled slot.
 *
 * Uses mosaic artwork when the caller supplies it, so the wall queue can change
 * independently of the portrait images.
 *
 * @param input Frame posters and slot plan
 * @param posterIndex Slot poster index
 */
const artworkForSlot = (input: FrameSource, posterIndex: number): Poster | undefined => {
  if (input.slotArtwork === undefined) return artworkOf(input, posterIndex)
  let resolved = slotArtworkCache.get(input.slotPlan)
  if (resolved === undefined) {
    const byId = new Map(input.slotArtwork.map((poster) => [poster.id, poster]))
    resolved = input.slotPlan.posters.map((entry) => {
      const base = byId.get(entry.id)
      if (base === undefined) return undefined
      return { ...base, fill: entry.fill }
    })
    slotArtworkCache.set(input.slotPlan, resolved)
  }
  return resolved[posterIndex]
}

/**
 * Drops the module-level filled tier cache so the next forward play stamps slot-by-slot.
 *
 * Idle “warm” samples must not pre-stamp future `fillAt` slots — blit would show them in
 * batches instead of one arrival at a time.
 */
export const clearFilledTierCache = (): void => {
  clearFrameCache()
}

/**
 * Warms the module-level filled tier cache along the camera curve.
 *
 * Only stamps slots that are already filled at each sample. Prefer not calling this before
 * showcase enter — use {@link clearFilledTierCache} so fills appear incrementally.
 *
 * @param input Setup + images + sample count
 */
export const warmFilledTiersForEnter = (input: {
  setup: FrameSetup
  posters: readonly Poster[]
  slotPlan: SlotPlan
  images: PosterImages
  samples?: number
}): void => {
  const plan = currentPlan()
  if (plan === null) return
  const { setup, images } = input
  const lod = lodConfigFromOptions(setup.options)
  const source: FrameSource = {
    posters: input.posters,
    slotPlan: input.slotPlan,
    picture: {
      rows: 1,
      aspect: 1,
      share: { width: 1, height: 1 },
    },
  }
  if (tierCaps === null) {
    tierCaps = tierCapsFromPlan({
      slots: plan.slots,
      camera: setup.camera,
      rowHeight: setup.scene.rowHeight,
      lod,
    })
  }
  if (tierCache === null || tierCacheSlotCount !== plan.slots.length) {
    tierCache?.clear()
    tierCache = createFilledTierCache({
      rowHeight: setup.scene.rowHeight,
      caps: tierCaps,
    })
    tierCacheSlotCount = plan.slots.length
  }
  const samples = Math.max(4, Math.floor(input.samples ?? 16))
  for (let step = 0; step < samples; step += 1) {
    const progress = samples === 1 ? 0 : step / (samples - 1)
    const view = setup.camera.viewAt(progress)
    const posters = computePosterFrame(progress, {
      showOffscreen: true,
      skipStream: true,
      skipOpening: true,
    })
    const posterPx = setup.scene.rowHeight * view.zoom
    tierCache.sync(
      plan.slots,
      posters.visibleFilled,
      (posterIndex) => artworkForSlot(source, posterIndex),
      images,
      posterPx,
      lod,
    )
  }
}

/** Fit the logical lab camera to the preview at the same device density as the wall. */
export const pixelRatioFor = (
  cssWidth = DESIGN_VIEWPORT.width,
  dpr = globalThis.devicePixelRatio || 1,
): number => fullCanvasPixelRatio(dpr) * cssWidth / DESIGN_VIEWPORT.width
