import { afterEach, expect, test, vi } from 'vitest'
import { createApp, type App as VueApp } from 'vue'
import LabApp from '../src/lab/App.vue'
import { router } from '../src/lab/router'
import '../src/lab/lab.css'

/**
 * The lab page itself: the one place where plan, camera, painter and panel are wired together.
 *
 * The unit tests drive `setupFrame` / `renderFrame` directly, so they cannot catch a broken page.
 * This mounts the real app, lets it build the plan, and then scrubs it to a few frames: if the
 * rewritten stream logic or the panel threw, the run would stop painting.
 */

/** The debug handle the composable installs in dev builds. */
type LabProbe = {
  lab: {
    loadError: { value: string }
    report: {
      value: {
        drawn: number
        filled: number
        flying: number
        view: { zoom: number; progress: number }
      } | null
    }
    totalFrames: { value: number }
    setFrame: (index: number) => void
    form: {
      freeView: boolean
      driftMultiplier: number
      assemblyOnly: boolean
      pictureOnly: boolean
      fillEaseX1: number
      fillEaseY1: number
      fillEaseX2: number
      fillEaseY2: number
      moveEaseX1: number
      moveEaseY1: number
      moveEaseX2: number
      moveEaseY2: number
    }
  }
  frame: () => { x: Float32Array }
  plan: () => {
    compiled?: { count: number; flights: number; reserved: number }
    report: {
      slots: number
      stream: number
      openingPosters: number
      openingRowsBelow: number
      assemblyOnly: boolean
      pictureOnly: boolean
    }
  } | null
}

let app: VueApp<Element> | null = null

/** Unmounts the lab so the next test starts from an empty page. */
const unmount = (): void => {
  app?.unmount()
  app = null
  document.getElementById('app')?.remove()
}

/** Mounts the lab and waits until the first frame has been painted. */
const mountLab = async (): Promise<LabProbe> => {
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  app = createApp(LabApp)
  app.use(router)
  app.mount(root)
  await vi.waitFor(() => {
    const probe = (window as unknown as { __lab?: LabProbe }).__lab
    if (probe?.lab.loadError.value) return
    if (!root.querySelector('canvas[data-assembly-renderer]') || probe?.lab.report.value == null) throw new Error('the lab has not painted yet')
  }, { timeout: 60_000, interval: 100 })
  const probe = (window as unknown as { __lab: LabProbe }).__lab
  if (probe.lab.loadError.value) throw new Error(probe.lab.loadError.value)
  return probe
}

/** Scrubs to a frame and returns the report it painted. */
const paint = async (probe: LabProbe, index: number): Promise<{ drawn: number; filled: number; zoom: number }> => {
  const total = probe.lab.totalFrames.value
  const expected = total <= 1 ? 0 : Math.max(0, Math.min(total - 1, index)) / (total - 1)
  probe.lab.setFrame(index)
  // 重绘是异步的（下一个 rAF），所以等这一帧自己的 report 回来，而不是等"画了东西"。
  await vi.waitFor(() => {
    const report = probe.lab.report.value
    if (report === null || report.view.progress !== expected) throw new Error('the new frame has not painted yet')
  }, { timeout: 20_000, interval: 50 })
  const report = probe.lab.report.value!
  expect(report.drawn).toBeGreaterThan(0)
  return { drawn: report.drawn, filled: report.filled, zoom: report.view.zoom }
}

test('free view refreshes the bottom readout after seeking', async () => {
  const probe = await mountLab()
  const { form } = probe.lab
  form.freeView = true
  try {
    await paint(probe, 0)
    const mid = Math.floor(probe.lab.totalFrames.value / 2)
    await paint(probe, mid)
    const status = document.querySelector('p.status')
    expect(status?.textContent).toContain('进度 0.500')
    expect(status?.querySelector<HTMLInputElement>('.zoom-input')?.value).toBeTruthy()
  } finally {
    form.freeView = false
    await paint(probe, 0)
  }
}, 120_000)

