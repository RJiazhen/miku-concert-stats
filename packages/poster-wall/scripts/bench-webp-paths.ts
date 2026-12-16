/**
 * 对比「后端原生 ffmpeg」与「浏览器方案编码器 @jsquash/webp（wasm）」在
 * quality 100 / 90 / 80 下的生成速度与体积。
 *
 * 共用同一批出帧 RGBA（短片段）：
 * - backend：ffmpeg `libwebp_anim` 一次编完动画
 * - browser-scheme：@jsquash/webp 逐帧有损（与浏览器 wasm 同源），再 `webpmux` 合成
 *
 * ```
 * pnpm exec tsx scripts/bench-webp-paths.ts
 * pnpm exec tsx scripts/bench-webp-paths.ts --frames 30
 * ```
 */

import { spawn } from 'node:child_process'
import { mkdir, writeFile, rm, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import {
  exportLabWebp,
  resolveFfmpegWithLibwebp,
  LAB_EXPORT_FPS,
} from '../src/lab/export/render-lab-frames.ts'

const QUALITIES = [100, 90, 80] as const
const DEFAULT_FRAMES = 48

/**
 * 解析 `--key value` 参数。
 *
 * @param argv process.argv.slice(2)
 */
const parseArgs = (argv: string[]): Record<string, string | boolean> => {
  const out: Record<string, string | boolean> = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!
    if (!token.startsWith('--')) continue
    const body = token.slice(2)
    const eq = body.indexOf('=')
    if (eq >= 0) {
      out[body.slice(0, eq)] = body.slice(eq + 1)
      continue
    }
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      out[body] = next
      i += 1
      continue
    }
    out[body] = true
  }
  return out
}

/**
 * 跑命令并计时。
 *
 * @param command 可执行文件
 * @param args 参数
 */
const runTimed = async (
  command: string,
  args: readonly string[],
): Promise<{ code: number; ms: number; stderr: string }> => {
  const started = Date.now()
  const child = spawn(command, [...args], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8')
  })
  const code: number = await new Promise((resolve) => {
    child.on('error', () => resolve(127))
    child.on('close', (exit) => resolve(exit ?? 127))
  })
  return { code, ms: Date.now() - started, stderr }
}

/**
 * 原生 ffmpeg 从串联 raw 编 animated WebP。
 */
const encodeBackendFromRaw = async (args: {
  bin: string
  rawPath: string
  frames: number
  width: number
  height: number
  quality: number
  outputPath: string
}): Promise<number> => {
  const started = Date.now()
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
    args.rawPath,
    '-frames:v',
    String(args.frames),
    '-vf',
    'format=yuv420p',
    '-c:v',
    'libwebp_anim',
    '-lossless',
    '0',
    '-quality',
    String(args.quality),
    '-loop',
    '0',
    '-an',
    args.outputPath,
  ]
  const child = spawn(args.bin, ffmpegArgs, { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8')
  })
  const code: number = await new Promise((resolve) => {
    child.on('error', () => resolve(127))
    child.on('close', (exit) => resolve(exit ?? 127))
  })
  if (code !== 0) {
    throw new Error(`ffmpeg q${args.quality} failed: ${stderr.trim() || code}`)
  }
  return Date.now() - started
}

/**
 * 浏览器方案：@jsquash/webp wasm 逐帧 + webpmux 合成。
 */
const encodeBrowserScheme = async (args: {
  frameDir: string
  frames: number
  width: number
  height: number
  quality: number
  outputPath: string
  encode: (data: ImageData, options?: { quality?: number }) => Promise<ArrayBuffer>
}): Promise<{ encodeMs: number; muxMs: number }> => {
  const delayMs = Math.round(1000 / LAB_EXPORT_FPS)
  const stillDir = path.join(args.frameDir, `still-q${args.quality}`)
  await rm(stillDir, { recursive: true, force: true })
  await mkdir(stillDir, { recursive: true })

  const bytesPerFrame = args.width * args.height * 4
  const stillPaths: string[] = []
  const encodeStarted = Date.now()
  for (let i = 0; i < args.frames; i += 1) {
    const raw = await readFile(path.join(args.frameDir, `frame-${String(i).padStart(4, '0')}.rgba`))
    if (raw.byteLength !== bytesPerFrame) {
      throw new Error(`frame ${i} size mismatch`)
    }
    const imageData = {
      data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength),
      width: args.width,
      height: args.height,
      colorSpace: 'srgb',
    } as ImageData
    const encoded = await args.encode(imageData, { quality: args.quality })
    const stillPath = path.join(stillDir, `f-${String(i).padStart(4, '0')}.webp`)
    await writeFile(stillPath, Buffer.from(encoded))
    stillPaths.push(stillPath)
  }
  const encodeMs = Date.now() - encodeStarted

  const muxArgs: string[] = []
  for (const still of stillPaths) {
    // shell 惯例：`-frame file.webp +di` 拆成三个 argv
    muxArgs.push('-frame', still, `+${delayMs}`)
  }
  muxArgs.push('-loop', '0', '-o', args.outputPath)
  const muxStarted = Date.now()
  const mux = await runTimed('webpmux', muxArgs)
  if (mux.code !== 0) {
    throw new Error(`webpmux failed: ${mux.stderr.trim() || mux.code}`)
  }
  return { encodeMs, muxMs: Date.now() - muxStarted }
}

/**
 * 短导出后抽出 RGBA，供两条路径复用。
 */
