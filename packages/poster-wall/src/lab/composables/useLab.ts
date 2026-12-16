/**
 * 动画 lab 的状态：表单、帧号、播放，以及最近一帧的读数。
 *
 * 这是一个**模块级单例**：参数面板改的是同一份 `form`，画布读的也是它，所以拖参数时
 * 画面与读数不会各看各的。它只做三件事——
 *
 * 1. 提交参数，按需读取服务器生成的动画帧；
 * 2. 选相机并问出这一帧的**视野**；
 * 3. 把视野交给 `renderFrame` 画到 canvas 上。
 *
 * 参数面板改动会 **debounce 0.5s** 再重建；拖进度立刻重绘。
 * 自由视野：手势中 CSS `transform`（只动 canvas）；停手轻量真画对齐镜头。
 * 耗时分解见 `lastDrawPerf` / 控制台 `__lab.lastDrawPerf()`。
 * 表单 localStorage 延迟写入，避免手势中同步 `setItem`。
 */

import { computed, reactive, shallowRef, watch } from 'vue'
import { releasePosterRenderer } from '../render/webgl-posters'
import { requestAnimation, PreviewExpired } from '../render/remote'
import type { FramePosters } from '../data/posters'
import { MOSAIC_FIT, MOSAIC_MOTION } from '../../wall/config'
import { PosterImages } from '../../wall/images'
import { mosaicPosters, posters } from 'virtual:posters'
import { meta } from 'virtual:portrait-meta'
import { slots as slotPlan } from 'virtual:portrait-slots'
import {
  cameraForView,
  pixelRatioFor,
  renderFrame,
  clearFrameCache,
  type FrameReport,
  type FrameSetup,
} from '../render/frame'
import {
  downloadWebpFromUrl,
  EXPORT_WEBP_FILENAME,
} from '../export/animation-webp'
import { freeZoomOf, progressOf, resolveFreePan, type Picture } from '../scene'
import {
  clearStoredLabForm,
  listDirtyOverrides,
  readStoredLabForm,
  readStoredProgress,
  writeStoredLabForm,
  writeStoredProgress,
} from '../shared/form-storage'
import { clampTo, emptyRawOptions, LIMITS, normalizeOptions, type LimitKey } from '../shared/normalize'
import { EASE_GROUPS, type LabBoolKey } from '../shared/param-labels'
import { DESIGN_VIEWPORT, letterbox } from '../shared/viewport'

/** 表单布尔开关键集合。 */
const LAB_BOOL_KEYS: ReadonlySet<string> = new Set([
  'freeView',
  'assemblyOnly',
  'pictureOnly',
  'pathEaseAffectsSpeed',
  'showOffscreen',
  'showNearMatchRadius',
  'showFarView',
])

/** Editable plans retain their sampling resolution while playback follows the wall clock. */
let frameMs = 1000 / MOSAIC_MOTION.playbackFps

/**
 * 参数面板停止改动后，延迟多久再重建计划并重绘。
 *
 * 拖滑杆 / 贝塞尔控制点时每次指针移动都会改 `form`；立刻重建会卡，等停手再算。
 */
const FORM_DRAW_DEBOUNCE_MS = 500

/** 预览 scrub 默认进度（无缓存时从头播）。 */
const DEFAULT_PREVIEW_PROGRESS = 0

/**
 * 进度 0–1 → 帧号（与 `progressOf` 互逆）。
 *
 * @param progress 目标进度
 * @param frames 总帧数
 */
const frameIndexFromProgress = (progress: number, frames: number): number => {
  const total = Math.max(2, frames)
  const u = Math.min(1, Math.max(0, progress))
  return Math.max(0, Math.min(total - 1, Math.round(u * (total - 1))))
}

/** 成品图的固定几何：行数、宽高比、占屏比例，全部来自计划。 */
const picture: Picture = {
  rows: meta.rows,
  aspect: meta.aspect,
  share: { ...MOSAIC_FIT },
}

/** 表单模型：所有可调参数 + 自由视野开关 + 装配调试开关。 */
export type LabForm = { [K in LimitKey]: number | null } & {
  freeView: boolean
  assemblyOnly: boolean
  pictureOnly: boolean
  pathEaseAffectsSpeed: boolean
  showOffscreen: boolean
  showNearMatchRadius: boolean
  showFarView: boolean
}

/**
 * 算法内部默认（normalize 填满后的数）。面板「跟随」态显示它，但不写进表单。
 */
export const labResolvedDefaults: Readonly<ReturnType<typeof normalizeOptions>> = Object.freeze(
  normalizeOptions(),
)

/**
 * 空白表单：数值项全是 `null`（= 用内部默认），开关为关。
 *
 * 「全部重置 / 单项重置」都回到这套，方便边清空边调参。
 */
export const emptyLabForm = (): LabForm => emptyRawOptions() as LabForm

/**
 * 单项重置的目标：一律回到「未填」。
 *
 * 自由视野 x/y 本来就是 null；其它键 null 时由 `normalizeOptions` 填 LIMITS.fallback。
 */
