import { describe, expect, test } from 'vitest'
import { buildMosaic, mosaicFitFor, portraitPaintPlan } from '../src/wall/mosaic'
import { MOSAIC_FIT, rowHeightFor } from '../src/wall/config'
import { bridgeWallToAssembly } from '../src/wall/assembly-bridge'
import { lodConfigFromOptions, lodPaintPlanOf } from '../src/wall/lod'
import type { Poster } from '../src/wall/types'
import {
  LAB_DEFAULTS,
  assemblyAnchorForStartPan,
  buildLabScene,
  cameraFor,
  computeFraming,
  pictureCentreForStartPan,
  type Picture,
} from '../src/lab/scene'
import { PICTURE_CENTRE } from '../src/lab/shared/world'
import { setupFrame, cameraForView } from '../src/lab/render/frame'
import type { SlotPlan } from '../scripts/mosaic'

/** Minimal slot plan for framing tests (geometry only; no real mosaic build). */
const stubSlotPlan = (): SlotPlan => ({
  size: [1000, 1600],
  bandHeight: 4,
  levels: 1,
  posters: [
    { id: 'a', aspect: 0.7, fill: [10, 20, 30] },
    { id: 'b', aspect: 1.4, fill: [40, 50, 60] },
  ],
  bands: [{ top: 0, height: 4, blocks: [[0, 0, 0], [1, 2.8, 0]] }],
  colourOrder: [0, 1],
  counts: [1, 1],
})

