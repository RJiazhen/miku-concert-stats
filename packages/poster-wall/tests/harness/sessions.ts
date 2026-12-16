/**
 * Measurement sessions run on the Node side, in a browser context the command owns.
 *
 * Two tests are shaped like "drive a fresh browser session and record what happened": the source
 * resolution A/B and the frame-rate recording. Both need a cold HTTP cache per variant, per-test
 * `deviceScaleFactor`, and `page.route` — none of which the shared test page can offer. So the
 * measuring lives here, where a real Playwright `BrowserContext` is available, and the specs only
 * assert on the numbers it returns.
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { BrowserContext, Page } from 'playwright'
import sharp from 'sharp'
import { OUTPUT_DIR } from '../../scripts/posters'

/** One request the page made, as recorded on the Node side. */
export type SeenRequest = { type: string; pathname: string }

/** Frame and paint timings for one scenario. */
export type PerfSample = {
  name: string
  fps: number
  fps1Low: number
  frameMs: { p50: number; p95: number; p99: number; max: number }
  paintMs: { p50: number; p95: number; p99: number; max: number }
  slowFrames: { over16_7ms: number; over33ms: number }
  longTasks: { count: number; durationMs: number }
  encode: 'standard' | 'detail' | null
  canvasPixelRatio: number
  visiblePosters: number
}

/** Result of one source-resolution variant at the same camera. */
export type ResolutionTrial = {
  sourceMode: 'low-72px' | 'wall-900px'
  trial: number
  fps: number
  fps1Low: number
  frameMs: { p50: number; p95: number; p99: number; max: number }
  slowFrames: { over16_7ms: number; over33ms: number }
  visiblePosters: number
  imageRequestsLoaded: number
}

/** Directory the shrunk copies are written to; test-only, never part of the app build. */
export const LOW_RES_DIR = path.resolve('test-results/resolution-low')

/**
 * Writes 72 px blurred copies of every wall encode.
 *
 * They answer one question — does the wall's frame rate depend on how many pixels each artwork
 * carries — by giving the browser far less to decode and draw while keeping every other variable
 * identical.
 */
export const prepareLowResolutionCopies = async (): Promise<number> => {
  await mkdir(LOW_RES_DIR, { recursive: true })
  const generatedDir = path.resolve(OUTPUT_DIR)
  const files = (await readdir(generatedDir)).filter((file) => file.endsWith('-wall.webp'))
  await Promise.all(files.map(async (file) => {
    await sharp(path.join(generatedDir, file))
      .resize({ width: 72, withoutEnlargement: true })
      .blur(2)
      .webp({ quality: 42 })
      .toFile(path.join(LOW_RES_DIR, file))
  }))
  return files.length
}

/**
 * Opens the app in a context and waits until it has painted.
 *
 * The app is served by the runner's own dev server, so `goto('/index.html')` boots the real entry
 * point — the same HTML a visitor gets, including the virtual poster module.
 */
export const openApp = async (context: BrowserContext, base: string): Promise<Page> => {
  const page = await context.newPage()
  await page.goto(new URL('/index.html', base).href, { waitUntil: 'networkidle' })
  await page.waitForFunction(
    () => Number(document.querySelector<HTMLElement>('.wall-canvas')?.dataset.performancePosters ?? 0) > 0,
    null,
    { timeout: 30_000 },
  )
  return page
}

/** Panel sliders, in template order; index 3 is zoom. The order is fixed by `ControlPanel.vue`. */
const SLIDER_ORDER = { rows: 0, speed: 1, tilt: 2, zoom: 3 } as const