export const labDefaults: Readonly<LabForm> = Object.freeze(emptyLabForm())

/** 面板里的参数。数值 `null` = 跟随内部默认；`freeX`/`freeY` 另表示跟随开场 pan。 */
const form = reactive<LabForm>(emptyLabForm())

{
  const cached = readStoredLabForm()
  if (cached !== null) Object.assign(form, cached)
}

// Viewport inspection and LOD controls only affect rendering.
const motionKey = computed(() => JSON.stringify(normalizeOptions(form), (key, value) =>
  /^(free|show|lod)/.test(key) ? undefined : value))
let activeKey = ''
let preview: Awaited<ReturnType<typeof requestAnimation>> | undefined
let controller: AbortController | undefined
const loading = shallowRef(false)
const loadError = shallowRef('')
const remoteFrame = shallowRef<FramePosters>()
const remotePlan = shallowRef<import('../shared/animation-data').AnimationInfo['plan']>()

/** 解码后的海报图片，被所有格子和所有帧共用；解码完成后重绘一次。 */
const images = new PosterImages(() => scheduleDraw())

/** 当前帧号；屏幕上每一个像素都由它推导。 */
const index = shallowRef(0)
/** 总帧数（由计划时长推出）。 */
const totalFrames = shallowRef(2)
/** 是否已用默认/缓存进度种过帧号（等总帧数就绪后种一次）。 */
let previewProgressSeeded = false
/** 首次种帧用的进度（缓存或默认 0）。 */
let seedProgress = readStoredProgress() ?? DEFAULT_PREVIEW_PROGRESS
const playing = shallowRef(false)
/** 正在导出 animated WebP（顺序出帧，强制 forwardPlay）。 */
const exporting = shallowRef(false)
/** 导出进度：已完成帧 / 总帧。 */
const exportProgress = shallowRef({ current: 0, total: 0 })
/** 导出阶段文案（准备素材 / 出帧 / 封装…）。 */
const exportPhase = shallowRef('')
/** 导出错误文案（空 = 无）。 */
const exportError = shallowRef('')
/** 最近一次导出文件 URL；程序化下载被拦时可点状态栏链接。 */
const lastExportDownloadUrl = shallowRef('')
/** 当前导出 job id（取消 / 轮询用）。 */
let activeExportJobId: string | null = null
/** 轮询 timer。 */
let exportPollTimer = 0
/** 最近一次布置（取景/计划）。只在影响计划的参数变化时才会真的重建。 */
const setup = shallowRef<FrameSetup | null>(null)
/** 最近一帧的读数。 */
const report = shallowRef<FrameReport | null>(null)
/** 画布由 `LabStage` 挂上来，状态层只管往里画。 */
const canvas = shallowRef<HTMLCanvasElement | null>(null)
/** 16:9 裁切窗（外边框）；letterbox 尺寸写在这里，transform 只作用在 canvas。 */
const viewportEl = shallowRef<HTMLElement | null>(null)
/** Untransformed CSS width, independent of temporary free-view gesture transforms. */
let previewWidth = DESIGN_VIEWPORT.width
/** 最近一次真画耗时分解（松手结算 / scrub 后可在 `__lab.lastDrawPerf` 查看）。 */
const lastDrawPerf = shallowRef<DrawPerf | null>(null)

/** 一帧真画的耗时分解。 */
export type DrawPerf = {
  /** 墙钟总耗时（ms）。 */
  totalMs: number
  /** `setupFrame`（含可能的计划重建）。 */
  setupMs: number
  /** `computePosterFrame`。 */
  computeMs: number
  /** canvas 填充（含 LOD / drawImage）。 */
  paintMs: number
  /** 是否自由视野轻量路径。 */
  freeView: boolean
  /** 绘制张数。 */
  drawn: number
}

/** 播放用的时间累加器与句柄。 */
let elapsed = 0
let lastTick = 0
let tickHandle = 0
/** 合并重绘，避免一次输入触发多次绘制。 */
let drawHandle = 0
/** 表单改动后的延迟重绘句柄（停手 `FORM_DRAW_DEBOUNCE_MS` 后才画）。 */
let formDrawTimer = 0
/** 表单写入 localStorage 的延迟句柄（拖视野时绝不能每 pointermove 同步写盘）。 */
let formPersistTimer = 0
/**
 * 预览手势（拖 pan / 滚轮 freeze）进行中：表单 deep watch 只排队持久化，
 * 不挂「停手 0.5s 再建表」计时（手势末尾会 `scheduleDraw`）。
 */
let previewGesture = false
/** 合并到下一帧的指针平移（CSS 像素累计）。 */
let panAccumX = 0
let panAccumY = 0
let panCssW = 1
let panCssH = 1
let panRaf = 0
/** 合并到下一帧的滚轮 deltaY（触控板会连发，必须按帧合并）。 */
let wheelAccumY = 0
let wheelRaf = 0
/**
 * 自由视野 CSS 预览：相对「上一帧真画」的 scale / translate。
 * 手势与停手都不重绘；只有 scrub / 改装配参数 / 开关自由视野才真画。
 */