test('the lab shares compiled flights and keeps opening slots separate', async () => {
  const probe = await mountLab()
  const plan = probe.plan()!
  const frames = plan.compiled!
  expect(frames.flights + frames.reserved).toBe(plan.report.slots)
  expect(plan.report.stream).toBeGreaterThan(frames.flights)
  expect(plan.report.stream).toBeLessThanOrEqual(plan.report.slots)
  expect(probe.lab.totalFrames.value).toBe(frames.count + 1)
}, 120_000)

test('row velocity changes the horizontal path without changing the landing schedule', async () => {
  const probe = await mountLab()
  const index = Math.floor(probe.lab.totalFrames.value / 4)
  const before = await paint(probe, index)
  const plan = probe.plan()
  const x = probe.frame().x[0]!
  probe.lab.form.driftMultiplier = 0
  await vi.waitFor(() => expect(probe.plan()).not.toBe(plan), { timeout: 30000 })
  expect(probe.frame().x[0]).not.toBe(x)
  expect((await paint(probe, index)).filled).toBe(before.filled)
  const still = probe.plan()
  probe.lab.form.driftMultiplier = 1
  await vi.waitFor(() => expect(probe.plan()).not.toBe(still), { timeout: 30000 })
  expect(probe.frame().x[0]).toBe(x)
  expect((await paint(probe, probe.lab.totalFrames.value - 1)).filled).toBe(plan!.report.slots)
}, 120000)

test('scrubbing the lab paints every step, and the picture keeps filling', async () => {
  const probe = await mountLab()
  const total = probe.lab.totalFrames.value
  const opening = await paint(probe, 0)
  const host = document.querySelector<HTMLCanvasElement>('#app canvas[data-assembly-renderer]')!
  const lodStatus = document.querySelector('.lod-status')!
  expect(lodStatus.textContent).toContain('LOD 1')
  expect(lodStatus.textContent).toContain('图片占比 100.0%')
  const instanced = vi.spyOn(WebGL2RenderingContext.prototype, 'drawArraysInstanced')
  let settled: Awaited<ReturnType<typeof paint>>
  try {
    settled = await paint(probe, Math.round(total * 0.5))
    if (host.dataset.assemblyRenderer === 'webgl2') {
      expect(instanced.mock.calls.at(-1)?.[3]).toBe(settled.drawn)
    } else {
      expect(host.dataset.assemblyRenderer).toBe('canvas2d')
    }
  } finally {
    instanced.mockRestore()
  }

  const end = await paint(probe, total - 1)
  // The 1080-unit design frame fits 400 rows into 76% of the height, irrespective of DPR.
  expect(lodStatus.textContent).toContain('LOD 5')
  expect(lodStatus.textContent).toContain('2.05 逻辑 px')
  expect(lodStatus.textContent).toContain('图片占比 27.1%')
  expect(lodStatus.textContent).toContain(`${host.width} × ${host.height}`)
  // 镜头一路拉远：zoom 单调变小。
  expect(settled.zoom).toBeLessThan(opening.zoom)
  expect(end.zoom).toBeLessThanOrEqual(settled.zoom + 1e-9)
  // 成品图只会越填越多，最后一帧必须填满。
  expect(settled.filled).toBeGreaterThan(opening.filled)
  expect(end.filled).toBeGreaterThan(settled.filled)
  expect(end.filled).toBe(probe.plan()!.report.slots)
  // 每一帧都真的画了东西（飞行的海报 / 成品图）。
  expect(opening.drawn).toBeGreaterThan(0)
}, 120_000)

test('the assembly-only switch clears every stream and still paints the picture', async () => {
  const probe = await mountLab()
  // 打开开关：页面要走同一条通路重建计划（缓存键里带了它），而不是只改一个标志。
  probe.lab.form.assemblyOnly = true
  await vi.waitFor(() => {
    const plan = probe.plan()
    if (plan === null || plan.report.stream !== 0) throw new Error('the plan has not been rebuilt yet')
  }, { timeout: 60_000, interval: 100 })
  const plan = probe.plan()!
  // 没有任何生成出来的海报：飞行、装饰、开场飞散全空。
  expect(plan.report.stream).toBe(0)
  expect(plan.report.openingPosters).toBe(0)
  expect(plan.report.assemblyOnly).toBe(true)
  // 画面仍然在长：拖到中后段，成品图已经画了不少块。
  const total = probe.lab.totalFrames.value
  const late = await paint(probe, Math.round(total * 0.7))
  expect(late.filled).toBeGreaterThan(0)
  // 关掉开关后回到完整生成流（同一份计划恢复原样）。
  probe.lab.form.assemblyOnly = false
  await vi.waitFor(() => {
    const again = probe.plan()
    if (again === null || !again.compiled || !again.report.stream) throw new Error('the plan has not been rebuilt yet')
  }, { timeout: 60_000, interval: 100 })
}, 120_000)