/** Moves a slider to an edge of its range, the way the panel does. */
const setSlider = async (page: Page, label: keyof typeof SLIDER_ORDER, value: 'min' | 'max'): Promise<void> => {
  const slider = page.locator('.controls label input').nth(SLIDER_ORDER[label])
  await slider.evaluate((input: HTMLInputElement, edge) => {
    input.value = edge === 'min' ? input.min : input.max
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

/**
 * Hides the control panel so it cannot cover the artwork being dragged.
 *
 * Selected by class, not by label: the panel's text is translated, and this runs in a page whose
 * language the app decides.
 */
const hideControls = async (page: Page): Promise<void> => {
  const toggle = page.locator('.control-toggle')
  if ((await toggle.count()) === 0) return
  if ((await page.locator('.controls label input').count()) > 0) await toggle.click()
}

/**
 * Re-opens the control panel.
 *
 * Scenarios hide the panel before each drag, so every later scenario has to bring it back before
 * it can touch a slider.
 */
const showControls = async (page: Page): Promise<void> => {
  if ((await page.locator('.controls label input').count()) > 0) return
  const toggle = page.locator('.control-toggle')
  if ((await toggle.count()) > 0) await toggle.click()
}

/** Clicks the play/pause button if the wall is currently drifting. */
export const stopMotion = async (page: Page): Promise<void> => {
  const button = page.locator('.control-actions button').last()
  if ((await button.count()) === 0) return
  await button.click().catch(() => undefined)
  await page.waitForTimeout(120)
}

/** Drags across the wall for 30 steps: the gesture every sample is taken during. */
const drag = async (page: Page): Promise<void> => {
  const bounds = await page.getByRole('application').boundingBox()
  if (bounds === null) throw new Error('the canvas is not visible')
  const start = { x: bounds.x + bounds.width * 0.55, y: bounds.y + bounds.height * 0.72 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (let step = 1; step <= 30; step += 1) {
    await page.mouse.move(start.x + step * 6, start.y - step * 2, { steps: 1 })
    await page.waitForTimeout(16)
  }
  await page.mouse.up()
}

/** Starts sampling frame intervals, paint durations and long tasks inside the page. */
const beginSampling = (page: Page): Promise<void> => page.evaluate(() => {
  const scope = window as typeof window & {
    __perf?: { frames: number[]; tasks: number[]; paints: number[]; active: boolean; lastFrame: string }
  }
  if (scope.__perf === undefined) {
    scope.__perf = { frames: [], tasks: [], paints: [], active: false, lastFrame: '' }
    let previous = 0
    const tick = (time: number): void => {
      const perf = scope.__perf
      if (perf === undefined) return
      if (perf.active) {
        if (previous !== 0) perf.frames.push(time - previous)
        const canvas = document.querySelector<HTMLElement>('.wall-canvas')
        const frame = canvas?.dataset.performanceFrame ?? ''
        if (frame !== perf.lastFrame) {
          perf.lastFrame = frame
          perf.paints.push(Number(canvas?.dataset.performancePaintMs ?? 0))
        }
        previous = time
      } else previous = 0
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    try {
      new PerformanceObserver((list) => {
        if (scope.__perf?.active === true) for (const entry of list.getEntries()) scope.__perf.tasks.push(entry.duration)
      }).observe({ type: 'longtask' })
    } catch {
      // Long task timing is not exposed in every browser.
    }
  }
  scope.__perf.frames = []
  scope.__perf.tasks = []
  scope.__perf.paints = []
  scope.__perf.lastFrame = ''
  scope.__perf.active = true
})

/** Stops sampling and returns the collected intervals. */
const endSampling = (page: Page): Promise<{ frames: number[]; tasks: number[]; paints: number[] }> =>
  page.evaluate(() => {
    const scope = window as typeof window & {
      __perf?: { frames: number[]; tasks: number[]; paints: number[]; active: boolean; lastFrame: string }
    }
    const perf = scope.__perf
    if (perf === undefined) return { frames: [], tasks: [], paints: [] }
    perf.active = false
    return { frames: perf.frames, tasks: perf.tasks, paints: perf.paints }
  })

/** Percentile of an unsorted sample set. */
const quantile = (values: readonly number[], p: number): number => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? 0
}

/** Rounds to one decimal, so reports read cleanly. */
const round = (value: number): number => Math.round(value * 10) / 10

/**
 * Which poster encode the page drew from, read from the bytes it fetched.
 *
 * A JS module request for the same file also appears in the list (the virtual module imports it),
 * so only URLs that were actually fetched as images count.
 */
const encodeOf = (images: readonly string[]): 'standard' | 'detail' | null => {
  const last = images[images.length - 1]
  if (last === undefined) return null
  return last.includes('-detail.webp') ? 'detail' : 'standard'
}

/** Collects the poster-image URLs a page has loaded. */
export const posterImageLog = (page: Page): string[] => {
  const images: string[] = []
  page.on('requestfinished', (request) => {
    if (request.resourceType() !== 'image') return
    const { pathname } = new URL(request.url())
    if (/-wall\.webp$|-detail\.webp$/.test(pathname)) images.push(pathname)
  })
  return images
}

/**
 * Records one scenario: set up, drag, and summarise the frame intervals.
 *
 * @param setup Camera and panel state the scenario wants before the drag starts.
 * @param images Poster-image log of the page, for the encode readout.
 */
export const sampleScenario = async (
  page: Page,
  name: string,
  setup: () => Promise<void>,
  images: readonly string[],
): Promise<PerfSample> => {
  await setup()
  await page.waitForTimeout(1200)
  const startedAt = await page.evaluate(() => performance.now())
  await beginSampling(page)
  await drag(page)
  await page.waitForTimeout(1000)
  const { frames, tasks, paints } = await endSampling(page)
  const elapsed = await page.evaluate(() => performance.now()) - startedAt
  const slowest = [...frames].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(frames.length * 0.01)))
  const details = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.wall-canvas')
    return {
      ratio: canvas === null ? 0 : canvas.width / Math.max(1, canvas.clientWidth),
      posters: Number(canvas?.dataset.performancePosters ?? 0),
    }
  })
  return {
    name,
    fps: round(frames.length / (elapsed / 1000)),
    fps1Low: round(1000 / (slowest.reduce((sum, ms) => sum + ms, 0) / slowest.length)),
    frameMs: {
      p50: round(quantile(frames, 0.5)),
      p95: round(quantile(frames, 0.95)),
      p99: round(quantile(frames, 0.99)),
      max: round(frames.length === 0 ? 0 : Math.max(...frames)),
    },
    paintMs: {
      p50: round(quantile(paints, 0.5)),
      p95: round(quantile(paints, 0.95)),
      p99: round(quantile(paints, 0.99)),
      max: round(paints.length === 0 ? 0 : Math.max(...paints)),
    },
    slowFrames: {
      over16_7ms: frames.filter((ms) => ms > 16.7).length,
      over33ms: frames.filter((ms) => ms > 33).length,
    },
    longTasks: { count: tasks.length, durationMs: round(tasks.reduce((sum, ms) => sum + ms, 0)) },
    encode: encodeOf(images),
    canvasPixelRatio: round(details.ratio),
    visiblePosters: details.posters,
  }
}