let cssOverlayActive = false
/** 已有一帧自由视野真画，CSS 缩放才与镜头模型对齐。 */
let freeViewPainted = false
let overlayScale = 1
let overlayTx = 0
let overlayTy = 0
let overlayBaseFreeze = 1
let overlayBaseFreeX = 0
let overlayBaseFreeY = 0
let cameraSettleTimer = 0
/** 停手后多久把 overlay 写回 form（仍不重绘）。 */
const CAMERA_SETTLE_MS = 160
/**
 * 滚轮缩放灵敏度（越大同一次滚动跨的 freeze 越多）。
 * 旧值 0.0015 太肉；约 3× 便于快速拉近/拉远。
 */
const WHEEL_ZOOM_SENSITIVITY = 0.0045

/**
 * 开场镜头的平移。
 *
 * 自由视野的 x / y 留空时显示、也使用这两个值——所以「默认值 = 开场镜头」在界面上是看得见的，
 * 而不是一个看不见的隐式约定。
 */
const openingPan = computed(() => {
  const built = setup.value
  if (built === null) return { x: 0, y: 0 }
  return built.camera.viewAt(0).pan
})

/** Current free-view camera zoom, or null before the framing exists. */
const freeViewZoom = computed(() => {
  const built = setup.value
  if (built === null) return null
  const freeze = form.freeze ?? built.options.freeze ?? labResolvedDefaults.freeze
  return freeZoomOf(built.framing, freeze)
})

/**
 * Zoom range the free-view slider can reach, from the farthest framing.
 *
 * The slider maps zoom, not the `freeze` multiplier, so it spans
 * `targetZoom × LIMITS.freeze` bounds.
 */
const freeViewZoomRange = computed(() => {
  const built = setup.value
  if (built === null) return null
  const target = built.framing.targetZoom
  if (!(target > 0)) return null
  return { min: target * LIMITS.freeze.min, max: target * LIMITS.freeze.max }
})

/**
 * Sets the free-view camera zoom and redraws the preview.
 *
 * @param zoom Requested camera zoom
 */
const setFreeViewZoom = (zoom: number): void => {
  if (!Number.isFinite(zoom) || !(zoom > 0)) return
  const built = setup.value
  if (built === null) return
  const target = Math.max(1e-6, built.framing.targetZoom)
  form.freeView = true
  form.freeze = clampTo(zoom / target, LIMITS.freeze)
  schedulePreviewDraw()
}

/**
 * 帧号 → 计划进度。
 *
 * @param frameIndex 当前帧号
 * @param playableFrames 可播放帧数
 */
const timelineProgressOf = (frameIndex: number, playableFrames: number): number =>
  progressOf(frameIndex, playableFrames).progress

/** 当前帧的进度（0–1）。 */
const progress = computed(() => timelineProgressOf(index.value, totalFrames.value))

/**
 * 相对空白默认已改、且非自由视野的参数行（给面板摘要）。
 */
const dirtyOverrides = computed(() => listDirtyOverrides(form, labDefaults))

/**
 * 把当前进度写入 localStorage。
 */
const persistProgress = (): void => {
  writeStoredProgress(timelineProgressOf(index.value, totalFrames.value))
}

/**
 * 从已有布置读 freeze / start，避免手势路径每次 `normalizeOptions`。
 */
const previewCameraSettingsOf = (): {
  freeze: number
  startX: number
  startY: number
} => {
  const built = setup.value
  const freeze = form.freeze
    ?? built?.options.freeze
    ?? labResolvedDefaults.freeze
  const startX = built?.options.startX ?? labResolvedDefaults.startX
  const startY = built?.options.startY ?? labResolvedDefaults.startY
  return { freeze, startX, startY }
}

/**
 * 把相对上一帧真画的 CSS 变换写到 canvas 上（不碰像素缓冲）。
 */
const applyCanvasOverlay = (): void => {
  const element = canvas.value
  if (element === null) return
  element.style.transformOrigin = 'center center'
  element.style.willChange = 'transform'
  element.style.transform = `translate(${overlayTx}px, ${overlayTy}px) scale(${overlayScale})`
}

/**
 * 清掉 CSS 预览变换（重绘前必须调用，否则真画会被旧 scale 叠一层）。
 */
const clearCanvasOverlay = (): void => {
  cssOverlayActive = false
  overlayScale = 1
  overlayTx = 0
  overlayTy = 0
  const element = canvas.value
  if (element === null) return
  element.style.transform = ''
  element.style.willChange = ''
}

/**
 * 手势开始时钉住「上一帧真画」的 freeze/pan，作为 CSS 变换基准。
 */
const ensureOverlayBase = (): void => {
  if (cssOverlayActive) return
  const { freeze, startX, startY } = previewCameraSettingsOf()
  const pan = resolveFreePan({
    freeX: form.freeX,
    freeY: form.freeY,
    startX,
    startY,
  })
  overlayBaseFreeze = freeze
  overlayBaseFreeX = pan.x
  overlayBaseFreeY = pan.y
  overlayScale = 1
  overlayTx = 0
  overlayTy = 0
  cssOverlayActive = true
}

