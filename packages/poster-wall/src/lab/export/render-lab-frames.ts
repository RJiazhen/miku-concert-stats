/**
 * Node 侧 lab 全分辨率出帧 + 流式编 animated WebP。
 *
 * 与浏览器共用 `setupFrame` / `renderFrame`；画布为 `@napi-rs/canvas`。
 * 编码优先本机 `ffmpeg`+`libwebp`/`libwebp_anim`；若无该编码器则写 PNG 序列后用
 * `img2webp`（避免全帧 RGBA 常驻内存）。
 */

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, access, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas'
import { MOSAIC_FIT } from '../../wall/config'
import { PosterImages, type DecodedBitmap, type PosterImagesHost } from '../../wall/images'
import { setOffscreenCanvasFactory } from '../../wall/offscreen'
import type { Poster } from '../../wall/types'
import {
  generateMosaic,
  planGeometry,
  planSlots,
  type SlotPlan,
} from '../../../scripts/mosaic'
import {
  generateMosaicPosters,
  generatePosters,
  readGeneratedPosters,
  OUTPUT_DIR,
  wallFile,
  detailFile,
  type PosterEntry,
} from '../../../scripts/posters'
import { listWallPosterKinds } from '../../../scripts/wall-poster-kinds'
import {
  cameraForView,
  renderFrame,
  setupFrame,
} from '../render/frame'
import type { Picture } from '../scene'
import { DESIGN_VIEWPORT } from '../shared/viewport'
import { MOSAIC_MOTION } from '../../wall/config'
import { emptyRawOptions, type RawOptions } from '../shared/normalize'

/** 与 lab 播放一致的帧率。 */
export const LAB_EXPORT_FPS = 60

/** 默认输出文件名。 */
export const LAB_EXPORT_WEBP_NAME = 'entrance-lab.webp'

let napiInstalled = false

/**
 * 把 `@napi-rs/canvas` 注册为全局离屏工厂（幂等）。
 */
export const installNapiOffscreenCanvas = (): void => {
  if (napiInstalled) return
  setOffscreenCanvasFactory((width, height) => createCanvas(width, height) as unknown as {
    width: number
    height: number
    getContext: (type: '2d') => CanvasRenderingContext2D | null
  })
  napiInstalled = true
}

/**
 * 将 napi `Image` 规范成带 `naturalWidth` / `naturalHeight` 的位图。
 *
 * @param image napi 解码结果
 */
const asDecodedBitmap = (image: Image): DecodedBitmap => {
  const width = Math.max(1, image.width)
  const height = Math.max(1, image.height)
  Object.defineProperty(image, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(image, 'naturalHeight', { value: height, configurable: true })
  return image as unknown as DecodedBitmap
}

/** Node 图源 host：文件路径 `loadImage`。 */
const nodePosterHost: PosterImagesHost = {
  loadImage: async (src: string): Promise<DecodedBitmap> =>
    asDecodedBitmap(await loadImage(src)),
}

/**
 * 跑命令并收集 stdout/stderr；返回退出码。
 *
 * @param command 可执行文件
 * @param args 参数
 * @param stdin 可选 stdin 缓冲
 */
const runCommand = async (
  command: string,
  args: readonly string[],
  stdin?: Uint8Array,
): Promise<{ code: number; stdout: string; stderr: string }> => {
  const child = spawn(command, [...args], {
    stdio: [stdin !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout?.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf8')
  })
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8')
  })
  if (stdin !== undefined && child.stdin !== null) {
    child.stdin.end(stdin)
  }
  const code: number = await new Promise((resolve) => {
    child.on('error', () => resolve(127))
    child.on('close', (exit) => resolve(exit ?? 127))
  })
  return { code, stdout, stderr }
}

/**
 * 候选 ffmpeg：环境变量、Homebrew `ffmpeg-full`（含 libwebp）、PATH 上的 `ffmpeg`。
 */
const ffmpegCandidates = (): string[] => {
  const list = [
    process.env.FFMPEG_PATH,
    '/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg',
    '/usr/local/opt/ffmpeg-full/bin/ffmpeg',
    'ffmpeg',
  ]
  return list.filter((value): value is string => typeof value === 'string' && value !== '')
}