/**
 * Walks the camera through the states the performance report covers, sampling each.
 *
 * Every scenario drags at the camera it just set, which is when the wall does the most work:
 * culling runs, images switch encode, and the strip-free painter redraws every visible copy.
 */
export const performanceScenarios = async (page: Page, images: string[]): Promise<PerfSample[]> => {
  const samples: PerfSample[] = []
  /** Sets a zoom edge and hides the panel so it cannot cover the drag path. */
  const zoomTo = (edge: 'min' | 'max') => async (): Promise<void> => {
    await showControls(page)
    await setSlider(page, 'zoom', edge)
    await hideControls(page)
  }
  samples.push(await sampleScenario(page, 'zoom-out-to-minimum', zoomTo('min'), images))
  samples.push(await sampleScenario(page, 'zoom-in-to-maximum', zoomTo('max'), images))
  samples.push(await sampleScenario(page, 'tilt-to-maximum', async () => {
    await showControls(page)
    await setSlider(page, 'tilt', 'max')
    await hideControls(page)
  }, images))
  samples.push(await sampleScenario(page, 'drag-at-maximum-zoom-and-tilt', async () => undefined, images))
  samples.push(await sampleScenario(page, 'zoom-to-minimum-while-tilted', zoomTo('min'), images))
  for (let trial = 1; trial <= 3; trial += 1) {
    samples.push(await sampleScenario(page, `drag-at-minimum-zoom-and-tilt-trial-${trial}`, async () => undefined, images))
  }
  return samples
}

/**
 * Runs one source-resolution variant three times at a fixed far-out camera.
 *
 * @param lowResolution Serve the 72 px copies instead of the real encodes.
 */
export const resolutionTrials = async (
  context: BrowserContext,
  base: string,
  lowResolution: boolean,
): Promise<ResolutionTrial[]> => {
  const page = await openApp(context, base)
  const images = posterImageLog(page)
  if (lowResolution) {
    const prepared = new Set(await readdir(LOW_RES_DIR))
    await page.route('**/*-wall.webp', async (route) => {
      const name = path.basename(new URL(route.request().url()).pathname)
      if (!prepared.has(name)) return route.continue()
      await route.fulfill({ path: path.join(LOW_RES_DIR, name), contentType: 'image/webp' })
    })
  }
  // The A/B is about the far-out wall, so both variants sit at the same minimum-zoom, maximum-tilt
  // camera with the panel out of the way.
  await setSlider(page, 'zoom', 'min')
  await setSlider(page, 'tilt', 'max')
  await hideControls(page)
  await page.waitForTimeout(1800)
  if (images.length === 0) throw new Error('the wall loaded no poster images')

  const trials: ResolutionTrial[] = []
  for (let trial = 1; trial <= 3; trial += 1) {
    const startedAt = await page.evaluate(() => performance.now())
    await beginSampling(page)
    await drag(page)
    await page.waitForTimeout(1000)
    const { frames } = await endSampling(page)
    const elapsed = await page.evaluate(() => performance.now()) - startedAt
    const slowest = [...frames].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(frames.length * 0.01)))
    const posters = await page.evaluate(() => Number(document.querySelector<HTMLCanvasElement>('.wall-canvas')?.dataset.performancePosters ?? 0))
    trials.push({
      sourceMode: lowResolution ? 'low-72px' : 'wall-900px',
      trial,
      fps: round(frames.length / (elapsed / 1000)),
      fps1Low: round(1000 / (slowest.reduce((sum, ms) => sum + ms, 0) / slowest.length)),
      frameMs: {
        p50: round(quantile(frames, 0.5)),
        p95: round(quantile(frames, 0.95)),
        p99: round(quantile(frames, 0.99)),
        max: round(frames.length === 0 ? 0 : Math.max(...frames)),
      },
      slowFrames: {
        over16_7ms: frames.filter((ms) => ms > 16.7).length,
        over33ms: frames.filter((ms) => ms > 33).length,
      },
      visiblePosters: posters,
      imageRequestsLoaded: images.length,
    })
  }
  await page.close()
  return trials
}

/** Writes a JSON report and returns its path. */
export const writeReport = async (name: string, report: unknown): Promise<string> => {
  const file = path.resolve('test-results', name)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(report, null, 2)}\n`)
  return file
}