/**
 * 按当前 overlay 写回 form 的 freeze / freeX / freeY（与 CSS 视觉一致）。
 *
 * @param cssWidth 画布 CSS 宽
 * @param cssHeight 画布 CSS 高
 */
const syncFormFromOverlay = (cssWidth: number, cssHeight: number): void => {
  const framing = setup.value?.framing
  const freeze = clampTo(overlayBaseFreeze * overlayScale, LIMITS.freeze)
  const zoom0 = Math.max(
    1e-9,
    framing !== undefined ? freeZoomOf(framing, overlayBaseFreeze) : overlayBaseFreeze,
  )
  const zoom = zoom0 * overlayScale
  const scaleX = DESIGN_VIEWPORT.width / Math.max(1, cssWidth)
  const scaleY = DESIGN_VIEWPORT.height / Math.max(1, cssHeight)
  previewGesture = true
  try {
    form.freeView = true
    form.freeze = freeze
    form.freeX = clampTo(overlayBaseFreeX + (overlayTx * scaleX) / zoom, LIMITS.freeX)
    form.freeY = clampTo(overlayBaseFreeY + (overlayTy * scaleY) / zoom, LIMITS.freeY)
  } finally {
    previewGesture = false
  }
}

/**
 * 停手后：写回 form → 清 CSS → 真画一帧（对齐新镜头，否则会「看不到墙」）。
 *
 * 绘制 LOD 与非自由视野相同：近景 `drawImage`，远景才色块（`LOD_PX`）。
 */
const settleCameraOverlay = (): void => {
  cameraSettleTimer = 0
  if (!cssOverlayActive) return
  const { width, height } = canvasCssSizeOf()
  syncFormFromOverlay(width, height)
  schedulePersistForm()
  clearCanvasOverlay()
  cancelFormDrawTimer()
  if (drawHandle !== 0) {
    cancelAnimationFrame(drawHandle)
    drawHandle = 0
  }
  draw()
}

/**
 * 重置停手计时；到期后 {@link settleCameraOverlay}。
 */
const markCameraOverlay = (): void => {
  if (cameraSettleTimer !== 0) clearTimeout(cameraSettleTimer)
  cameraSettleTimer = window.setTimeout(settleCameraOverlay, CAMERA_SETTLE_MS)
}

/**
 * 画当前帧。
 *
 * 三步，和页面上任何控件都没有耦合：布置 → 要视野 → 画。
 * CSS 预览手势进行中跳过，避免擦掉还在 transform 上的那一帧。
 */
let drawBusy = false
let drawAgain = false

/**
 * 画当前帧。
 *
 * 三步，和页面上任何控件都没有耦合：布置 → 要视野 → 画。
 * CSS 预览手势进行中跳过，避免擦掉还在 transform 上的那一帧。
 * 计划重建时把飞行坐标交给 3940 调试服务器计算，页面在等待期间保持可响应。
 */
const draw = (): void => {
  void drawNow()
}

