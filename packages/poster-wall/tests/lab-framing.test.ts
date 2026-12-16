import { beforeAll, describe, expect, test } from 'vitest'
import { MOSAIC_FIT, rowHeightFor } from '../src/wall/config'
import {
  LAB_DEFAULTS,
  buildLabScene,
  cameraFor,
  computeFraming,
  progressOf,
  pullProgressOf,
  type LabScene,
  type LabSettings,
  type Picture,
} from '../src/lab/scene'
import { FreeCamera } from '../src/lab/shared/camera'
import { DESIGN_VIEWPORT, letterbox } from '../src/lab/shared/viewport'
import { PICTURE_CENTRE } from '../src/lab/shared/world'
import { pixelRatioFor } from '../src/lab/render/frame'
import { readGeneratedPosters } from '../scripts/posters'
import { generateMosaic, planGeometry } from '../scripts/mosaic'
import type { Poster } from '../src/wall/types'

/**
 * 取景与两段运镜。
 *
 * 这里的数字是整段动画的地基：一张墙海报 = 一张成品海报的那个 zoom、开场镜头对准哪里、
 * 以及"画布上边界进入视野"这一刻——第二段运镜（同时下移）就是从这里开始的。
 */
describe('入口动画的取景与相机', () => {
  /** 只关心长宽比的墙素材。 */
  const posterEntries = [
    { id: 'a', title: 'a', aspect: 0.7 },
    { id: 'b', title: 'b', aspect: 1.6 },
    { id: 'c', title: 'c', aspect: 0.8 },
    { id: 'd', title: 'd', aspect: 1.4 },
  ] as unknown as Poster[]
  const viewport = { width: 1440, height: 900 }
  const settings: LabSettings = { ...LAB_DEFAULTS }
  /** 测试用的总帧数：`progressOf` 需要它来把帧号换算成进度。 */
  const TOTAL = 140

  /** 计划自己的几何（`virtual:portrait-meta` 用的是同一个函数）。 */
  let meta: ReturnType<typeof planGeometry>
  /** 这台相机用的那面墙。 */
  let scene: LabScene

  beforeAll(async () => {
    meta = planGeometry(await generateMosaic(process.cwd()))
    scene = buildLabScene(posterEntries, settings, viewport)
  }, 240_000)

  /** 固定的成品图：计划自己的行数与比例，加上 App 的取景比例。 */
  const picture = (): Picture => ({ rows: meta.rows, aspect: meta.aspect, share: { ...MOSAIC_FIT } })

  test('成品图就是取景推导出来的那张 400 行图', () => {
    expect(meta.rows).toBe(400)
    expect(meta.bands).toBe(meta.rows)
    expect(meta.width / meta.height).toBeCloseTo(meta.aspect, 9)
  })

  test('目标 zoom 让一张墙海报恰好是一张成品海报', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    expect(framing.pictureWorldHeight).toBeCloseTo(meta.rows * scene.rowHeight, 6)
    expect(framing.pictureWorldHeight / meta.rows).toBeCloseTo(scene.rowHeight, 6)
    expect(framing.posterPixels).toBeCloseTo(scene.rowHeight * framing.targetZoom, 6)
    // 画布边界 = 成品图的外沿（世界坐标中心在 `PICTURE_CENTRE`）。
    expect(framing.canvasTop).toBeCloseTo(PICTURE_CENTRE.y - framing.pictureWorldHeight / 2, 6)
    expect(framing.canvasLeft).toBeCloseTo(PICTURE_CENTRE.x - framing.pictureWorldWidth / 2, 6)
  })

  test('拉远进度旋钮直接作为相机的 settle 进度', () => {
    expect(settings.pullProgress).toBeGreaterThan(0)
    expect(pullProgressOf(settings)).toBeCloseTo(settings.pullProgress, 9)
    const slow: LabSettings = { ...settings, pullProgress: Math.min(1, settings.pullProgress * 1.05) }
    expect(pullProgressOf(slow)).toBeGreaterThan(pullProgressOf(settings))
    // 夹在 0–1。
    expect(pullProgressOf({ ...settings, pullProgress: 1e6 })).toBe(1)
  })

  test('拉远 + 下移：zoom 起步快、末段回落，pan 一路朝成品图中心走', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const camera = cameraFor(framing, settings, viewport)
    const settle = framing.settleProgress
    /** 第 k 步的 zoom 收缩比：< 1 表示这一步在继续拉远。 */
    const stepsOf = (count: number): number[] => {
      const steps = Array.from({ length: count + 1 }, (_, index) => (settle * index) / count)
      return steps.slice(1).map((step, index) => camera.viewAt(step).zoom / camera.viewAt(steps[index]!).zoom)
    }
    const ratios = stepsOf(5)
    // 缓出：每一步的 zoom 都在缩小（比值 < 1），而且**收缩得越来越少**（速度回落）。
    for (const ratio of ratios) {
      expect(ratio).toBeLessThan(1)
      expect(ratio).toBeGreaterThan(framing.targetZoom / framing.startZoom)
    }
    for (let index = 1; index < ratios.length; index += 1) {
      expect(ratios[index]!).toBeGreaterThan(ratios[index - 1]!)
    }
    // 起步确实比"匀速曲线"快：前 1/5 收缩得比匀速版更多（比值更小）。
    const linear = (framing.targetZoom / framing.startZoom) ** (1 / 5)
    expect(ratios[0]!).toBeLessThan(linear)

    // 下移：pan 从开场值单调走向终点 (0, 0)，不会回头，也不会越过去。
    expect(camera.viewAt(0).pan).toEqual({ x: settings.startX, y: settings.startY })
    let previous = settings.startY
    for (let step = 0; step <= 40; step += 1) {
      const value = camera.viewAt((settle * step) / 40).pan.y
      expect(value).toBeLessThanOrEqual(previous + 1e-9)
      expect(value).toBeGreaterThanOrEqual(0)
      previous = value
    }
    expect(camera.viewAt(settle).pan.y).toBeCloseTo(0, 6)
    expect(camera.viewAt(1).pan.y).toBeCloseTo(0, 6)

    // 到位之后 zoom 完全静止。注意 `settle = pullProgress`，
    // 默认是 ≈0.857，所以 0.7 还在拉远途中。
    for (const progress of [settle, (settle + 1) / 2, 1]) {
      expect(camera.viewAt(progress).zoom).toBeCloseTo(framing.targetZoom, 12)
    }
  })

  /** 面板上那四个控制点 → 相机用的曲线对象。 */
  const easeOf = (ease: { x1: number; y1: number; x2: number; y2: number }) => ({
    ...settings,
    moveEaseX1: ease.x1,
    moveEaseY1: ease.y1,
    moveEaseX2: ease.x2,
    moveEaseY2: ease.y2,
  })

  test('拉远曲线：末端速度归零，起点速度是曲线起始斜率的倍数', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const camera = cameraFor(framing, settings, viewport)
    const settle = framing.settleProgress
    /** 以对数 zoom 计的速度：单位归一化时间走了多少"log zoom 距离"。 */
    const speedAt = (t: number, delta = 1e-3): number => {
      const lo = Math.max(0, t - delta)
      const hi = Math.min(1, t + delta)
      const before = camera.viewAt(lo * settle).zoom
      const after = camera.viewAt(hi * settle).zoom
      return Math.abs(Math.log(before / after)) / Math.max(1e-9, hi - lo)
    }
    const total = Math.abs(Math.log(framing.startZoom / framing.targetZoom))
    // 曲线的起始斜率就是 `y1 / x1`（控制点连线的斜率），所以起点速度 = 斜率 × 匀速。
    const startSlope = settings.moveEaseY1 / settings.moveEaseX1
    expect(startSlope).toBeGreaterThan(1)
    expect(speedAt(0)).toBeCloseTo(total * startSlope, 0)
    // 终点斜率为 0（第二个控制点的 y = 1），到位时速度归零。
    expect(speedAt(1)).toBeLessThan(total * 0.1)
    // 整条曲线单调递减：不存在"中途又加速"。
    let previous = Number.POSITIVE_INFINITY
    for (let step = 0; step <= 40; step += 1) {
      const speed = speedAt(step / 40)
      expect(speed).toBeLessThanOrEqual(previous + total * 0.02)
      previous = speed
    }
  })

  test('运镜曲线可调：线性 = 匀速，两端的 zoom 不受曲线影响', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    /** 换一条曲线，量"中点退到哪"与"终点停在哪"。 */
    const withEase = (ease: { x1: number; y1: number; x2: number; y2: number }): { endpoint: number; mid: number } => {
      const camera = cameraFor(framing, easeOf(ease), viewport)
      return {
        endpoint: camera.viewAt(framing.settleProgress).zoom,
        mid: camera.viewAt(framing.settleProgress * 0.5).zoom,
      }
    }
    // 两个端点的控制点取 1/3 与 2/3 时曲线严格等于 y = x：中点恰好是几何平均。
    const linear = { x1: 1 / 3, y1: 1 / 3, x2: 2 / 3, y2: 2 / 3 }
    expect(withEase(linear).mid).toBeCloseTo(Math.sqrt(framing.startZoom * framing.targetZoom), 6)
    // 开口越"冲"，中点退得越远（zoom 更小）。
    const mild = { x1: 0.4, y1: 0.55, x2: 0.6, y2: 1 }
    const strong = { x1: 0.15, y1: 0.9, x2: 0.4, y2: 1 }
    expect(withEase(strong).mid).toBeLessThan(withEase(mild).mid)
    expect(withEase(mild).mid).toBeLessThan(withEase(linear).mid)
    // 两端恒定：曲线只改中段的速度分布。
    for (const ease of [linear, mild, strong, { x1: 0.1, y1: 0.05, x2: 0.9, y2: 0.95 }]) {
      expect(withEase(ease).endpoint).toBeCloseTo(framing.targetZoom, 9)
    }
    // 缓入（起始斜率 < 1）也能用：中点退得更少（zoom 更大）。
    expect(withEase({ x1: 0.9, y1: 0.05, x2: 0.6, y2: 1 }).mid).toBeGreaterThan(withEase(linear).mid)
  })

  test('progressAtZoom 是 zoom 曲线的反函数（阈值因此落在正确的帧上）', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const camera = cameraFor(framing, settings, viewport)
    for (const zoom of [framing.startZoom, 0.5, 0.178, 0.021, framing.targetZoom]) {
      const progress = camera.progressAtZoom(zoom)
      expect(progress).toBeGreaterThanOrEqual(0)
      expect(progress).toBeLessThanOrEqual(framing.settleProgress + 1e-12)
      // 反解回来必须落回同一个 zoom（端点处 zoom 被夹，所以只比区间内的值）。
      if (zoom < framing.startZoom && zoom > framing.targetZoom) {
        expect(camera.viewAt(progress).zoom).toBeCloseTo(zoom, 6)
      }
    }
    // 阈值越靠外越早：缓出之后 0.178 仍然早于 0.021。
    expect(camera.progressAtZoom(0.178)).toBeLessThan(camera.progressAtZoom(0.021))
  })

  test('拉远曲线的行进比例：缓出把大部分行程压在开头', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const camera = cameraFor(framing, settings, viewport)
    /**
     * 某个进度处，zoom 走完的比例（对数空间）。
     *
     * zoom 是 `start·ratio^te`，所以 `te = log(zoom/start) / log(target/start)`。
     */
    const fractionAt = (progress: number): number =>
      Math.log(camera.viewAt(progress).zoom / framing.startZoom) /
      Math.log(framing.targetZoom / framing.startZoom)

    const settle = framing.settleProgress
    // 两端固定。
    expect(fractionAt(0)).toBeCloseTo(0, 9)
    expect(fractionAt(settle)).toBeCloseTo(1, 9)
    // 单调递增。
    let previous = 0
    for (let step = 0; step <= 40; step += 1) {
      const value = fractionAt((settle * step) / 40)
      expect(value).toBeGreaterThanOrEqual(previous - 1e-9)
      previous = value
    }
    // 缓出：中点已经走过一大半；换成线性曲线时中点正好走到一半。
    expect(fractionAt(settle / 2)).toBeGreaterThan(0.75)
    const linear = cameraFor(framing, easeOf({ x1: 1 / 3, y1: 1 / 3, x2: 2 / 3, y2: 2 / 3 }), viewport)
    expect(Math.log(linear.viewAt(settle / 2).zoom / framing.startZoom) /
      Math.log(framing.targetZoom / framing.startZoom)).toBeCloseTo(0.5, 6)
    // zoom 的中点比几何平均更远。
    expect(camera.viewAt(settle / 2).zoom)
      .toBeLessThan(Math.sqrt(framing.startZoom * framing.targetZoom))
    // 两端的包络：终点正对成品图的中心（x 轴原点在它左边 1181，所以中心不在 0）。
    expect(camera.startPoint).toEqual({ x: -settings.startX, y: -settings.startY })
    expect(camera.endPoint.x).toBeCloseTo(PICTURE_CENTRE.x, 12)
    expect(camera.endPoint.y).toBeCloseTo(PICTURE_CENTRE.y, 12)
  })

  test('镜头是单调的：越往后 zoom 越小、pan 越靠近终点', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const camera = cameraFor(framing, settings, viewport)
    let previousZoom = Number.POSITIVE_INFINITY
    for (let step = 0; step <= 60; step += 1) {
      const view = camera.viewAt(step / 60)
      expect(view.zoom).toBeLessThanOrEqual(previousZoom + 1e-12)
      previousZoom = view.zoom
    }
    // 水平方向与竖直方向同步（同一个滑块），所以两轴的行程比例相同。
    for (const progress of [0, 0.25, 0.4, 1]) {
      const view = camera.viewAt(progress)
      const fraction = 1 - view.pan.y / settings.startY
      // 终点 pan 是成品图中心的相反数，所以 x 轴从 `startX` 走到 `-PICTURE_CENTRE.x`。
      const endX = -PICTURE_CENTRE.x
      expect(view.pan.x).toBeCloseTo(settings.startX + (endX - settings.startX) * fraction, 6)
    }
  })

  test('每一帧都是帧号的纯函数', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const camera = cameraFor(framing, settings, viewport)
    for (const index of [0, 7, 30, TOTAL - 1]) {
      const first = camera.viewAt(progressOf(index, TOTAL).progress)
      expect(camera.viewAt(progressOf(index, TOTAL).progress)).toEqual(first)
    }
    expect(progressOf(-5, TOTAL).index).toBe(0)
    expect(progressOf(999, TOTAL).index).toBe(TOTAL - 1)
    expect(progressOf(0, TOTAL).progress).toBe(0)
    expect(progressOf(TOTAL - 1, TOTAL).progress).toBe(1)
  })

  test('自由视野：zoom 固定、pan 固定，只换镜头不改计划', () => {
    const framing = computeFraming(viewport, scene, settings, picture())
    const still = new FreeCamera({ zoom: framing.targetZoom, pan: { x: 0, y: 0 } }, viewport)
    for (const progress of [0, 0.3, 0.9, 1]) expect(still.viewAt(progress).pan).toEqual({ x: 0, y: 0 })
  })

  test('逻辑视口固定，预览分辨率随显示宽度和设备密度变化', () => {
    expect(DESIGN_VIEWPORT).toEqual({ width: 1920, height: 1080 })
    expect(DESIGN_VIEWPORT.width / DESIGN_VIEWPORT.height).toBeCloseTo(16 / 9, 9)
    expect(pixelRatioFor(1920, 1)).toBe(1)
    expect(pixelRatioFor(960, 2)).toBe(1)
    expect(pixelRatioFor(375, 3) * DESIGN_VIEWPORT.width).toBe(1125)
    expect(pixelRatioFor(375, 4)).toBe(pixelRatioFor(375, 3))
  })

  test('letterbox 把 16:9 放进任意容器并居中', () => {
    const wide = letterbox({ width: 1000, height: 400 })
    expect(wide.width / wide.height).toBeCloseTo(16 / 9, 9)
    expect(wide.width).toBeCloseTo(400 * (16 / 9), 9)
    expect(wide.left).toBeCloseTo((1000 - wide.width) / 2, 9)
    const tall = letterbox({ width: 400, height: 1000 })
    expect(tall.height).toBeCloseTo(400 / (16 / 9), 9)
    expect(tall.top).toBeCloseTo((1000 - tall.height) / 2, 9)
  })

  test('换视口换的是行高与取景，不是"一张海报 = 一行"这条等式', () => {
    const fixed = picture()
    const tall = buildLabScene(posterEntries, settings, { width: 900, height: 1600 })
    expect(tall.rowHeight).toBe(rowHeightFor({ width: 900, height: 1600 }))
    const framed = computeFraming({ width: 900, height: 1600 }, tall, settings, fixed)
    expect(framed.pictureWorldHeight / fixed.rows).toBeCloseTo(tall.rowHeight, 6)
    expect(framed.posterPixels).toBeCloseTo(tall.rowHeight * framed.targetZoom, 6)
  })

  test('海报目录就是构建写出来的那份', async () => {
    const entries = await readGeneratedPosters(process.cwd())
    expect(entries.length).toBeGreaterThan(10)
    for (const entry of entries) expect(entry.aspect).toBeGreaterThan(0)
  })
})