const captureRawFrames = async (
  root: string,
  workDir: string,
  frames: number,
): Promise<{ width: number; height: number; concatRaw: string; frameCount: number }> => {
  await rm(workDir, { recursive: true, force: true })
  await mkdir(workDir, { recursive: true })

  const probeOut = path.join(workDir, 'probe.webp')
  const result = await exportLabWebp({
    root,
    outputPath: probeOut,
    maxFrames: frames,
    webpMode: { kind: 'quality', quality: 80 },
    form: { fillSeconds: Math.max(1, frames / LAB_EXPORT_FPS) },
  })
  const bin = await resolveFfmpegWithLibwebp()
  if (bin === null) throw new Error('需要带 libwebp 的 ffmpeg')

  const concatRaw = path.join(workDir, 'all.rgba')
  const dump = await runTimed(bin, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    probeOut,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    concatRaw,
  ])
  if (dump.code !== 0) throw new Error(`extract rgba failed: ${dump.stderr}`)

  const bytesPerFrame = result.width * result.height * 4
  const all = await readFile(concatRaw)
  const gotFrames = Math.floor(all.byteLength / bytesPerFrame)
  const useFrames = Math.min(frames, gotFrames)
  for (let i = 0; i < useFrames; i += 1) {
    const slice = all.subarray(i * bytesPerFrame, (i + 1) * bytesPerFrame)
    await writeFile(path.join(workDir, `frame-${String(i).padStart(4, '0')}.rgba`), slice)
  }
  return {
    width: result.width,
    height: result.height,
    concatRaw,
    frameCount: useFrames,
  }
}

/**
 * 入口。
 */
const main = async (): Promise<void> => {
  const args = parseArgs(process.argv.slice(2))
  const root = process.cwd()
  const frames = typeof args.frames === 'string' && Number.isFinite(Number(args.frames))
    ? Math.max(2, Math.floor(Number(args.frames)))
    : DEFAULT_FRAMES
  const workDir = path.join(root, 'temp', 'bench-webp-paths')

  const require = createRequire(import.meta.url)
  const encodeMod = await import(pathToFileURL(require.resolve('@jsquash/webp/encode.js')).href) as {
    default: (data: ImageData, options?: { quality?: number }) => Promise<ArrayBuffer>
    init: (module?: BufferSource | WebAssembly.Module | null, opts?: object) => Promise<unknown>
  }
  const wasmPath = require.resolve('@jsquash/webp/codec/enc/webp_enc_simd.wasm')
  const wasmModule = await WebAssembly.compile(await readFile(wasmPath))
  await encodeMod.init(null, {
    /**
     * 用本机编译好的 Module 实例化，避免 Node 里 fetch(file:// wasm) 失败。
     *
     * @param imports wasm imports
     * @param callback emscripten 回调
     */
    instantiateWasm: (
      imports: WebAssembly.Imports,
      callback: (instance: WebAssembly.Instance) => void,
    ) => {
      const instance = new WebAssembly.Instance(wasmModule, imports)
      callback(instance)
      return instance.exports
    },
  })
  const encode = encodeMod.default

  console.log(`Capturing ${frames} frames @ ${LAB_EXPORT_FPS}fps …`)
  const captureStarted = Date.now()
  const captured = await captureRawFrames(root, workDir, frames)
  const { width, height, concatRaw, frameCount } = captured
  console.log(
    `Capture done in ${Date.now() - captureStarted}ms `
      + `(${width}x${height}, ${frameCount} frames)`,
  )

  const bin = await resolveFfmpegWithLibwebp()
  if (bin === null) throw new Error('需要带 libwebp 的 ffmpeg（brew install ffmpeg-full）')

  type Row = {
    quality: number
    backendMs: number
    backendBytes: number
    browserEncodeMs: number
    browserMuxMs: number
    browserBytes: number
  }
  const rows: Row[] = []

  for (const quality of QUALITIES) {
    const backendOut = path.join(workDir, `backend-q${quality}.webp`)
    const browserOut = path.join(workDir, `browser-q${quality}.webp`)
    process.stderr.write(`q${quality}: backend ffmpeg…\n`)
    const backendMs = await encodeBackendFromRaw({
      bin,
      rawPath: concatRaw,
      frames: frameCount,
      width,
      height,
      quality,
      outputPath: backendOut,
    })
    const backendBytes = (await stat(backendOut)).size

    process.stderr.write(`q${quality}: browser-scheme @jsquash + webpmux…\n`)
    const browser = await encodeBrowserScheme({
      frameDir: workDir,
      frames: frameCount,
      width,
      height,
      quality,
      outputPath: browserOut,
      encode,
    })
    const browserBytes = (await stat(browserOut)).size
    rows.push({
      quality,
      backendMs,
      backendBytes,
      browserEncodeMs: browser.encodeMs,
      browserMuxMs: browser.muxMs,
      browserBytes,
    })
  }

  console.log('\n## WebP path comparison (shared RGBA frames, encode only)')
  console.log(`frames=${frameCount}  size=${width}x${height}  fps=${LAB_EXPORT_FPS}`)
  console.log(
    'quality | backend ms | backend MB | browser ms (enc+mux) | browser MB | browser/backend',
  )
  for (const row of rows) {
    const browserTotal = row.browserEncodeMs + row.browserMuxMs
    const ratio = browserTotal / Math.max(1, row.backendMs)
    console.log(
      `q${String(row.quality).padEnd(3)} | `
        + `${String(row.backendMs).padStart(10)} | `
        + `${(row.backendBytes / 1e6).toFixed(2).padStart(10)} | `
        + `${String(browserTotal).padStart(8)} (${row.browserEncodeMs}+${row.browserMuxMs}) | `
        + `${(row.browserBytes / 1e6).toFixed(2).padStart(10)} | `
        + `${ratio.toFixed(1)}×`,
    )
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  main().catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
}