/** Runs one lab draw, and queues another if a draw was requested while this one waited. */
const drawNow = async (): Promise<void> => {
  const element = canvas.value
  if (element === null) return
  if (cssOverlayActive) return
  if (drawBusy) {
    drawAgain = true
    return
  }
  drawBusy = true
  try {
    const wallT0 = performance.now()
    // 1. 布置：归一化 + （必要时）重建计划。视口固定 16:9，不传舞台尺寸。
    const previousFrames = totalFrames.value
    const keepProgress = previewProgressSeeded
      ? timelineProgressOf(index.value, previousFrames)
      : seedProgress
    const key = motionKey.value
    if (!preview || key !== activeKey) {
      controller?.abort()
      preview = undefined
      controller = new AbortController()
      loading.value = true
      loadError.value = ''
      const result = await requestAnimation(form, controller.signal)
      if (key !== motionKey.value || canvas.value !== element) return
      preview = result
      activeKey = key
      clearFrameCache()
    }
    const { info, camera: animatedCamera } = preview
    frameMs = 1000 / info.fps
    const options = normalizeOptions(form)
    const built: FrameSetup = {
      ...info.setup, camera: animatedCamera,
      options: { ...options, anchorX: info.setup.options.anchorX, anchorY: info.setup.options.anchorY },
    }
    const nextFrames = built.totalFrames
    if (!previewProgressSeeded) {
      index.value = frameIndexFromProgress(seedProgress, nextFrames)
      previewProgressSeeded = true
    } else if (nextFrames !== previousFrames) {
      // 总帧数变了：按进度反推帧号，避免改参后 scrub 跳回开头或贴尾。
      index.value = frameIndexFromProgress(keepProgress, nextFrames)
    } else if (index.value > nextFrames - 1) {
      index.value = nextFrames - 1
    }
    totalFrames.value = nextFrames
    // 2. 视野：选相机 → 帧号换算成进度 → 问这一帧看到什么。
    const requested = index.value
    const frame = await preview.frame(requested, options.showOffscreen, playing.value)
    if (key !== motionKey.value || canvas.value !== element || cssOverlayActive) return
    if (requested !== index.value || options.showOffscreen !== form.showOffscreen) return
    setup.value = built
    remoteFrame.value = frame
    remotePlan.value = info.plan
    const setupMs = performance.now() - wallT0
    const camera = cameraForView(built)
    const at = timelineProgressOf(requested, built.totalFrames)
    // 3. 画：绘制入口只拿视野与画布。自由 / 动画共用同一套 LOD（近景海报、远景色块）。
    const painted = renderFrame({
      remote: { frame, plan: info.plan },
      canvas: element,
      images,
      posters,
      slotArtwork: mosaicPosters,
      slotPlan,
      picture,
      setup: built,
      view: camera.viewAt(at),
      pixelRatio: pixelRatioFor(previewWidth),
      // 自动播放：分档 filled 底图；scrub / 暂停 / 自由视野走逐格。
      // WebP 导出在 Node 侧强制 forwardPlay，不占用浏览器画布。
      forwardPlay: playing.value && built.options.freeView !== true,
    })
    lastDrawPerf.value = {
      totalMs: performance.now() - wallT0,
      setupMs,
      computeMs: painted.computeMs,
      paintMs: painted.paintMs,
      freeView: built.options.freeView,
      drawn: painted.drawn,
    }
    // Publish every completed draw, including the first one after restoring free view.
    // CSS-only gesture previews skip drawNow above and keep the last painted values.
    report.value = painted
    freeViewPainted = built.options.freeView === true
    loadError.value = ''
  } catch (error) {
    if (error instanceof PreviewExpired) {
      preview = undefined
      drawAgain = true
    } else if (!(error instanceof DOMException && error.name === 'AbortError')) {
      pause()
      loadError.value = error instanceof Error ? error.message : String(error)
    }
  } finally {
    loading.value = false
    drawBusy = false
    if (drawAgain) {
      drawAgain = false
      scheduleDraw()
    }
  }
}

/**
 * 取消尚未触发的表单延迟重绘。
 *
 * 立刻重绘（ scrub / 拖视野 / 重置）时应清掉，避免停手后又叠画一次。
 */
const cancelFormDrawTimer = (): void => {
  if (formDrawTimer === 0) return
  clearTimeout(formDrawTimer)
  formDrawTimer = 0
}

/**
 * 停手后再把表单写入 localStorage（与计划 debounce 同量级）。
 *
 * 拖 pan 时每个 pointermove 都会改 `freeX`/`freeY`；同步 `setItem` 会堵主线程。
 */
const schedulePersistForm = (): void => {
  if (formPersistTimer !== 0) clearTimeout(formPersistTimer)
  formPersistTimer = window.setTimeout(() => {
    formPersistTimer = 0
    writeStoredLabForm({ ...form })
  }, FORM_DRAW_DEBOUNCE_MS)
}

/** 立刻落盘当前表单（重置等需要马上清掉旧缓存时用）。 */
const persistFormNow = (): void => {
  if (formPersistTimer !== 0) {
    clearTimeout(formPersistTimer)
    formPersistTimer = 0
  }
  writeStoredLabForm({ ...form })
}

/** 把重绘压到每个动画帧最多一次（立即路径：帧号、挂画布、停手结算等）。 */
const scheduleDraw = (): void => {
  cancelFormDrawTimer()
  // 进度条 / 参数重建等需要真画：丢掉未结算的 CSS 预览。
  if (cssOverlayActive) {
    if (cameraSettleTimer !== 0) {
      clearTimeout(cameraSettleTimer)
      cameraSettleTimer = 0
    }
    clearCanvasOverlay()
  }
  if (drawHandle !== 0) return
  drawHandle = requestAnimationFrame(() => {
    drawHandle = 0
    draw()
  })
}

/**
 * 表单变更后的延迟重绘：每次改动重置计时，停手 `FORM_DRAW_DEBOUNCE_MS` 后才 `draw`。
 *
 * 计划重建很贵；滑杆与曲线拖动中不应每帧重建。
 */
const scheduleDrawFromForm = (): void => {
  cancelFormDrawTimer()
  formDrawTimer = window.setTimeout(() => {
    formDrawTimer = 0
    if (drawHandle !== 0) return
    drawHandle = requestAnimationFrame(() => {
      drawHandle = 0
      draw()
    })
  }, FORM_DRAW_DEBOUNCE_MS)
}

/**
 * 只换预览镜头/绘制开关：立刻重绘，不走建表 debounce。
 *
 * 自由视野、框外也画、藏装饰、近距圆等不进 `cacheKeyOf`；点一次开关应马上看见。
 */
const schedulePreviewDraw = (): void => {
  schedulePersistForm()
  scheduleDraw()
}

/**
 * 把 16:9 裁切窗放进预览区域，居中并留黑边。
 *
 * 尺寸写在 viewport 上；canvas 用 100% 填满。后备分辨率随显示尺寸和设备像素比变化。
 */