/**
 * 该 ffmpeg 二进制是否带 `libwebp` 编码器。
 *
 * @param bin ffmpeg 路径或命令名
 */
const ffmpegHasLibwebp = async (bin: string): Promise<boolean> => {
  const { code, stdout, stderr } = await runCommand(bin, ['-hide_banner', '-encoders'])
  if (code !== 0) return false
  return `${stdout}\n${stderr}`.includes('libwebp')
}

/**
 * 解析带 libwebp 的 ffmpeg；找不到返回 null。
 */
export const resolveFfmpegWithLibwebp = async (): Promise<string | null> => {
  for (const bin of ffmpegCandidates()) {
    if (await ffmpegHasLibwebp(bin)) return bin
  }
  return null
}

/**
 * 探测是否可用带 `libwebp` 的 ffmpeg。
 */
export const hasFfmpegLibwebp = async (): Promise<boolean> =>
  (await resolveFfmpegWithLibwebp()) !== null

/**
 * 探测 PATH 上是否有 `img2webp`。
 */
export const hasImg2Webp = async (): Promise<boolean> => {
  const { code } = await runCommand('img2webp', ['-version'])
  return code === 0
}

/** 已解析的编码器选择。 */
export type WebpEncoderChoice =
  | { kind: 'ffmpeg'; bin: string }
  | { kind: 'img2webp' }

/**
 * 确认本机有可用的 WebP 动画编码路径（优先 ffmpeg+libwebp）。
 *
 * @throws 两者皆无时
 */
export const assertWebpEncoderAvailable = async (): Promise<WebpEncoderChoice> => {
  const ffmpeg = await resolveFfmpegWithLibwebp()
  if (ffmpeg !== null) return { kind: 'ffmpeg', bin: ffmpeg }
  if (await hasImg2Webp()) return { kind: 'img2webp' }
  throw new Error(
    '无法编码 animated WebP：需要带 libwebp 的 ffmpeg（brew install ffmpeg-full），或 img2webp（brew install webp）',
  )
}

/**
 * 把 wall 清单 + mosaic fill 合成 lab 用的 `Poster[]`（src 为绝对路径）。
 *
 * @param root 仓库根
 * @param entries generatePosters 结果
 * @param fillById mosaic 平均色
 */
const postersFromEntries = (
  root: string,
  entries: readonly PosterEntry[],
  fillById: ReadonlyMap<string, [number, number, number]>,
): Poster[] => {
  const outDir = path.join(root, OUTPUT_DIR)
  return entries.map((entry) => {
    const poster: Poster = {
      id: entry.id,
      title: entry.title,
      aspect: entry.aspect,
      src: path.join(outDir, wallFile(entry.id)),
    }
    if (entry.hasDetail) {
      poster.srcHigh = path.join(outDir, detailFile(entry.id))
    }
    const fill = fillById.get(entry.id)
    if (fill !== undefined) poster.fill = fill
    return poster
  })
}

/**
 * 向可写流写入一块缓冲，并在背压时等待 drain。
 *
 * @param stream ffmpeg stdin
 * @param chunk RGBA 字节
 */
const writeFrameBytes = async (
  stream: NodeJS.WritableStream,
  chunk: Uint8Array,
): Promise<void> => {
  if (stream.write(chunk)) return
  await once(stream, 'drain')
}

/**
 * 让出事件循环，避免同步出帧堵住同进程 Vite 的进度轮询。
 */
const yieldEventLoop = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve)
  })

