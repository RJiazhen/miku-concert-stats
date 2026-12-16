/**
 * CLI：把 lab 入场动画编成 animated WebP（ffmpeg libwebp，或 img2webp 回退）。
 *
 * ```
 * pnpm run export:lab-webp -- --fill-seconds 1
 * pnpm run export:lab-webp -- --out temp/lab.webp --quality 90
 * ```
 */

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  exportLabWebp,
  LAB_EXPORT_WEBP_NAME,
} from '../src/lab/export/render-lab-frames.ts'

/**
 * 解析 `--key value` / `--key=value` / 布尔旗标。
 *
 * @param argv `process.argv.slice(2)`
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
 * 入口：跑导出并打印进度到 stderr。
 */
const main = async (): Promise<void> => {
  const args = parseArgs(process.argv.slice(2))
  if (args.help === true || args.h === true) {
    console.log(`Usage: pnpm run export:lab-webp -- [options]

Options:
  --fill-seconds <n>   Override fillSeconds (smoke: 1)
  --frames <n>         Only first N timeline frames (smoke: 10)
  --out <path>         Output WebP (default: temp/${LAB_EXPORT_WEBP_NAME})
  --quality <0-100>    Lossy quality instead of lossless
  --root <path>        Repo root (default: cwd)

Requires ffmpeg with libwebp, or img2webp (brew install webp).
`)
    return
  }

  const root = typeof args.root === 'string' ? path.resolve(args.root) : process.cwd()
  const out = typeof args.out === 'string'
    ? path.resolve(args.out)
    : path.join(root, 'temp', LAB_EXPORT_WEBP_NAME)
  const fillSeconds = typeof args['fill-seconds'] === 'string'
    ? Number(args['fill-seconds'])
    : undefined
  const frames = typeof args.frames === 'string' ? Number(args.frames) : undefined
  const quality = typeof args.quality === 'string' ? Number(args.quality) : undefined

  const started = Date.now()
  let lastLog = 0
  const result = await exportLabWebp({
    root,
    outputPath: out,
    fillSeconds: Number.isFinite(fillSeconds) ? fillSeconds : undefined,
    maxFrames: Number.isFinite(frames) ? frames : undefined,
    webpMode: Number.isFinite(quality)
      ? { kind: 'quality', quality: quality! }
      : undefined,
    onProgress: (current, total) => {
      const now = Date.now()
      if (current === total || current === 0 || now - lastLog > 500) {
        lastLog = now
        process.stderr.write(`\rexport ${current}/${total}`)
      }
    },
  })
  process.stderr.write('\n')
  console.log(JSON.stringify({
    ...result,
    ms: Date.now() - started,
  }, null, 2))
}

const isDirect = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1]!)).href

if (isDirect) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
