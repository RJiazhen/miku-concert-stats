import { posterWallPlaceholders } from '../../../shared/poster-wall-placeholders'
import { openingPatchBoxOf } from '../src/lab/data/plan/opening'
import { gunzipSync } from 'node:zlib'
import { bakeWallFrames, openingCapacity } from '../scripts/bake-wall-frames'
import { decodeWallFrames } from '../src/wall/wall-frames'
import { beforeAll, describe, expect, test } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { rowSpeed, rowDirection } from '../src/wall/layout'
import { POSTER_GAP, MIN_ZOOM, WALL_DRIFT, MOSAIC_FIT, ROW_GAP, rowHeightFor } from '../src/wall/config'
import type { PosterImages } from '../src/wall/images'
import {
  computePosterFrame,
  currentPlan,
  rebuildPosters,
  slotPostersOf,
  streamPostersOf,
} from '../src/lab/data/posters'
import { buildLabScene, cameraFor, computeFraming, pictureCentreForStartPan, progressOf, type Framing, type LabScene } from '../src/lab/scene'
import { cameraForView, renderFrame, setupFrame } from '../src/lab/render/frame'
import { normalizeOptions, type Options } from '../src/lab/shared/normalize'
import { EASE_PRESETS, pathFractionFromSpeedEase, SPEED_EASE } from '../src/lab/shared/bezier'
import { PICTURE_CENTRE } from '../src/lab/shared/world'
import { readGeneratedPosters } from '../scripts/posters'
import { generateMosaic, planGeometry, planSlots, type SlotPlan } from '../scripts/mosaic'
import type { Poster } from '../src/wall/types'

/**
 * 墙飞计划的验收基准（wall-only：开场飞散 + 墙飞落位，没有装饰海报）。
 *
 * 1. 每个槽位恰好一张落位者，顺序从起点向外；
 * 2. 已装配比例曲线、早段限流、首次落位绑 `assembleProgress`；
 * 3. 开场板块按 `openingPadRows` 外延，飞散出框后消失，不参与落位；
 * 4. 走真实绘制入口证明画面收敛到成品图。
 *
 * 与飞行细节相关的用例用 `flightTest` 声明，默认跳过：`FLIGHT_TESTS=1 vp run test:lab`。
 */
const RUN_FLIGHT_TESTS = process.env.FLIGHT_TESTS === '1'
/** 与 `test` 同签名，但飞行相关的用例在当前阶段跳过。 */
const flightTest = test.skipIf(!RUN_FLIGHT_TESTS)