/** `exportLabWebp` 选项。 */
export type ExportLabWebpOptions = {
  /** 仓库根；默认 `process.cwd()`。 */
  root?: string
  /** lab 表单（与 useLab `form` 同形）；未传键走内部默认。 */
  form?: RawOptions & Record<string, unknown>
  /** 输出 WebP 路径。 */
  outputPath: string
  /** 覆盖 `fillSeconds`（CLI 冒烟用）。 */
  fillSeconds?: number
  /**
   * 只导出时间线**前 N 帧**（快速测试）；默认整段。
   * 进度 `total` 也按 N 计，避免卡在「封装 660/660」。
   */
  maxFrames?: number
  /** 取消信号。 */
  signal?: AbortSignal
  /** 进度回调（current 从 1 计到 total；编码开始前可先报 0）。 */
  onProgress?: (current: number, total: number) => void
  /** 阶段文案（准备 / 出帧 / 封装），供 UI 显示。 */
  onPhase?: (phase: string) => void
  /**
   * WebP 编码：`lossless`（默认）或有损 quality（0–100）。
   * 无损过慢时可改 quality≈90；仍不抽帧、不降分辨率。
   */
  webpMode?: { kind: 'lossless' } | { kind: 'quality'; quality: number }
}

/** 导出结果摘要。 */
export type ExportLabWebpResult = {
  outputPath: string
  frames: number
  width: number
  height: number
}

/**
 * 帧间隔毫秒（与 lab 60fps 对齐）。
 */
const frameDelayMs = (): number => Math.round(1000 / LAB_EXPORT_FPS)

/**
 * 用 ffmpeg rawvideo 管道编 WebP。
 *
 * @param args 画布尺寸、路径、模式、帧循环
 */