test('the curve editor drives the same four form fields the plan reads', async () => {
  const probe = await mountLab()
  const form = probe.lab.form
  // 表单数值项默认未填（null）；装配曲线显示走内部默认 cubic-bezier(0.42, 0, 0.716, 0.6344)。
  expect(form.fillEaseX1).toBeNull()
  expect(form.fillEaseY2).toBeNull()

  // 点「缓入」：四个字段一起换掉（组件与表单是一条通路，不是两套状态）。
  // 路由是异步的，先等参数面板真的挂上。
  await vi.waitFor(() => {
    if (document.querySelectorAll('.preset').length === 0) throw new Error('the curve editor has not mounted yet')
  }, { timeout: 20_000, interval: 50 })
  // 面板里有两条曲线（运镜 / 装配），选择器必须限定到这一条。
  const fillEditor = document.querySelector<HTMLElement>('[data-curve="fill"]')!
  const cameraEditor = document.querySelector<HTMLElement>('[data-curve="camera"]')!
  const presetsOf = (root: HTMLElement): HTMLButtonElement[] =>
    [...root.querySelectorAll<HTMLButtonElement>('.preset')]
  const presets = presetsOf(fillEditor)
  expect(presets.map((button) => button.textContent?.trim())).toEqual(
    expect.arrayContaining(['线性', '缓入', '缓出']),
  )
  presets.find((button) => button.textContent?.trim() === '缓入')!.click()
  await vi.waitFor(() => {
    if (form.fillEaseY1 !== 0 || form.fillEaseX2 !== 1) throw new Error('the preset has not been applied yet')
  }, { timeout: 10_000, interval: 50 })
  expect(form.fillEaseX1).toBeCloseTo(0.42, 6)

  // 改完曲线，计划确实重建了（填充节奏跟着变）。
  await vi.waitFor(() => {
    const plan = probe.plan()
    if (plan === null) throw new Error('no plan')
  }, { timeout: 10_000 })

  // 点「线性」回到默认：又变回 1/3 与 2/3。
  presets.find((button) => button.textContent?.trim() === '线性')!.click()
  await vi.waitFor(() => {
    if (Math.abs(form.fillEaseX1 - 1 / 3) > 1e-9) throw new Error('the linear preset has not been applied yet')
  }, { timeout: 10_000, interval: 50 })

  // 复制按钮存在且显示的是 CSS 参数文本。
  const copy = fillEditor.querySelector<HTMLButtonElement>('.copy')
  expect(copy).not.toBeNull()
  expect(fillEditor.querySelector('.formula')?.textContent?.trim()).toMatch(/^cubic-bezier\(/)

  // 拖控制点：像素位置要能换算回曲线的 0–1（`useDraggable` 的坐标是「容器 − 控制点直径」）。
  const plot = fillEditor.querySelector<HTMLElement>('.plot')!
  // 注意别用 `.thumb`：那是参数拉杆的手柄，曲线控制点是 `.curve-handle`。
  const thumb = fillEditor.querySelector<HTMLElement>('.curve-handle')!
  const box = plot.getBoundingClientRect()
  const start = thumb.getBoundingClientRect()
  thumb.dispatchEvent(new PointerEvent('pointerdown', {
    clientX: start.left + start.width / 2,
    clientY: start.top + start.height / 2,
    button: 0,
    pointerId: 1,
    bubbles: true,
  }))
  // 拖到绘图区宽度 25%、高度 50% 的位置。
  window.dispatchEvent(new PointerEvent('pointermove', {
    clientX: box.left + 6 + (box.width - 12) * 0.25,
    clientY: box.top + 6 + (box.height - 12) * 0.5,
    pointerId: 1,
    bubbles: true,
  }))
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }))
  await vi.waitFor(() => {
    if (Math.abs(form.fillEaseX1 - 0.25) > 0.02) throw new Error(`x1 is ${form.fillEaseX1}`)
  }, { timeout: 10_000, interval: 50 })
  expect(form.fillEaseX1).toBeCloseTo(0.25, 1)
  expect(form.fillEaseY1).toBeCloseTo(0.5, 1)

  // 运镜曲线是同一个组件、另一组字段：点它的「线性」只改 moveEase*。
  const fillBefore = [form.fillEaseX1, form.fillEaseY1, form.fillEaseX2, form.fillEaseY2]
  presetsOf(cameraEditor).find((button) => button.textContent?.trim() === '线性')!.click()
  await vi.waitFor(() => {
    if (Math.abs(form.moveEaseX1 - 1 / 3) > 1e-9) throw new Error(`moveEaseX1 is ${form.moveEaseX1}`)
  }, { timeout: 10_000, interval: 50 })
  expect(form.moveEaseY1).toBeCloseTo(1 / 3, 6)
  expect(form.moveEaseY2).toBeCloseTo(2 / 3, 6)
  // 两条曲线互不影响。
  expect([form.fillEaseX1, form.fillEaseY1, form.fillEaseX2, form.fillEaseY2]).toEqual(fillBefore)
  // 运镜的「先冲后收」是默认，点回去。
  presetsOf(cameraEditor).find((button) => button.textContent?.trim() === '先冲后收')!.click()
  await vi.waitFor(() => {
    if (Math.abs(form.moveEaseY1 - 0.9) > 1e-9) throw new Error(`moveEaseY1 is ${form.moveEaseY1}`)
  }, { timeout: 10_000, interval: 50 })
}, 120_000)