const layout = (stageWidth: number, stageHeight: number): void => {
  const frame = viewportEl.value
  if (frame === null) return
  const rect = letterbox({ width: Math.max(1, stageWidth), height: Math.max(1, stageHeight) })
  previewWidth = rect.width
  frame.style.width = `${rect.width}px`
  frame.style.height = `${rect.height}px`
}

/** 挂上（或摘下）16:9 裁切窗。 */
const attachViewport = (element: HTMLElement | null): void => {
  viewportEl.value = element
}

/** 挂上（或摘下）画布。挂上时立刻排一次重绘。 */
const attachCanvas = (element: HTMLCanvasElement | null): void => {
  if (canvas.value && canvas.value !== element) releasePosterRenderer(canvas.value)
  if (!element) {
    controller?.abort()
    preview = undefined
  }
  canvas.value = element
  if (element !== null) scheduleDraw()
}

/** 跳到某一帧（越界只夹，不循环）。 */
const setFrame = (value: number): void => {
  if (exporting.value) return
  index.value = Math.max(0, Math.min(totalFrames.value - 1, Math.round(value)))
}

/** 按固定节拍推进帧号，与显示器刷新率无关。 */
const tick = (now: number): void => {
  if (!playing.value) return
  if (drawBusy) {
    lastTick = now
    tickHandle = requestAnimationFrame(tick)
    return
  }
  elapsed += now - lastTick
  lastTick = now
  while (elapsed >= frameMs) {
    elapsed -= frameMs
    if (index.value >= totalFrames.value - 1) {
      pause()
      return
    }
    index.value += 1
  }
  tickHandle = requestAnimationFrame(tick)
}

/** 暂停播放。 */
const pause = (): void => {
  playing.value = false
  if (tickHandle !== 0) {
    cancelAnimationFrame(tickHandle)
    tickHandle = 0
  }
}

/** 开始播放；已在播放时是空操作。 */
const play = (): void => {
  if (exporting.value) return
  if (playing.value) return
  if (index.value >= totalFrames.value - 1) index.value = 0
  playing.value = true
  elapsed = 0
  lastTick = performance.now()
  tickHandle = requestAnimationFrame(tick)
}

/** 播放 / 暂停。 */
const togglePlay = (): void => {
  if (exporting.value) return
  if (playing.value) pause()
  else play()
}

/**
 * 停止导出轮询 timer。
 */
const clearExportPoll = (): void => {
  if (exportPollTimer !== 0) {
    window.clearInterval(exportPollTimer)
    exportPollTimer = 0
  }
}

/**
 * 取消进行中的 WebP 导出（通知本机 job）。
 */
const cancelExportWebp = (): void => {
  if (!exporting.value) return
  const id = activeExportJobId
  if (id !== null) {
    void fetch(`/api/lab/export-webp/${id}`, { method: 'DELETE' }).catch(() => {})
  }
  exportError.value = '已取消'
  clearExportPoll()
  activeExportJobId = null
  exporting.value = false
  exportProgress.value = { current: 0, total: 0 }
  exportPhase.value = ''
}

/**
 * 把当前 lab 表单交给本机 Node 导出整段动画（同源 API），完成后下载。
 */
const exportWebp = async (): Promise<void> => {
  if (exporting.value) return
  pause()
  cancelFormDrawTimer()
  exporting.value = true
  exportError.value = ''
  exportPhase.value = '提交'
  lastExportDownloadUrl.value = ''
  exportProgress.value = { current: 0, total: totalFrames.value }
  activeExportJobId = null
  clearExportPoll()
  try {
    // 确保 totalFrames 与当前表单一致，再把 form 快照发给 API。
    draw()
    const formSnapshot = JSON.parse(JSON.stringify(form)) as Record<string, unknown>
    formSnapshot.freeView = false
    const create = await fetch('/api/lab/export-webp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ form: formSnapshot }),
    })
    if (!create.ok) {
      const detail = await create.text()
      throw new Error(detail || `创建导出失败 HTTP ${create.status}`)
    }
    const created = await create.json() as { id?: string; error?: string; phase?: string }
    if (typeof created.id !== 'string' || created.id === '') {
      throw new Error(created.error ?? '未返回 job id')
    }
    activeExportJobId = created.id
    const jobId = created.id
    if (typeof created.phase === 'string') exportPhase.value = created.phase

    await new Promise<void>((resolve, reject) => {
      let inFlight = false
      /** 单飞轮询：避免上一次未完成时叠请求，并缩短间隔让进度更跟手。 */
      const tick = (): void => {
        if (inFlight) return
        inFlight = true
        void (async () => {
          try {
            const statusRes = await fetch(`/api/lab/export-webp/${jobId}`)
            if (!statusRes.ok) {
              throw new Error(`状态查询失败 HTTP ${statusRes.status}`)
            }
            const status = await statusRes.json() as {
              status: string
              current: number
              total: number
              phase?: string
              error?: string | null
            }
            exportProgress.value = {
              current: status.current,
              total: status.total || totalFrames.value,
            }
            if (typeof status.phase === 'string' && status.phase !== '') {
              exportPhase.value = status.phase
            }
            if (status.status === 'done') {
              clearExportPoll()
              resolve()
              return
            }
            if (status.status === 'cancelled') {
              clearExportPoll()
              reject(new Error(status.error ?? '已取消'))
              return
            }
            if (status.status === 'error') {
              clearExportPoll()
              reject(new Error(status.error ?? '导出失败'))
              return
            }
          } catch (error) {
            clearExportPoll()
            reject(error instanceof Error ? error : new Error(String(error)))
            return
          } finally {
            inFlight = false
          }
        })()
      }
      tick()
      exportPollTimer = window.setInterval(tick, 200)
    })

    if (activeExportJobId !== jobId) {
      // 用户已取消并清了 id。
      return
    }
    exportPhase.value = '下载'
    const fileUrl = `/api/lab/export-webp/${jobId}/file`
    lastExportDownloadUrl.value = fileUrl
    downloadWebpFromUrl(fileUrl, EXPORT_WEBP_FILENAME)
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : String(error)
  } finally {
    clearExportPoll()
    activeExportJobId = null
    exporting.value = false
    exportProgress.value = { current: 0, total: 0 }
    exportPhase.value = ''
  }
}