// 飞行全开时多次 rebuild 计划更重，默认 5s 不够。
describe('生成流入口动画', { timeout: RUN_FLIGHT_TESTS ? 60_000 : 15_000 }, () => {
  const viewport = { width: 1280, height: 720 }
  let options: Options
  let slotPlan: SlotPlan
  let scene: LabScene
  let framing: Framing
  let picture: { rows: number; aspect: number; share: { width: number; height: number } }
  let posters: Poster[]

  beforeAll(async () => {
    const mosaic = await generateMosaic(process.cwd())
    slotPlan = planSlots(mosaic)
    const meta = planGeometry(mosaic)
    posters = (await readGeneratedPosters(process.cwd())) as unknown as Poster[]
    options = normalizeOptions()
    scene = buildLabScene(posters, options, viewport)
    picture = { rows: meta.rows, aspect: meta.aspect, share: { ...MOSAIC_FIT } }
    framing = computeFraming(viewport, scene, options, picture)
    const camera = cameraFor(framing, options, viewport)
    rebuildPosters({ scene, camera, viewport, slotPlan, options })
  }, 240_000)

  flightTest('每个槽位恰好一张落位者，而且没有预填充', () => {
    const slots = slotPostersOf()
    const stream = streamPostersOf()
    expect(stream.length).toBe(slots.length)
    // 槽位 → 落位者是一一对应。
    const used = new Uint8Array(stream.length)
    for (const slot of slots) {
      expect(slot.lander).toBeGreaterThanOrEqual(0)
      expect(used[slot.lander]).toBe(0)
      used[slot.lander] = 1
      // 直填 fillAt = 0；真飞 fillAt = arrive > 0。
      expect(Number.isFinite(slot.fillAt)).toBe(true)
      expect(slot.fillAt).toBeGreaterThanOrEqual(0)
      const lander = stream[slot.lander]!
      if (lander.timeFrom >= 1) expect(slot.fillAt).toBe(0)
      else expect(slot.fillAt).toBeGreaterThan(0)
    }
    // 计划端 normalizePathU：直填必为精确 1，不留 (1-ε, 1) 开区间。
    for (const record of stream) {
      expect(record.timeFrom === 1 || record.timeFrom < 1).toBe(true)
      if (record.timeFrom >= 1) expect(record.timeFrom).toBe(1)
    }
    expect(stream.every((record) => record.slot >= 0)).toBe(true)
  })

  test('填充顺序从拼接起点向外：越早的槽位离起点越近', () => {
    const plan = currentPlan()!
    const start = { x: options.anchorX, y: options.anchorY }
    // stream 下标是派出顺序（先直填后真飞），不等于 fillOrder；用 arrive 还原调度名次。
    const ordered = [...plan.slots].sort((a, b) => {
      const aa = plan.stream[a.lander]!.arrive
      const bb = plan.stream[b.lander]!.arrive
      if (Math.abs(aa - bb) > 1e-12) return aa - bb
      return a.lander - b.lander
    })
    const distanceOf = (rank: number): number =>
      Math.hypot(ordered[rank]!.x - start.x, ordered[rank]!.y - start.y)
    const total = ordered.length
    const head = Array.from({ length: 500 }, (_, index) => distanceOf(index))
    const tail = Array.from({ length: 500 }, (_, index) => distanceOf(total - 1 - index))
    const mean = (list: number[]): number => list.reduce((sum, value) => sum + value, 0) / list.length
    expect(mean(head)).toBeLessThan(mean(tail) / 2)
    // 第一张就是离起点最近的那一张（起点是填充顺序的原点）。
    // 用"与最近槽位的距离"比较，而不是某个固定的行数——测试视口只有 1280×720，
    // 成品图的世界高度比 1920×1080 小一半，起点可能落在成品图的边界之外。
    const nearest = Math.min(...Array.from({ length: total }, (_, rank) => distanceOf(rank)))
    expect(distanceOf(0)).toBeLessThan(nearest + scene.rowHeight * 2)
    // 按 arrive 排序后调度时刻单调不减。
    for (let rank = 1; rank < total; rank += 1) {
      const prev = plan.stream[ordered[rank - 1]!.lander]!.arrive
      const next = plan.stream[ordered[rank]!.lander]!.arrive
      expect(next).toBeGreaterThanOrEqual(prev - 1e-9)
    }
  })

  test('已装配比例曲线：换曲线会改中段读数与真实早段落位', () => {
    /** 换成给定的四个控制点，返回读数与早段中位落位进度。 */
    const reportWith = (preset: (typeof EASE_PRESETS)[number]) => {
      const next = normalizeOptions({
        ...options,
        fillEaseX1: preset.ease.x1,
        fillEaseY1: preset.ease.y1,
        fillEaseX2: preset.ease.x2,
        fillEaseY2: preset.ease.y2,
        assemblyOnly: true,
      })
      const camera = cameraFor(framing, next, viewport)
      rebuildPosters({ scene, camera, viewport, slotPlan, options: next })
      const built = currentPlan()!
      const mid = (built.report.fillFrom + built.report.fillTo) / 2
      const earlyMidRank = Math.floor(built.slots.length * 0.1)
      const fills = built.slots.map((slot) => slot.fillAt).sort((a, b) => a - b)
      return {
        from: built.report.fillFrom,
        to: built.report.fillTo,
        atMid: built.assembledFractionAt(mid),
        atSettle: built.report.assembledAtSettle,
        earlyMidArrive: fills[earlyMidRank]!,
      }
    }
    const preset = (id: string) => EASE_PRESETS.find((entry) => entry.id === id)!

    try {
      const linear = reportWith(preset('linear'))
      expect(linear.from).toBeGreaterThan(0)
      expect(linear.to).toBeGreaterThan(0.95)
      expect(linear.atSettle).toBeGreaterThan(0.5)
      expect(linear.atSettle).toBeLessThan(1)
      expect(reportWith(preset('ease-in')).atMid).toBeLessThan(linear.atMid)
      expect(reportWith(preset('ease-out')).atMid).toBeGreaterThan(linear.atMid)
      // 真实落位也随曲线变（爬坡顶可能压缩最早几帧，比中段名次）。
      const easeIn = reportWith(preset('ease-in'))
      const easeOut = reportWith(preset('ease-out'))
      expect(easeIn.earlyMidArrive).toBeGreaterThanOrEqual(linear.earlyMidArrive - 1e-9)
      expect(easeOut.earlyMidArrive).toBeLessThanOrEqual(linear.earlyMidArrive + 1e-9)
      expect(easeIn.earlyMidArrive - easeOut.earlyMidArrive).toBeGreaterThan(1e-6)
    } finally {
      rebuildPosters({ scene, camera: cameraFor(framing, options, viewport), viewport, slotPlan, options })
    }
  }, 90_000)

  test('braking reduces late arrivals and terminal speed independently', () => {
    /** Count slots scheduled in the final second of the unchanged timeline. */
    const counts = (fillBrakePercent: number) => {
      const debug = normalizeOptions({ ...options, assemblyOnly: true, fillBrakePercent })
      rebuildPosters({ scene, camera: cameraFor(framing, debug, viewport), viewport, slotPlan, options: debug })
      const plan = currentPlan()!
      return plan.slots.filter(slot => slot.fillAt > 1 - 1 / plan.durationSeconds).length
    }
    try {
      expect(counts(20)).toBeLessThan(counts(0) / 2)
      expect(counts(100)).toBeLessThan(counts(20))
      const eased = { ...SPEED_EASE, brake: 0.1 }
      expect(pathFractionFromSpeedEase(eased, 0.9)).toBeCloseTo(0.9)
      expect(pathFractionFromSpeedEase(eased, 0.99)).toBeCloseTo(0.999)
      expect(pathFractionFromSpeedEase(eased, 1)).toBe(1)
      expect(pathFractionFromSpeedEase({ ...eased, brake: 0 }, 0.99)).toBeCloseTo(0.99 ** 2)
    } finally {
      rebuildPosters({ scene, camera: cameraFor(framing, options, viewport), viewport, slotPlan, options })
    }
  }, 60_000)

  test('早段落位限流：开填爬坡顶挡住泄洪，末名次不逾窗', () => {
    const debug = normalizeOptions({ ...options, assemblyOnly: true })
    const camera = cameraFor(framing, debug, viewport)
    rebuildPosters({ scene, camera, viewport, slotPlan, options: debug })
    try {
      const built = currentPlan()!
      const frameCount = built.frameCount
      const fills = built.slots.map((slot) => slot.fillAt).sort((a, b) => a - b)
      const first = fills[0]!
      const last = fills[fills.length - 1]!
      expect(last).toBeLessThanOrEqual(built.report.fillTo + 1e-9)

      const frameOf = (progress: number): number => Math.round(progress * frameCount)
      const firstFrame = frameOf(first)
      const lastFrame = frameOf(last)
      const fillFrames = Math.max(1, lastFrame - firstFrame + 1)
      const average = Math.max(1, Math.ceil(fills.length / fillFrames))
      const perFrame = new Int32Array(fillFrames)
      for (const at of fills) {
        const frame = frameOf(at)
        if (frame < firstFrame || frame > lastFrame) continue
        perFrame[frame - firstFrame]! += 1
      }
      // 开填第 1 帧只有 1 槽；前几帧远低于泄洪。
      expect(perFrame[0]).toBe(1)
      let earlyPeak = 0
      for (let at = 0; at < Math.min(8, perFrame.length); at += 1) {
        earlyPeak = Math.max(earlyPeak, perFrame[at]!)
      }
      expect(earlyPeak).toBeLessThan(8)
      let peak = 0
      for (let at = 0; at < perFrame.length; at += 1) peak = Math.max(peak, perFrame[at]!)
      expect(peak).toBeLessThanOrEqual(Math.max(average * 4, average + 8))
      expect(peak).toBeLessThan(fills.length / 10)
    } finally {
      rebuildPosters({ scene, camera: cameraFor(framing, options, viewport), viewport, slotPlan, options })
    }
  }, 60_000)

  test('x 轴原点在 0：开场镜头与拼接起点同一条竖线，成品图以 PICTURE_CENTRE 居中', () => {
    const plan = currentPlan()!
    const camera = cameraFor(framing, options, viewport)
    // 1) 默认值：开场 pan 与拼接起点的 x 都是 0（同一个位置，两种写法），y 不动。
    expect(options.startX).toBe(0)
    expect(options.anchorX).toBe(0)
    expect(options.startY).toBe(28_820)
    expect(options.anchorY).toBe(-29_040)
    expect(camera.startPoint.x).toBeCloseTo(0, 9)
    // 2) 成品图整体偏到 `PICTURE_CENTRE.x`：槽位的外接框中心就是它（y 仍然是 0）。
    //    用外接框而不是均值——每块宽度不同（竖/横两族交替），均值会被宽度分布带偏。
    let left = Number.POSITIVE_INFINITY
    let right = Number.NEGATIVE_INFINITY
    let top = Number.POSITIVE_INFINITY
    let bottom = Number.NEGATIVE_INFINITY
    for (const slot of plan.slots) {
      left = Math.min(left, slot.x - slot.width / 2)
      right = Math.max(right, slot.x + slot.width / 2)
      top = Math.min(top, slot.y - slot.height / 2)
      bottom = Math.max(bottom, slot.y + slot.height / 2)
    }
    // 容差 1 个世界单位：最外侧那几块的宽度取整，外接框不会正好落在 ±宽/2 上。
    expect(Math.abs((left + right) / 2 - PICTURE_CENTRE.x)).toBeLessThan(1)
    expect(Math.abs((top + bottom) / 2 - PICTURE_CENTRE.y)).toBeLessThan(1)
    // 3) 镜头终点是成品图中心的相反数（pan = -point），所以每一帧的屏幕位置表达式不变。
    expect(camera.endPoint.x).toBeCloseTo(PICTURE_CENTRE.x, 9)
    expect(camera.endPoint.y).toBeCloseTo(PICTURE_CENTRE.y, 9)
    // 4) 拼接起点与开场镜头同一条竖线，竖直方向比镜头的注视点低 220
    //    （注视点是 `-startY = -28820`，起点是 `-29040`）。
    expect(Math.abs(options.anchorX + options.startX)).toBeLessThan(1e-9)
    expect(options.startY + options.anchorY).toBeCloseTo(-220, 6)
  })

  test('开场板块按 openingPadRows 外延；wall-only 无接缝、无装饰', () => {
    const plan = currentPlan()!
    const rowPeriod = scene.rowHeight + ROW_GAP
    const opening = plan.camera.viewAt(0).box

    expect(plan.report.openingRowsBelow).toBe(1)
    const patchBottom = opening.bottom + rowPeriod
    expect(openingPatchBoxOf(opening, scene.rowHeight, options.openingPadRows)).toEqual({
      ...opening, top: opening.top - rowPeriod, bottom: patchBottom,
    })
    expect(plan.opening.every((record) => record.y - record.height / 2 <= patchBottom + 1e-6)).toBe(true)

    // 墙源装配：没有接缝首张，也没有装饰海报；开场飞散墙之外只有墙飞落位者。
    expect(plan.report.openingPosters).toBe(plan.opening.length)
    expect(plan.stream.length).toBe(plan.slots.length)
  })

  flightTest('首次落位绑 assembleProgress；派出整体后移', () => {
    const plan = currentPlan()!
    const frameCount = Math.max(1, Math.ceil(plan.durationSeconds * 60) - 1)
    const stream = streamPostersOf()
    const firstArrive = Math.min(...stream.map((record) => record.arrive))
    const firstFrame = Math.round(firstArrive * frameCount)
    const assembleFrame = Math.round(options.assembleProgress * frameCount)
    // 首次落位绑 assembleProgress（允许装配曲线 +0.5 名次偏移）。
    expect(firstFrame).toBeGreaterThanOrEqual(assembleFrame - 5)
    expect(firstFrame).toBeLessThanOrEqual(assembleFrame + 25)
    // 墙飞从第 0 帧就起飞（没有软开场 / 进框闸门）。
    expect(stream.every((record) => record.launch === 0)).toBe(true)
    expect(options.assembleProgress).toBeCloseTo(0.136364, 6)
    expect(options.openingBend).toBeCloseTo(0.5, 6)
  })

  flightTest('开场板块比画框外延一圈，且有残余落在画框之外', () => {
    const plan = currentPlan()!
    const opening = plan.camera.viewAt(0).box
    expect(plan.opening.length).toBeGreaterThan(0)
    /** 往外扩：向上两行、向下按推导的行数（见 `openingRowsBelow`），横向两张平均宽的海报。 */
    const meanAspect = slotPlan.posters.reduce((sum, entry) => sum + entry.aspect, 0) /
      Math.max(1, slotPlan.posters.length)
    const rowPeriod = scene.rowHeight + ROW_GAP
    const padTop = 2 * rowPeriod
    const padBottom = plan.report.openingRowsBelow * rowPeriod
    const padX = 2 * scene.rowHeight * meanAspect
    for (const record of plan.opening) {
      // 整张矩形都落在板块之内（`cellsInBox` 收的是与框相交的格子，所以边缘那一张的中心
      // 可能已经探出半张，比较的是矩形而不是中心）。
      expect(record.y + record.height / 2).toBeGreaterThanOrEqual(opening.top - padTop)
      expect(record.y - record.height / 2).toBeLessThanOrEqual(opening.bottom + padBottom)
      expect(record.x + record.width / 2).toBeGreaterThanOrEqual(opening.left - padX)
      expect(record.x - record.width / 2).toBeLessThanOrEqual(opening.right + padX)
    }
    // 与槽位匹配的开场格已转为墙飞，不再出现在 `opening` 里，所以不要求画框内仍有残余。
    // 而且有一批在画框**之外**——这就是多铺的那两圈，让墙的边缘退到画面之外。
    const outsideFrame = plan.opening.filter((record) =>
      record.x < opening.left || record.x > opening.right || record.y < opening.top || record.y > opening.bottom)
    expect(outsideFrame.length).toBeGreaterThan(0)
  })

  flightTest('开场墙只飞散、不落位：不填槽位，而且飞出视野之后才消失', () => {
    const plan = currentPlan()!
    const records = plan.opening
    expect(records.length).toBeGreaterThan(0)

    // 1) 绝不参与落位：落位者与槽位仍然一一对应，而且没有任何落位者从开场海报的位置出发。
    expect(streamPostersOf().length).toBe(plan.report.slots)
    const openingSites = new Set(records.map((record) => `${Math.round(record.x)},${Math.round(record.y)}`))
    for (const lander of streamPostersOf()) {
      expect(openingSites.has(`${Math.round(lander.spawnX)},${Math.round(lander.spawnY)}`)).toBe(false)
    }

    // 2) 消失的那一刻必须在画面之外 —— 必须在当帧画框之外。
    //
    // 这里的关键是**按 `arrive` 那一帧的画框**判定：散开的这几秒里镜头一直在拉远，
    // 画框会胀大十几倍；按开场画框算出来的"框外"点早已落回框内。
    let insideAtVanish = 0
    for (const record of records) {
      const box = plan.camera.viewAt(record.arrive).box
      const inside = record.targetX > box.left && record.targetX < box.right &&
        record.targetY > box.top && record.targetY < box.bottom
      if (inside) insideAtVanish += 1
      // 飞出点还应该在框外留一点余量，而不是贴着边消失。
      const margin = Math.max(
        box.left - record.targetX,
        record.targetX - box.right,
        box.top - record.targetY,
        record.targetY - box.bottom,
      )
      expect(margin, `opening ${record.x},${record.y}`).toBeGreaterThan(0)
    }
    expect(insideAtVanish).toBe(0)

    // 3) 多数穿过竖中线、以上方离开（dirY < 0）；少量允许朝下。
    // （穿过中线后终点可能比起点更靠近胀大后的画框中心，不再用「离中心更远」断言。）
    const open = plan.camera.viewAt(0).box
    const midX = (open.left + open.right) / 2
    let cross = 0
    let up = 0
    let offCentre = 0
    for (const record of records) {
      const dx = record.targetX - record.x
      const dy = record.targetY - record.y
      if (dy < 0) up += 1
      const side = record.x - midX
      if (Math.abs(side) < record.width * 0.25) continue
      offCentre += 1
      if (side * dx < 0) cross += 1
    }
    expect(up / records.length).toBeGreaterThan(0.7)
    expect(offCentre).toBeGreaterThan(0)
    expect(cross / offCentre).toBeGreaterThan(0.85)
  })

  flightTest('单帧数据：飞散的在飞，落位后槽位按 fillAt 直接出现', () => {
    const plan = currentPlan()!
    const first = computePosterFrame(0)
    expect(first.count).toBeGreaterThan(0)
    // 框外直填从第 0 帧起 fillAt=0；真飞槽位此时仍空（可以没有直填）。
    const instantSlots = plan.slots.filter((_, index) => {
      const lander = plan.stream[plan.slots[index]!.lander]
      return lander !== undefined && lander.timeFrom >= 1
    }).length
    const filledAtStart = first.slotFilled.filter((alpha) => alpha > 0).length
    expect(filledAtStart).toBe(instantSlots)
    expect(filledAtStart).toBeLessThan(plan.slots.length)

    const end = computePosterFrame(1)
    expect(end.slotFilled.every((alpha) => alpha > 0)).toBe(true)
    // 第 0 帧的飞散海报已经消失。
    expect(end.count).toBe(0)

    // 填充窗中段：至少有一张在飞，而且槽位已经填了一部分（settle 时飞图已全部落定）。
    const midProgress = (plan.report.firstArrival + plan.report.lastArrival) / 2
    const middle = computePosterFrame(midProgress)
    expect(middle.count).toBeGreaterThan(0)
    expect(middle.slotFilled.filter((alpha) => alpha > 0).length).toBeGreaterThan(0)
  })

  test('culls filled slots before caching and restores them as the camera moves', () => {
    const slots = slotPostersOf()
    const first = slots[0]!
    const edge = first.x + first.width / 2
    const cullBox = { left: edge, right: edge + 1, top: first.y, bottom: first.y + 1 }
    const cropped = computePosterFrame(1, { cullBox })
    expect(cropped.visibleFilled).toContain(0)
    expect(cropped.visibleFilled.length).toBeLessThan(slots.length)
    expect(cropped.filledCount).toBe(slots.length)
    const outside = computePosterFrame(1, { cullBox: { ...cullBox, left: 1e9, right: 1e9 + 1 } })
    expect(outside.visibleFilled).toHaveLength(0)
    expect(computePosterFrame(1, { showOffscreen: true }).visibleFilled).toHaveLength(slots.length)
  })

  test('真实绘制入口：背景始终为空，画面随进度收敛到成品图', () => {
    // 只看画面内容：最远视野框是预览叠加层，会压住四角，这里把它关掉。
    const built = setupFrame({
      posters,
      slotPlan,
      picture,
      form: { ...options, showFarView: false } as unknown as Record<string, number>,
      viewport,
    })
    /** 画一帧，返回被覆盖的像素比例（画布清成透明，画上东西之后 alpha > 0）。 */
    const paint = (progress: number): { coverage: number; corners: number } => {
      const canvas = createCanvas(built.viewport.width, built.viewport.height)
      renderFrame({
        canvas: canvas as unknown as HTMLCanvasElement,
        images: {
          imageFor: () => null,
          sourceFor: () => null,
          thumbFor: () => null,
        } as unknown as PosterImages,
        posters,
        slotPlan,
        picture,
        setup: built,
        view: cameraForView(built).viewAt(progress),
      })
      const { width, height } = canvas
      const data = canvas.getContext('2d').getImageData(0, 0, width, height).data
      const alphaAt = (x: number, y: number): number => data[(y * width + x) * 4 + 3]!
      let painted = 0
      for (let at = 3; at < data.length; at += 4) if (data[at]! > 0) painted += 1
      // 四个角：没有任何墙，所以四角永远是空的（成品图居中，占屏不到 100%）。
      const corners = alphaAt(0, 0) + alphaAt(width - 1, 0) + alphaAt(0, height - 1) + alphaAt(width - 1, height - 1)
      return { coverage: painted / (width * height), corners }
    }

    // 第 0 帧：只有开场画框里的那几张（镜头很近，它们铺满整个画面，这正是"一小片墙"）。
    const start = paint(0)
    expect(start.coverage).toBeGreaterThan(0)
    const middle = paint(currentPlan()!.settleProgress)
    const end = paint(progressOf(built.totalFrames - 1, built.totalFrames).progress)
    // 背景不画墙：画框四角永远是空的（成品图居中，占屏不到 100%）。
    expect(middle.corners).toBe(0)
    expect(end.corners).toBe(0)
    // 最后一帧只有成品图（没有墙兜底）：它的覆盖率就是成品图自身的不透明面积。
    expect(end.coverage).toBeGreaterThan(0.05)
    expect(end.coverage).toBeLessThan(0.8)
    // 中段画面里仍然有东西在飞。
    expect(middle.coverage).toBeGreaterThan(0)
  })

  test('自由视野下画出动画视野的取景框', () => {
    // 自由视野换掉了预览镜头，画面里就再也认不出"动画此刻看的是哪一块"。取景框就是那个答案：
    // 它把动画相机的 `box` 用当前 zoom/pan 换算成屏幕矩形，画在所有海报之上。
    //
    // 判定方式：同一帧画两次（开 / 关自由视野），只有取景框是新增的像素——把这些差异像素
    // 与理论边框比对，就知道框画在了该在的位置、而且只是一条线而不是一块遮罩。
    // 自由视野取 0.5×（比动画视野更宽），并把 pan 固定到**动画终点**的 pan，于是动画的整幅视野
    // 落在画面正中。终点的 pan 是成品图中心的相反数（默认 `(-1181, 0)`），所以这里由它推出，
    // 而不是写死 0——改 x 轴原点时这条断言仍然成立。
    const placedCentre = pictureCentreForStartPan(
      { x: options.startX, y: options.startY },
      rowHeightFor(viewport),
    )
    const endPan = { x: -placedCentre.x, y: -placedCentre.y }
    const form = {
      ...options, freeView: true, freeze: 0.5, freeX: endPan.x, freeY: endPan.y,
    } as unknown as Record<string, number>
    const built = setupFrame({ posters, slotPlan, picture, form, viewport })
    const progress = 1
    const view = cameraForView(built).viewAt(progress)
    const animated = built.camera.viewAt(progress)

    /** 画一帧，返回画布像素与报告。 */
    const paint = (withFrame: boolean): { data: Uint8ClampedArray; width: number; height: number } => {
      const canvas = createCanvas(built.viewport.width, built.viewport.height)
      const report = renderFrame({
        canvas: canvas as unknown as HTMLCanvasElement,
        images: {
          imageFor: () => null,
          sourceFor: () => null,
          thumbFor: () => null,
        } as unknown as PosterImages,
        posters,
        slotPlan,
        picture,
        setup: withFrame ? built : { ...built, options: { ...built.options, freeView: false } },
        view,
      })
      // 两种视角看到的是同一批海报，所以"画了什么"必须完全一致。
      expect(report.animatedBox).toEqual(animated.box)
      return {
        data: canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data,
        width: canvas.width,
        height: canvas.height,
      }
    }

    // 换算与绘制入口一致：screen = viewport/2 + (world + pan) * zoom。
    const toScreenX = (worldX: number): number => built.viewport.width / 2 + (worldX + view.pan.x) * view.zoom
    const toScreenY = (worldY: number): number => built.viewport.height / 2 + (worldY + view.pan.y) * view.zoom
    const left = toScreenX(animated.box.left)
    const right = toScreenX(animated.box.right)
    const top = toScreenY(animated.box.top)
    const bottom = toScreenY(animated.box.bottom)
    // 0.5× 的自由视野里，动画视野正好占画面的一半、位于正中。
    expect(left).toBeCloseTo(built.viewport.width * 0.25, 3)
    expect(right).toBeCloseTo(built.viewport.width * 0.75, 3)
    expect(top).toBeCloseTo(built.viewport.height * 0.25, 3)
    expect(bottom).toBeCloseTo(built.viewport.height * 0.75, 3)

    const withFrame = paint(true)
    const without = paint(false)
    /** 两帧之间像素有变化的点。 */
    const changed: { x: number; y: number }[] = []
    for (let y = 0; y < withFrame.height; y += 1) {
      for (let x = 0; x < withFrame.width; x += 1) {
        const at = (y * withFrame.width + x) * 4
        if (withFrame.data[at] !== without.data[at] || withFrame.data[at + 3] !== without.data[at + 3]) {
          changed.push({ x, y })
        }
      }
    }
    // 画了东西，但只是一圈线（远小于整块画布）。
    expect(changed.length).toBeGreaterThan(500)
    expect(changed.length).toBeLessThan(withFrame.width * withFrame.height * 0.05)

    /** 到边框的距离。 */
    const distanceToBorder = (x: number, y: number): number => Math.min(
      Math.abs(x - left), Math.abs(x - right), Math.abs(y - top), Math.abs(y - bottom),
    )
    /** 左上角那句标注（zoom 数值）：故意画在框外，所以它是唯一的例外。 */
    const inLabel = (x: number, y: number): boolean =>
      x > left - 6 && x < left + 260 && y > top - 22 && y < top + 3
    for (const { x, y } of changed) {
      // 差异只出现在边框附近（4 px 的暗底 + 1.5 px 的虚线，留一点抗锯齿余量），
      // 或者那句标注里。这一条同时证明了框内部是原样保留的：取景框是一条线，不是一块遮罩。
      if (inLabel(x, y)) continue
      expect(distanceToBorder(x, y), `pixel ${x},${y}`).toBeLessThan(9)
    }
    // 四条边都被描到了：每一侧都有大量差异像素。
    for (const [fromX, fromY, toX, toY] of [
      [left, top, right, top], [left, bottom, right, bottom],
      [left, top, left, bottom], [right, top, right, bottom],
    ] as const) {
      const onEdge = changed.filter(({ x, y }) =>
        x >= Math.min(fromX, toX) - 4 && x <= Math.max(fromX, toX) + 4 &&
        y >= Math.min(fromY, toY) - 4 && y <= Math.max(fromY, toY) + 4)
      expect(onEdge.length).toBeGreaterThan(20)
    }
  })

  test('拼接起点与开场镜头解耦：改起点不动镜头，改镜头不动起点', () => {
    const camera = cameraFor(framing, options, viewport)
    // 1) 只改拼接起点：开场镜头那一帧的 pan 完全不变。
    const moved = normalizeOptions({ anchorX: 12_000, anchorY: -4_000 })
    const movedCamera = cameraFor(framing, moved, viewport)
    expect(movedCamera.viewAt(0).pan).toEqual(camera.viewAt(0).pan)
    // 2) 只改开场镜头：拼接起点仍然是它自己的坐标。
    const drifted = normalizeOptions({ startX: options.startX - 9_000, startY: options.startY + 3_000 })
    expect(drifted.anchorX).toBe(options.anchorX)
    expect(drifted.anchorY).toBe(options.anchorY)
    // 3) 起点真的会改变填充顺序：把起点挪到成品的另一侧，第一名换到别的槽位。
    rebuildPosters({ scene, camera, viewport, slotPlan, options: moved })
    /** Slot that lands first, independent of flight emission order. */
    const firstScheduledSlot = (): number => {
      const plan = currentPlan()!
      let best = 0
      for (let index = 1; index < plan.slots.length; index += 1) {
        if (plan.slots[index]!.fillAt < plan.slots[best]!.fillAt) best = index
      }
      return best
    }
    const movedFirst = firstScheduledSlot()
    const movedDistance = (() => {
      const slot = currentPlan()!.slots[movedFirst]!
      return Math.hypot(slot.x - moved.anchorX, slot.y - moved.anchorY)
    })()
    // 新的第一名离新的起点很近（顺序确实围着它转）。
    expect(movedDistance).toBeLessThan(scene.rowHeight * 8)
    // 复原，后面的断言（以及文件共享的计划）仍然基于默认参数。
    rebuildPosters({ scene, camera, viewport, slotPlan, options })
    expect(firstScheduledSlot()).not.toBe(movedFirst)
  }, 60_000)

  test('装配调试开关：不派任何海报，目标图按同一条时间表直接落位', () => {
    // 基准：正式版 stream.arrive（调度名次；与像素 fillAt 在直填时不同）。
    const full = currentPlan()!
    const baseline = full.slots.map((slot) => full.stream[slot.lander]!.arrive)
    const debug = normalizeOptions({ ...options, assemblyOnly: true })
    const camera = cameraFor(framing, debug, viewport)
    rebuildPosters({ scene, camera, viewport, slotPlan, options: debug })
    const built = currentPlan()!

    // 1) 画面里没有任何海报：飞行、开场飞散全空。
    expect(built.stream.length).toBe(0)
    expect(built.opening.length).toBe(0)
    // 2) 每个槽位仍在同一调度时刻填上，而且没有落位记录。
    expect(built.slots.length).toBe(baseline.length)
    for (const [index, slot] of built.slots.entries()) {
      expect(slot.fillAt).toBeCloseTo(baseline[index]!, 9)
      expect(slot.lander).toBe(-1)
    }
    // 3) 任何一帧都没有东西在飞；槽位在 fillAt 后满不透明直接出现。
    for (const at of [0, 0.25, 0.5, 0.75, 1]) {
      const frame = computePosterFrame(at)
      expect(frame.count).toBe(0)
      for (let index = 0; index < built.slots.length; index += 1) {
        const fillAt = built.slots[index]!.fillAt
        expect(frame.slotFilled[index]).toBe(at < fillAt ? 0 : 1)
      }
    }

    // 复原，后面的断言（以及文件共享的计划）仍然基于完整生成流。
    rebuildPosters({ scene, camera: cameraFor(framing, options, viewport), viewport, slotPlan, options })
  }, 90_000)

  test('运镜调试开关：成品图从第 0 帧起就是完整的，而且没有任何过程', () => {
    const debug = normalizeOptions({ ...options, pictureOnly: true })
    const camera = cameraFor(framing, debug, viewport)
    rebuildPosters({ scene, camera, viewport, slotPlan, options: debug })
    const built = currentPlan()!

    // 1) 没有任何"过程"：飞行、开场飞散全空。
    expect(built.report.pictureOnly).toBe(true)
    expect(built.stream.length).toBe(0)
    expect(built.opening.length).toBe(0)
    // 2) 所有槽位从第 0 帧起就是"已填"。
    for (const slot of built.slots) {
      expect(slot.fillAt).toBe(0)
      expect(slot.lander).toBe(-1)
    }
    // 3) 任意一帧：一张飞行海报都没有，成品图全满（所以运镜看得一清二楚）。
    for (const at of [0, 0.1, 0.5, 0.9, 1]) {
      const frame = computePosterFrame(at)
      expect(frame.count).toBe(0)
      expect(frame.slotFilled.every((alpha) => alpha === 1)).toBe(true)
    }
    // 4) 只有"画面里有什么"变了，相机一点没动——这正是这个模式的意义。
    const plain = cameraFor(framing, options, viewport)
    for (const at of [0, 0.3, 0.6, 1]) {
      expect(camera.viewAt(at).zoom).toBe(plain.viewAt(at).zoom)
      expect(camera.viewAt(at).pan).toEqual(plain.viewAt(at).pan)
    }

    // 复原，后面的断言（以及文件共享的计划）仍然基于完整生成流。
    rebuildPosters({ scene, camera, viewport, slotPlan, options })
  })

  test('compiled flights and live opening occupy disjoint slots across camera changes', { timeout: 60000 }, () => {
    const { asset, bytes } = bakeWallFrames(slotPlan, picture.rows, picture.aspect)
    const frames = decodeWallFrames(Uint8Array.from(gunzipSync(asset)).buffer)
    expect(asset.length).toBeLessThan(25 * 1024 ** 2)
    expect(bytes).toBe(frames.arrival.buffer.byteLength)
    const reserved = new Set(frames.reserved)
    expect(new Set([...reserved, ...frames.order]).size).toBe(frames.arrival.length)
    expect(reserved.size).toBe(openingCapacity(8, 1))
    expect(reserved.size).toBeLessThan(512)
    expect(reserved.size).toBeGreaterThan(openingCapacity(8, 0))
    expect(frames.fps).toBe(60)
    expect(options.fillSeconds).toBe(9.39)
    expect(options.flightEdgeDensity).toBe(0.0039)
    expect(frames.count).toBe(564)
    expect(frames.positions).toHaveLength(frames.count)
    for (const startX of [0, 395]) {
      setupFrame({ posters, slotPlan, picture, form: { startX, openingBend: 0 }, viewport, frames })
      const plan = currentPlan()!
      expect(plan.fixed?.frames).toBe(frames)
      expect(plan.camera.viewAt(0).zoom).toBe(MIN_ZOOM)
      // At half time the accelerated component is still before the brake point.
      const fraction = 0.25 / (1 - options.flightBrakePercent / 100)
      for (const [i, flight] of plan.stream.entries()) {
        const row = flight.openingRow!
        const velocity = rowDirection(row) * rowSpeed(WALL_DRIFT, row)
        expect(flight.initialVx).toBeCloseTo(velocity)
        if (i > 3) continue
        const mid = computePosterFrame(flight.arrive / 2, { showOffscreen: true })
        const expected = flight.spawnX + (flight.targetX - flight.spawnX) * fraction
          + velocity * flight.arrive * plan.durationSeconds * (0.375 - fraction / 2)
        expect(mid.x[i]).toBeCloseTo(expected, 2)
        expect(mid.y[i]).toBeCloseTo(flight.spawnY + (flight.targetY - flight.spawnY) * fraction, 2)
      }
      expect(plan.stream.length).toBeGreaterThan(0)
      expect(plan.stream.every(f => f.fromOpening && reserved.has(f.slot))).toBe(true)
      expect(plan.slots.every((s, i) => s.fillAt === frames.arrival[i]! / frames.count)).toBe(true)
      const visible = computePosterFrame(0).count
      expect(visible).toBeLessThan(computePosterFrame(0, { showOffscreen: true }).count)
      const canvas = createCanvas(viewport.width, viewport.height)
      /** The wide preview must not expose flights outside the animated camera. */
      const preview = (showOffscreen: boolean) => {
        const setup = setupFrame({
          posters, slotPlan, picture, viewport, frames,
          form: { startX, freeView: true, freeze: 0.3, showOffscreen },
        })
        return renderFrame({
          canvas: canvas as unknown as HTMLCanvasElement,
          images: { sourceFor: () => null, imageFor: () => null, thumbFor: () => null } as unknown as PosterImages,
          posters, slotPlan, picture, setup, view: cameraForView(setup).viewAt(0),
        }).flying
      }
      expect(preview(false)).toBe(visible)
      expect(preview(true)).toBeGreaterThan(visible)
      expect(preview(false)).toBe(visible)
      expect(computePosterFrame(1).count).toBe(0)
    }

    const artwork = new Map(posterWallPlaceholders().map(p => [p.id, p.posterKey]))
    const keys = slotPlan.posters.map(p => artwork.get(p.id) ?? p.id)
    const wall = posters.map(p => ({ ...p, posterKey: artwork.get(p.id) ?? p.id }))
    for (const [width, height, zoom] of [[1920, 1080, 0.6], [375, 812, 0.6], [1280, 720, 1.8]] as const) {
      setupFrame({
        posters: wall, slotPlan, picture, viewport: { width, height }, frames,
        form: { openingZoom: zoom, startX: 395, startY: 28762 },
        travel: new Map(Array.from({ length: 8 }, (_, i) => [i, (i % 2 ? -1 : 1) * (i + 1) * 73])),
      })
      const start = computePosterFrame(0, { showOffscreen: true })
      const rows = new Map<number, number[]>()
      for (let i = 0; i < start.count; i++) {
        const key = Math.round(start.y[i]! * 10)
        if (!rows.has(key)) rows.set(key, [])
        rows.get(key)!.push(i)
      }
      let seams = 0
      let duplicates = 0
      for (const row of rows.values()) {
        row.sort((i, j) => start.x[i]! - start.x[j]!)
        let joins = 0
        for (let i = 1; i < row.length; i++) {
          const left = row[i - 1]!, right = row[i]!
          if ((start.layer[left] || start.layer[right])
            && keys[start.poster[left]!] === keys[start.poster[right]!]) duplicates++
          if (start.layer[left] === start.layer[right]) continue
          const gap = start.x[right]! - start.x[left]! - (start.width[left]! + start.width[right]!) / 2
          expect(gap).toBeCloseTo(POSTER_GAP, 2)
          joins++
        }
        if (row.some(i => !start.layer[i])) expect(joins).toBe(2)
        seams += joins
      }
      expect(seams).toBeGreaterThan(0)
      expect(duplicates).toBe(0)
    }
  })
})