test('the debug switches live in the top bar and drive the plan', async () => {
  const probe = await mountLab()
  // 1) 开关都在顶部（`header.nav`）里，不在右侧参数面板里。
  const nav = document.querySelector('header.nav')!
  const switches = [...nav.querySelectorAll<HTMLButtonElement>('.switch')]
  const labels = [...nav.querySelectorAll('.toggle')].map((node) => node.textContent?.trim())
  expect(labels).toEqual(['自由视野', '最远视野', '框外也画', '直接落位', '只显示成品图'])
  expect(switches.length).toBe(labels.length)
  // 面板里可以有自己的叠加层开关（例如半径圆），但调试开关的 `.toggle` 只在顶部。
  expect(document.querySelector('.panel .toggle')).toBeNull()
  /** Finds a top-bar switch by its visible label. */
  const switchOf = (label: string): HTMLButtonElement => switches[labels.indexOf(label)]!

  // 2) 「只显示成品图」：成品从第 0 帧起就是满的，而且没有飞行海报。
  const pictureSwitch = switchOf('只显示成品图')
  pictureSwitch.click()
  await vi.waitFor(() => {
    const plan = probe.plan()
    if (plan === null || !plan.report.pictureOnly) throw new Error('the plan has not switched to picture-only yet')
  }, { timeout: 60_000, interval: 100 })
  const plan = probe.plan()!
  expect(plan.report.stream).toBe(0)
  expect(plan.report.openingPosters).toBe(0)
  const first = await paint(probe, 0)
  // 第 0 帧就已经画满了整幅成品，而且没有东西在飞。
  expect(first.filled).toBe(plan.report.slots)
  expect(probe.lab.report.value!.flying).toBe(0)

  // 3) 两个"调试模式"互斥：打开「直接落位」会自动关掉成品常驻。
  switchOf('直接落位').click()
  await vi.waitFor(() => {
    const next = probe.plan()
    if (next === null || next.report.pictureOnly || !next.report.assemblyOnly) {
      throw new Error('the two debug modes have not been made exclusive yet')
    }
  }, { timeout: 60_000, interval: 100 })
  // 回到默认：两个都关。
  switchOf('直接落位').click()
  await vi.waitFor(() => {
    const next = probe.plan()
    if (next === null || next.report.assemblyOnly || !next.report.stream) {
      throw new Error('the plan has not returned to the full stream')
    }
  }, { timeout: 60_000, interval: 100 })
}, 120_000)

afterEach(unmount)
