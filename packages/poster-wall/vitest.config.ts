import { defineBrowserCommand } from '@vitest/browser'
import vue from '@vitejs/plugin-vue'
import { playwright } from '@vitest/browser-playwright'
import { configDefaults, defineConfig } from 'vitest/config'
import { labAnimationApi } from './scripts/lab-api'
import { posterWall } from './scripts/vite-plugin'
import {
  openApp,
  performanceScenarios,
  posterImageLog,
  prepareLowResolutionCopies,
  resolutionTrials,
  stopMotion,
  writeReport,
  type PerfSample,
  type ResolutionTrial,
  type SeenRequest,
} from './tests/harness/sessions'
import { captureSystemLoad, type SystemLoadSnapshot } from './scripts/system-load-snapshot'

/** Requests recorded since the last drain, shared by the commands below. */
const log: SeenRequest[] = []
/** Pages already carrying a `request` listener, so a file with many tests adds it once. */
const tracked = new WeakSet<object>()

/**
 * Playwright objects the browser tests cannot reach on their own.
 *
 * The test body runs *inside* the page, so it can poll the DOM but cannot see network traffic or
 * intercept responses — and it cannot navigate, because the page belongs to the runner. These
 * commands run in Node, where the provider hands over the real `Page` and `BrowserContext`:
 * `page.route`, `page.on` and a *separate* context (with its own cache and density) all work
 * exactly as in a Playwright spec.
 */
const commands = {
  /** Starts recording requests on this page; safe to call from every test. */
  trackRequests: defineBrowserCommand(async ({ page }) => {
    if (tracked.has(page)) return
    tracked.add(page)
    page.on('request', (request) => {
      log.push({ type: request.resourceType(), pathname: new URL(request.url()).pathname })
    })
  }),
  /** Returns and clears the requests recorded since the last call. */
  drainRequests: defineBrowserCommand(async (): Promise<SeenRequest[]> => log.splice(0, log.length)),
  /**
   * Wipes what a previous test in the same file may have left behind.
   *
   * Isolation is per test *file* (a fresh browser context and page), so tests inside one file
   * share `localStorage` and globals. Unmounting the app plus this call restores a clean slate.
   */
  clearStorage: defineBrowserCommand(async ({ page }) => {
    await page.evaluate(() => {
      window.localStorage.clear()
      window.sessionStorage.clear()
    })
  }),
  /**
   * Opens a context of its own, at a chosen screen, and reports the wall's backing ratio.
   *
   * `deviceScaleFactor` cannot change inside a running context, so a real 3× screen needs a real
   * second context rather than an overridden `window.devicePixelRatio`.
   */
  measureAtDensity: defineBrowserCommand(async ({ page, context }, deviceScaleFactor: number) => {
    const base = new URL(page.url()).origin
    const fresh = await context.browser()!.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor,
    })
    try {
      const owned = await openApp(fresh, base)
      const state = await owned.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('.wall-canvas')!
        return {
          density: window.devicePixelRatio,
          backing: canvas.width / canvas.clientWidth,
          posters: Number(canvas.dataset.performancePosters ?? 0),
        }
      })
      await owned.close()
      return state
    } finally {
      await fresh.close()
    }
  }),
  /** Records the frame rate across the camera states the performance report covers. */
  measurePerformance: defineBrowserCommand(async ({ page, context }): Promise<{
    samples: PerfSample[]
    report: string
    deviceScaleFactor: number
    minFps: number
  }> => {
    // Environment is only readable here, on the Node side; the spec body runs in the page.
    const deviceScaleFactor = Number(process.env.PERF_DEVICE_SCALE_FACTOR || 2)
    const minFps = Number(process.env.PERF_MIN_FPS || 0)
    const base = new URL(page.url()).origin
    const fresh = await context.browser()!.newContext({
      viewport: {
        width: Number(process.env.PERF_VIEWPORT_WIDTH || 1280),
        height: Number(process.env.PERF_VIEWPORT_HEIGHT || 720),
      },
      deviceScaleFactor,
    })
    try {
      const owned = await openApp(fresh, base)
      const images = posterImageLog(owned)
      // Idle motion off: the samples should measure the drag, not the auto-scroll baseline.
      await stopMotion(owned)
      const samples = await performanceScenarios(owned, images)
      const report = await writeReport('performance.json', {
        recordedAt: new Date().toISOString(),
        browser: owned.context().browser()?.version() ?? 'unknown',
        viewport: { width: owned.viewportSize()?.width ?? 0, height: owned.viewportSize()?.height ?? 0 },
        deviceScaleFactor,
        metrics: samples,
      })
      await owned.close()
      return { samples, report, deviceScaleFactor, minFps }
    } finally {
      await fresh.close()
    }
  }),
  /** Compares the wall against 72 px artwork under an identical camera. */
  measureResolutionImpact: defineBrowserCommand(async ({ page, context }): Promise<{
    low: ResolutionTrial[]
    full: ResolutionTrial[]
    report: string
  }> => {
    const base = new URL(page.url()).origin
    await prepareLowResolutionCopies()
    /** Runs one variant in a context of its own, so the HTTP cache starts cold. */
    const run = async (lowResolution: boolean): Promise<ResolutionTrial[]> => {
      const fresh = await context.browser()!.newContext({ viewport: { width: 1280, height: 720 } })
      try {
        return await resolutionTrials(fresh, base, lowResolution)
      } finally {
        await fresh.close()
      }
    }
    const low = await run(true)
    const full = await run(false)
    const average = (trials: readonly ResolutionTrial[], key: 'fps' | 'fps1Low'): number =>
      Math.round((trials.reduce((sum, trial) => sum + trial[key], 0) / trials.length) * 10) / 10
    const report = await writeReport('resolution-impact.json', {
      recordedAt: new Date().toISOString(),
      method: 'same viewport, zoom, tilt and drag; only the decoded WebP size differs; 72 px copies are test-only',
      results: [...low, ...full],
      averageFps: { preview72px: average(low, 'fps'), full900px: average(full, 'fps') },
      averageFps1Low: { preview72px: average(low, 'fps1Low'), full900px: average(full, 'fps1Low') },
      fpsDeltaFullMinusPreview: Math.round((average(full, 'fps') - average(low, 'fps')) * 10) / 10,
    })
    return { low, full, report }
  }),
  /**
   * Samples OS load / memory / top CPU on the host (Node side).
   *
   * @param label Phase name
   */
  captureHostLoad: defineBrowserCommand(async (_ctx, label: string): Promise<SystemLoadSnapshot> =>
    captureSystemLoad(label),
  ),
  /**
   * Writes the Chrome lookahead bench JSON under `temp/`.
   *
   * @param report Payload
   */
  writeLookaheadReport: defineBrowserCommand(async (_ctx, report: unknown): Promise<string> => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const path = await import('node:path')
    const outDir = path.resolve('temp')
    await mkdir(outDir, { recursive: true })
    const file = path.join(outDir, 'lookahead-bench-chrome.json')
    await writeFile(file, `${JSON.stringify(report, null, 2)}\n`)
    return file
  }),
  /**
   * Reads host env flags for the lookahead browser bench (fill length, fps sweep, constrained).
   */
  getBenchFlags: defineBrowserCommand(async (): Promise<{
    fillSeconds: number
    fpsSweep: number[]
    constrained: boolean
    skipLive: boolean
  }> => {
    const constrained = process.env.BENCH_CONSTRAINED === '1'
    const fillRaw = Number(process.env.BENCH_FILL_SECONDS)
    const fillSeconds = Number.isFinite(fillRaw) && fillRaw > 0
      ? fillRaw
      : constrained ? 11 : 3
    const sweepRaw = process.env.BENCH_FPS_SWEEP?.trim()
    const fpsSweep = sweepRaw
      ? sweepRaw.split(',').map((part) => Number(part.trim())).filter((n) => n > 0)
      : constrained ? [60] : []
    const skipLive = constrained || process.env.BENCH_SKIP_LIVE === '1'
    return {
      fillSeconds,
      fpsSweep,
      constrained,
      skipLive,
    }
  }),
}