/**
 * 全部清空为「未填」：数值项 `null`（内部默认生效），开关关闭；清表单缓存并把进度归零。
 */
const reset = (): void => {
  if (cameraSettleTimer !== 0) {
    clearTimeout(cameraSettleTimer)
    cameraSettleTimer = 0
  }
  clearCanvasOverlay()
  freeViewPainted = false
  clearStoredLabForm()
  Object.assign(form, emptyLabForm())
  persistFormNow()
  pause()
  seedProgress = DEFAULT_PREVIEW_PROGRESS
  index.value = frameIndexFromProgress(DEFAULT_PREVIEW_PROGRESS, totalFrames.value)
  writeStoredProgress(DEFAULT_PREVIEW_PROGRESS)
  scheduleDraw()
}

/**
 * 把一条「已改」摘要行恢复为空白默认（曲线分组一次清四个点）。
 *
 * @param id `DirtyOverrideRow.id`（LimitKey、布尔键或 ease 分组 id）
 */
const resetOverride = (id: string): void => {
  const group = EASE_GROUPS.find((item) => item.id === id)
  if (group !== undefined) {
    for (const key of group.keys) {
      form[key] = labDefaults[key] ?? null
    }
    return
  }
  if (LAB_BOOL_KEYS.has(id)) {
    const key = id as LabBoolKey
    form[key] = labDefaults[key]
    return
  }
  if (Object.prototype.hasOwnProperty.call(LIMITS, id)) {
    const key = id as LimitKey
    form[key] = labDefaults[key] ?? null
  }
}

/**
 * 重置摘要中全部已改项（不含自由视野）；不改进度、不关自由视野。
 */
const resetDirtyOverrides = (): void => {
  const rows = listDirtyOverrides(form, labDefaults)
  for (const row of rows) resetOverride(row.id)
}

/**
 * 裁切窗当前 CSS 尺寸（变换前的布局尺寸）；无元素时退回 1。
 */
const canvasCssSizeOf = (): { width: number; height: number } => {
  const frame = viewportEl.value
  if (frame !== null) {
    return {
      width: Math.max(1, frame.clientWidth || 1),
      height: Math.max(1, frame.clientHeight || 1),
    }
  }
  const element = canvas.value
  if (element === null) return { width: 1, height: 1 }
  return {
    width: Math.max(1, element.clientWidth || 1),
    height: Math.max(1, element.clientHeight || 1),
  }
}

/**
 * 把累计的指针位移叠到 CSS translate（不重绘）。
 */
const flushPanGesture = (): void => {
  panRaf = 0
  const movementX = panAccumX
  const movementY = panAccumY
  const cssWidth = panCssW
  const cssHeight = panCssH
  panAccumX = 0
  panAccumY = 0
  if (!(Math.abs(movementX) > 0 || Math.abs(movementY) > 0)) return

  // 还没有自由视野真画：先画一帧，之后才走 CSS 预览。
  if (!freeViewPainted || setup.value === null) {
    previewGesture = true
    try {
      form.freeView = true
      const { freeze, startX, startY } = previewCameraSettingsOf()
      const framing = setup.value?.framing
      const zoom = Math.max(
        1e-9,
        framing !== undefined ? freeZoomOf(framing, freeze) : freeze,
      )
      const scaleX = DESIGN_VIEWPORT.width / Math.max(1, cssWidth)
      const scaleY = DESIGN_VIEWPORT.height / Math.max(1, cssHeight)
      const base = resolveFreePan({
        freeX: form.freeX,
        freeY: form.freeY,
        startX,
        startY,
      })
      form.freeX = clampTo(base.x + (movementX * scaleX) / zoom, LIMITS.freeX)
      form.freeY = clampTo(base.y + (movementY * scaleY) / zoom, LIMITS.freeY)
    } finally {
      previewGesture = false
    }
    schedulePersistForm()
    scheduleDraw()
    return
  }

  ensureOverlayBase()
  overlayTx += movementX
  overlayTy += movementY
  applyCanvasOverlay()
  // form 留到停手再写，避免每个 rAF 触发 Vue 深监听。
  markCameraOverlay()
}