describe('assembly bridge / injected framing', () => {
  const posters = [
    { id: 'a', title: 'a', aspect: 0.7, src: '' },
    { id: 'b', title: 'b', aspect: 1.4, src: '' },
  ] as Poster[]
  const viewport = { width: 1280, height: 720 }
  const picture: Picture = {
    rows: 400,
    aspect: 1000 / 1600,
    share: { ...MOSAIC_FIT },
  }

  test('viewAt(0) matches injected start zoom and pan', () => {
    const startPan = { x: 120, y: -400 }
    const startZoom = 2.4
    const settings = { ...LAB_DEFAULTS }
    const scene = buildLabScene(posters, settings, viewport)
    const framing = computeFraming(viewport, scene, settings, picture, {
      startZoom,
      startPan,
    })
    const camera = cameraFor(framing, settings, viewport, {
      startZoom,
      startPan,
      endPan: { x: -PICTURE_CENTRE.x, y: -PICTURE_CENTRE.y },
    })
    const view0 = camera.viewAt(0)
    expect(view0.zoom).toBeCloseTo(Math.max(startZoom, framing.targetZoom), 10)
    expect(view0.pan.x).toBeCloseTo(startPan.x, 10)
    expect(view0.pan.y).toBeCloseTo(startPan.y, 10)
  })

  test('viewAt(settle) reaches injected end pan when containment allows', () => {
    const startPan = { x: 0, y: 500 }
    const endPan = { x: -PICTURE_CENTRE.x, y: -PICTURE_CENTRE.y }
    const settings = { ...LAB_DEFAULTS, panFollow: 1 }
    const scene = buildLabScene(posters, settings, viewport)
    const framing = computeFraming(viewport, scene, settings, picture, {
      startZoom: 8,
      startPan,
      endPan,
    })
    const camera = cameraFor(framing, settings, viewport, {
      startZoom: framing.startZoom,
      startPan,
      endPan,
    })
    const settled = camera.viewAt(framing.settleProgress)
    expect(settled.zoom).toBeCloseTo(framing.targetZoom, 8)
    expect(settled.pan.x).toBeCloseTo(endPan.x, 5)
    expect(settled.pan.y).toBeCloseTo(endPan.y, 5)
  })

  test('bridge keeps the wall start and matches the fitted portrait blend at handoff', () => {
    const travel = new Map<number, number>([[0, 40], [1, -12]])
    const zoom = 1.85
    const pan = { x: 55, y: 220 }
    const bridge = bridgeWallToAssembly(
      {
        viewport,
        zoom,
        pan,
        stackPeriod: 2000,
        travel,
        posters,
        rowCount: 8,
      },
      stubSlotPlan(),
      picture.rows,
      picture.aspect,
    )
    expect(bridge.travel.get(0)).toBe(40)
    expect(bridge.framingOverride.startZoom).toBeGreaterThanOrEqual(zoom)
    expect(bridge.startPan.x).toBe(pan.x)
    expect(bridge.startPan.y).toBe(pan.y)

    const setup = setupFrame({
      posters,
      slotPlan: stubSlotPlan(),
      picture: bridge.picture,
      form: bridge.form,
      viewport: bridge.viewport,
      framingOverride: bridge.framingOverride,
      travel: bridge.travel,
    })
    const view0 = cameraForView(setup).viewAt(0)
    expect(view0.zoom).toBeCloseTo(bridge.startZoom, 8)
    expect(view0.pan.x).toBeCloseTo(bridge.startPan.x, 8)
    expect(view0.pan.y).toBeCloseTo(bridge.startPan.y, 8)
    expect(setup.scene.rowHeight).toBeCloseTo(rowHeightFor(viewport), 6)

    const endHeight = setup.scene.rowHeight * cameraForView(setup).viewAt(1).zoom
    const lod = lodConfigFromOptions(setup.options)
    const live = lodPaintPlanOf(endHeight, lod)
    const layout = buildMosaic({
      ...stubSlotPlan(),
      bands: [{ top: 0, height: 4, blocks: [[0, 0], [1, 2.8]] }],
    }, posters)
    const fittedHeight = layout.blocks[0]!.height * mosaicFitFor(viewport, layout).zoom
    const held = portraitPaintPlan(fittedHeight, lod)
    expect(held.solidUnderlay).toBe(true)
    expect(held.imageAlpha).toBeGreaterThan(0)
    expect(held.imageAlpha).toBeLessThan(1)
    expect(held.imageAlpha).toBeCloseTo(live.imageAlpha, 8)
  })

  test('bridge keeps a far wall pan as start (does not pull toward origin / end)', () => {
    const zoom = 1.4
    const pan = { x: 900, y: -1400 }
    const stackPeriod = 2000
    const bridge = bridgeWallToAssembly(
      {
        viewport,
        zoom,
        pan,
        stackPeriod,
        travel: new Map(),
        posters,
        rowCount: 8,
      },
      stubSlotPlan(),
      picture.rows,
      picture.aspect,
    )
    // y wraps into [0, period) but stays equivalent to the wall view.
    expect(bridge.startPan.x).toBe(pan.x)
    expect(bridge.startPan.y).toBe(((pan.y % stackPeriod) + stackPeriod) % stackPeriod)
    expect(bridge.startPan).not.toEqual(bridge.endPan)

    const setup = setupFrame({
      posters,
      slotPlan: stubSlotPlan(),
      picture: bridge.picture,
      form: bridge.form,
      viewport: bridge.viewport,
      framingOverride: bridge.framingOverride,
      travel: bridge.travel,
    })
    const view0 = cameraForView(setup).viewAt(0)
    expect(view0.pan.x).toBeCloseTo(bridge.startPan.x, 8)
    expect(view0.pan.y).toBeCloseTo(bridge.startPan.y, 8)
  })

  test('bridge offsets picture/anchor/lattice by lab-default start delta', () => {
    const zoom = 1.6
    const pan = { x: 400, y: 800 }
    const bridge = bridgeWallToAssembly(
      {
        viewport,
        zoom,
        pan,
        stackPeriod: 5000,
        travel: new Map(),
        posters,
        rowCount: 8,
      },
      stubSlotPlan(),
      picture.rows,
      picture.aspect,
    )

    const layoutRowHeight = rowHeightFor(viewport)
    const expectedCentre = pictureCentreForStartPan(bridge.startPan, layoutRowHeight)
    const expectedAnchor = assemblyAnchorForStartPan(bridge.startPan, layoutRowHeight)
    expect(bridge.pictureCentre.x).toBeCloseTo(expectedCentre.x, 10)
    expect(bridge.pictureCentre.y).toBeCloseTo(expectedCentre.y, 10)
    expect(bridge.latticeCentre.x).toBeCloseTo(expectedAnchor.x, 10)
    expect(bridge.latticeCentre.y).toBeCloseTo(expectedAnchor.y, 10)
    expect(bridge.endPan.x).toBeCloseTo(-bridge.pictureCentre.x, 10)
    expect(bridge.endPan.y).toBeCloseTo(-bridge.pictureCentre.y, 10)

    // Form keeps design-space anchors; setupFrame applies the camera offset.
    expect(bridge.form.anchorX).toBeCloseTo(LAB_DEFAULTS.anchorX, 10)
    expect(bridge.form.anchorY).toBeCloseTo(LAB_DEFAULTS.anchorY, 10)

    const setup = setupFrame({
      posters,
      slotPlan: stubSlotPlan(),
      picture: bridge.picture,
      form: bridge.form,
      viewport: bridge.viewport,
      framingOverride: bridge.framingOverride,
      travel: bridge.travel,
    })
    expect(setup.framing.canvasLeft).toBeCloseTo(
      bridge.pictureCentre.x - setup.framing.pictureWorldWidth / 2,
      6,
    )
    expect(setup.framing.canvasTop).toBeCloseTo(
      bridge.pictureCentre.y - setup.framing.pictureWorldHeight / 2,
      6,
    )
    expect(setup.options.anchorX).toBeCloseTo(expectedAnchor.x, 6)
    expect(setup.options.anchorY).toBeCloseTo(expectedAnchor.y, 6)

    const settled = cameraForView(setup).viewAt(setup.framing.settleProgress)
    expect(settled.pan.x).toBeCloseTo(bridge.endPan.x, 4)
    expect(settled.pan.y).toBeCloseTo(bridge.endPan.y, 4)
  })

  test('lab default start pan keeps picture at PICTURE_CENTRE (zero offset)', () => {
    const pan = { x: LAB_DEFAULTS.startX, y: LAB_DEFAULTS.startY }
    const bridge = bridgeWallToAssembly(
      {
        viewport,
        zoom: 1,
        pan,
        stackPeriod: 100_000,
        travel: new Map(),
        posters,
        rowCount: 8,
      },
      stubSlotPlan(),
      picture.rows,
      picture.aspect,
    )
    const layoutRowHeight = rowHeightFor(viewport)
    const expectedCentre = pictureCentreForStartPan(pan, layoutRowHeight)
    const expectedAnchor = assemblyAnchorForStartPan(pan, layoutRowHeight)
    expect(bridge.pictureCentre.x).toBeCloseTo(expectedCentre.x, 10)
    expect(bridge.pictureCentre.y).toBeCloseTo(expectedCentre.y, 10)
    expect(bridge.latticeCentre.x).toBeCloseTo(expectedAnchor.x, 10)
    expect(bridge.latticeCentre.y).toBeCloseTo(expectedAnchor.y, 10)
    expect(bridge.form.anchorX).toBeCloseTo(LAB_DEFAULTS.anchorX, 10)
    expect(bridge.form.anchorY).toBeCloseTo(LAB_DEFAULTS.anchorY, 10)
  })
})