const viewport = {
  width: Number(process.env.PERF_VIEWPORT_WIDTH || 1280),
  height: Number(process.env.PERF_VIEWPORT_HEIGHT || 720),
}

export default defineConfig({
  test: {
    globalSetup: ['tests/global-setup.ts'],
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'tests/**/*.browser.test.ts'],
        },
      },
      {
        test: {
          name: 'browser',
          include: ['tests/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            // Headed when PERF_HEADED=1 — closer to a real foreground Chrome user.
            // Playwright forbids deviceScaleFactor when headed uses a null viewport.
            headless: process.env.PERF_HEADED !== '1',
            provider: playwright({
              launchOptions: {
                channel: process.env.PERF_BROWSER_CHANNEL || 'chrome',
                ...(process.env.PERF_HEADED === '1'
                  ? { args: [`--window-size=${viewport.width},${viewport.height}`] }
                  : {}),
              },
              contextOptions: process.env.PERF_HEADED === '1'
                ? {}
                : {
                    deviceScaleFactor: Number(process.env.PERF_DEVICE_SCALE_FACTOR || 2),
                    viewport,
                  },
            }),
            instances: [{ browser: 'chromium' }],
            commands,
            viewport,
            screenshotDirectory: 'test-results/screenshots',
          },
          // The page hosts one wall at a time; parallel files would fight over the canvas.
          fileParallelism: false,
          testTimeout: 300_000,
          hookTimeout: 120_000,
        },
        plugins: [posterWall(), vue(), labAnimationApi()],
      },
    ],
  },
})