/**
 * 把累计滚轮叠到 CSS scale（不重绘、不写 form）。
 */
const flushWheelGesture = (): void => {
  wheelRaf = 0
  const deltaY = wheelAccumY
  wheelAccumY = 0
  if (!(Math.abs(deltaY) > 0)) return
  const factor = Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY)

  if (!freeViewPainted || setup.value === null) {
    previewGesture = true
    try {
      form.freeView = true
      const { freeze } = previewCameraSettingsOf()
      form.freeze = clampTo(freeze * factor, LIMITS.freeze)
    } finally {
      previewGesture = false
    }
    schedulePersistForm()
    scheduleDraw()
    return
  }

  ensureOverlayBase()
  const nextFreeze = clampTo(overlayBaseFreeze * overlayScale * factor, LIMITS.freeze)
  overlayScale = nextFreeze / Math.max(1e-9, overlayBaseFreeze)
  applyCanvasOverlay()
  markCameraOverlay()
}

/**
 * 预览区滚轮：切入自由视野；有真画后只 CSS 缩放（停手写 form，不重绘）。
 *
 * @param deltaY 浏览器 wheel 的 deltaY；向下为正 → 缩小视野（增大 freeze）
 */
const nudgeFreezeFromWheel = (deltaY: number): void => {
  if (!(Math.abs(deltaY) > 0)) return
  wheelAccumY += deltaY
  if (wheelRaf !== 0) return
  wheelRaf = requestAnimationFrame(flushWheelGesture)
}

/**
 * 预览区拖拽：切入自由视野；有真画后只 CSS 平移，停手再重绘。
 *
 * @param movementX 指针相对上一事件的 CSS 位移 x（右为正）
 * @param movementY 指针相对上一事件的 CSS 位移 y（下为正）
 * @param cssWidth 画布当前 CSS 宽度（letterbox 后）
 * @param cssHeight 画布当前 CSS 高度
 */
const panFromPointerDelta = (
  movementX: number,
  movementY: number,
  cssWidth: number,
  cssHeight: number,
): void => {
  if (!(Math.abs(movementX) > 0 || Math.abs(movementY) > 0)) return
  panAccumX += movementX
  panAccumY += movementY
  panCssW = Math.max(1, cssWidth)
  panCssH = Math.max(1, cssHeight)
  if (panRaf !== 0) return
  panRaf = requestAnimationFrame(flushPanGesture)
}

/**
 * 输入 → 画面：
 * - 装配参数：停手 0.5s 后再重建计划并重绘；localStorage 同样延迟写入；
 * - 自由视野拖/滚：CSS transform 预览，停手再真画（见 overlay）；
 * - 帧号：立刻重绘（播放 / 拖进度条），并缓存进度。
 *
 * 表单 watch 用 `flush: 'sync'`；手势里 `previewGesture` 为真时不挂建表 debounce。
 */
watch(
  form,
  () => {
    schedulePersistForm()
    if (previewGesture) return
    scheduleDrawFromForm()
  },
  { deep: true, flush: 'sync' },
)
watch(index, () => {
  persistProgress()
  // 导出循环自己同步 `draw()`，避免 watch 再排一次异步重绘。
  if (exporting.value) return
  scheduleDraw()
})

/** 状态层的公开接口。 */
export const lab = {
  remotePlan, remoteFrame, loading, loadError,
  form,
  index,
  progress,
  dirtyOverrides,
  totalFrames,
  playing,
  exporting,
  exportProgress,
  exportPhase,
  exportError,
  lastExportDownloadUrl,
  setup,
  report,
  openingPan,
  freeViewZoom,
  freeViewZoomRange,
  setFreeViewZoom,
  attachCanvas,
  attachViewport,
  layout,
  draw,
  scheduleDraw,
  lastDrawPerf,
  setFrame,
  play,
  pause,
  togglePlay,
  exportWebp,
  cancelExportWebp,
  reset,
  resetOverride,
  resetDirtyOverrides,
  nudgeFreezeFromWheel,
  panFromPointerDelta,
  schedulePreviewDraw,
}

/** 组件里取同一份状态。 */
export const useLab = (): typeof lab => lab

/** 仅开发环境：把状态挂到 `window.__lab`，方便在控制台核对计划与单帧数据。 */
if (import.meta.env.DEV) {
  ;(window as unknown as { __lab: unknown }).__lab = {
    lab,
    plan: () => remotePlan.value,
    reports: () => remotePlan.value?.report,
    frame: () => remoteFrame.value,
    /** 最近一次真画耗时：松手结算或 scrub 后查看。 */
    lastDrawPerf: () => lastDrawPerf.value,
  }
}