const encodeWithFfmpeg = async (args: {
  /** 带 libwebp 的 ffmpeg 可执行文件。 */
  bin: string
  width: number
  height: number
  outputPath: string
  webpMode: { kind: 'lossless' } | { kind: 'quality'; quality: number }
  totalFrames: number
  paintFrame: (frame: number) => Uint8Array
  onProgress?: (current: number, total: number) => void
  signal?: AbortSignal
}): Promise<void> => {
  // 输入已是不透明黑底 RGBA；转 yuv420p 去掉 alpha，避免 animated WebP
  // dispose=none + blend 把透明洞叠在上一帧上形成拖影，也利于压体积。
  const ffmpegArgs = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${args.width}x${args.height}`,
    '-r',
    String(LAB_EXPORT_FPS),
    '-i',
    'pipe:0',
    '-vf',
    'format=yuv420p',
    // libwebp_anim 通常比 libwebp 更快、文件更小（同 quality）。
    '-c:v',
    'libwebp_anim',
    '-loop',
    '0',
    '-an',
  ]
  if (args.webpMode.kind === 'lossless') {
    ffmpegArgs.push('-lossless', '1', '-compression_level', '4')
  } else {
    ffmpegArgs.push(
      '-lossless',
      '0',
      '-quality',
      String(args.webpMode.quality),
      '-compression_level',
      '4',
    )
  }
  ffmpegArgs.push(args.outputPath)

  const ffmpeg = spawn(args.bin, ffmpegArgs, {
    stdio: ['pipe', 'ignore', 'pipe'],
  })
  let stderr = ''
  ffmpeg.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8')
  })
  /** 取消时结束管道并杀进程。 */
  const onAbort = (): void => {
    try {
      ffmpeg.stdin?.destroy()
    } catch { /* ignore */ }
    ffmpeg.kill('SIGKILL')
  }
  args.signal?.addEventListener('abort', onAbort, { once: true })
  try {
    for (let frame = 0; frame < args.totalFrames; frame += 1) {
      if (args.signal?.aborted) throw new Error('已取消')
      if (ffmpeg.stdin === null) throw new Error('ffmpeg stdin 不可用')
      await writeFrameBytes(ffmpeg.stdin, args.paintFrame(frame))
      args.onProgress?.(frame + 1, args.totalFrames)
      await yieldEventLoop()
    }
    ffmpeg.stdin?.end()
    const code: number = await new Promise((resolve) => {
      ffmpeg.on('error', () => resolve(127))
      ffmpeg.on('close', (exit) => resolve(exit ?? 127))
    })
    if (args.signal?.aborted) throw new Error('已取消')
    if (code !== 0) {
      throw new Error(`ffmpeg 失败（code ${code}）${stderr.trim() ? `: ${stderr.trim()}` : ''}`)
    }
  } finally {
    args.signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * 逐帧写 PNG，再用 `img2webp`（参数文件）合成 animated WebP。
 *
 * @param args 输出与帧绘制
 */
const encodeWithImg2Webp = async (args: {
  outputPath: string
  webpMode: { kind: 'lossless' } | { kind: 'quality'; quality: number }
  totalFrames: number
  paintPng: (frame: number) => Buffer
  onProgress?: (current: number, total: number) => void
  signal?: AbortSignal
}): Promise<void> => {
  const frameDir = `${args.outputPath}.frames`
  await rm(frameDir, { recursive: true, force: true })
  await mkdir(frameDir, { recursive: true })
  const delay = frameDelayMs()
  const listLines: string[] = ['-loop', '0', '-d', String(delay)]
  if (args.webpMode.kind === 'lossless') {
    listLines.push('-lossless', '-m', '4')
  } else {
    listLines.push('-lossy', '-q', String(args.webpMode.quality), '-m', '4')
  }
  try {
    for (let frame = 0; frame < args.totalFrames; frame += 1) {
      if (args.signal?.aborted) throw new Error('已取消')
      const file = path.join(frameDir, `f${String(frame).padStart(6, '0')}.png`)
      await writeFile(file, args.paintPng(frame))
      listLines.push(file)
      args.onProgress?.(frame + 1, args.totalFrames)
      await yieldEventLoop()
    }
    listLines.push('-o', args.outputPath)
    const listFile = path.join(frameDir, 'img2webp.args')
    await writeFile(listFile, `${listLines.join('\n')}\n`)
    // 封装阶段：帧计数已满，但 img2webp 仍可能跑十几秒。
    args.onProgress?.(args.totalFrames, args.totalFrames)
    const { code, stderr } = await runCommand('img2webp', [listFile])
    if (args.signal?.aborted) throw new Error('已取消')
    if (code !== 0) {
      throw new Error(`img2webp 失败（code ${code}）${stderr.trim() ? `: ${stderr.trim()}` : ''}`)
    }
  } finally {
    await rm(frameDir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * 用与 lab 相同的 `setupFrame`/`renderFrame` 出帧，编成 animated WebP。
 *
 * @param options 输出路径、表单、进度等
 */
export const exportLabWebp = async (
  options: ExportLabWebpOptions,
): Promise<ExportLabWebpResult> => {
  const root = options.root ?? process.cwd()
  const signal = options.signal
  /** 检查是否已取消。 */
  const throwIfAborted = (): void => {
    if (signal?.aborted) throw new Error('已取消')
  }

  throwIfAborted()
  const encoder = await assertWebpEncoderAvailable()
  installNapiOffscreenCanvas()

  await mkdir(path.dirname(options.outputPath), { recursive: true })

  const form = {
    ...emptyRawOptions(),
    ...(options.form ?? {}),
    freeView: false,
    showFarView: false,
  } as RawOptions & Record<string, unknown>
  if (options.fillSeconds !== undefined) {
    form.fillSeconds = options.fillSeconds
  }
  const maxFramesCap = options.maxFrames !== undefined && options.maxFrames > 0
    ? Math.floor(options.maxFrames)
    : null
  // 计划算完前先给 UI 一个总帧估计（已截断到 maxFrames）。
  const fillGuess = Number(form.fillSeconds)
  const estimatedFull = Math.max(
    2,
    Math.ceil((Number.isFinite(fillGuess) && fillGuess > 0 ? fillGuess : MOSAIC_MOTION.fillSeconds) * LAB_EXPORT_FPS),
  )
  const estimatedFrames = maxFramesCap !== null
    ? Math.min(estimatedFull, maxFramesCap)
    : estimatedFull
  options.onPhase?.('准备')
  options.onProgress?.(0, estimatedFrames)

  // Prefer on-disk encodes: `generatePosters` deletes `*-wall/detail.webp` first and races a
  // running Vite that is still importing those files (virtual:posters → 500).
  if ((await readGeneratedPosters(root)).length === 0) await generatePosters(root)
  const entries = await generateMosaicPosters(root)
  await yieldEventLoop()
  const mosaic = await generateMosaic(root)
  await yieldEventLoop()
  const geometry = planGeometry(mosaic)
  const slotPlan: SlotPlan = planSlots(mosaic)
  const fillById = new Map<string, [number, number, number]>()
  for (const poster of mosaic.data.posters) {
    fillById.set(poster.id, poster.fill)
  }
  const mosaicPosters = postersFromEntries(root, entries, fillById)
  const repoRoot = path.resolve(root, '../..')
  const posters = listWallPosterKinds(repoRoot).map((kind) => ({
    id: kind.id,
    title: kind.title,
    posterKey: kind.posterKey,
    aspect: kind.aspect,
    src: kind.file,
  }))

  // 校验至少一张 wall 文件存在，避免空目录 silent fail。
  await access(posters[0]?.src ?? path.join(root, OUTPUT_DIR, 'missing'))

  const picture: Picture = {
    rows: geometry.rows,
    aspect: geometry.aspect,
    share: { ...MOSAIC_FIT },
  }

  options.onPhase?.('解码')
  const images = new PosterImages(() => {}, nodePosterHost)
  await images.decodeAll([...posters, ...mosaicPosters])
  throwIfAborted()
  await yieldEventLoop()

  options.onPhase?.('计划')
  const built = setupFrame({
    posters,
    slotArtwork: mosaicPosters,
    slotPlan,
    picture,
    form,
  })
  const timelineFrames = built.totalFrames
  const exportFrames = maxFramesCap !== null
    ? Math.min(timelineFrames, maxFramesCap)
    : timelineFrames
  options.onPhase?.(encoder.kind === 'ffmpeg' ? '出帧编码' : '出帧')
  options.onProgress?.(0, exportFrames)

  const width = DESIGN_VIEWPORT.width
  const height = DESIGN_VIEWPORT.height
  const canvas = createCanvas(width, height)
  const camera = cameraForView(built)
  // 默认有损 q80（全长 q90+alpha 可达数百 MB）；CLI 可显式传 lossless / 更高 quality。
  const webpMode = options.webpMode ?? { kind: 'quality' as const, quality: 80 }

  /**
   * 画一帧并铺不透明黑底（对齐 LabStage `background:#000`）。
   *
   * `renderFrame` 用 `clearRect` 清成透明；浏览器靠舞台黑底，导出文件没有这层，
   * animated WebP 会按 blend 把透明区叠到上一帧 → 拖影。
   *
   * @param frame 帧号
   */
  const paintOpaque = (frame: number): void => {
    const progress = timelineFrames <= 1 ? 0 : frame / (timelineFrames - 1)
    renderFrame({
      canvas: canvas as unknown as HTMLCanvasElement,
      images,
      posters,
      slotArtwork: mosaicPosters,
      slotPlan,
      picture,
      setup: built,
      view: camera.viewAt(progress),
      pixelRatio: 1,
      forwardPlay: true,
    })
    const ctx = canvas.getContext('2d')
    ctx.save()
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  if (encoder.kind === 'ffmpeg') {
    // RGBA 管道直编：边画边压，无「封装」卡顿、无 PNG 落盘。
    await encodeWithFfmpeg({
      bin: encoder.bin,
      width,
      height,
      outputPath: options.outputPath,
      webpMode,
      totalFrames: exportFrames,
      paintFrame: (frame) => {
        paintOpaque(frame)
        const pixels = canvas.getContext('2d').getImageData(0, 0, width, height)
        return Buffer.from(
          pixels.data.buffer,
          pixels.data.byteOffset,
          pixels.data.byteLength,
        )
      },
      onProgress: options.onProgress,
      signal,
    })
  } else {
    await encodeWithImg2Webp({
      outputPath: options.outputPath,
      webpMode,
      totalFrames: exportFrames,
      paintPng: (frame) => {
        paintOpaque(frame)
        return canvas.toBuffer('image/png')
      },
      onProgress: (current, total) => {
        if (current >= total) options.onPhase?.('封装')
        options.onProgress?.(current, total)
      },
      signal,
    })
  }

  return {
    outputPath: options.outputPath,
    frames: exportFrames,
    width,
    height,
  }
}
