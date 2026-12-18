import { createProgramInfo, drawBufferInfo, setBuffersAndAttributes, setUniforms, type BufferInfo } from 'twgl.js'
import { createPortraitPass, type PortraitLayer } from './portrait-pass'
import type { PosterImages } from '../../wall/images'
import type { Poster, ViewportSize } from '../../wall/types'
import type { FramePosters } from '../data/posters'
import type { PosterPlan } from '../data/build-plan'
import type { View } from '../shared/camera'

// Four vertices generated in the shader. Coordinates stay in world units until
// the camera transform, so panning and changing DPR never invalidate artwork.
const vertex = `#version 300 es
in vec2 centre;
in vec2 dimensions;
in vec3 startOffset;
uniform float frameIndex;
uniform float brake;
uniform vec2 origin;
uniform float unit;
in vec4 material;
uniform vec2 pan;
uniform vec2 scale;
out vec2 uv;
flat out vec4 style;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 world = origin + centre * unit + (uv - 0.5) * dimensions;
  float local = frameIndex * startOffset.z;
  float peak = 1. - brake;
  float weight = local <= peak ? 1. - local * local / peak : (1. - local) * (1. - local) / brake;
  world += startOffset.xy * weight;
  gl_Position = vec4((world + pan) * scale, 0., 1.);
  style = material;
}`

const fragment = `#version 300 es
precision highp float;
uniform highp sampler2DArray artwork;
uniform float imageAlpha;
uniform float minMip;
in vec2 uv;
flat in vec4 style;
out vec4 color;
void main() {
  vec3 base = style.rgb;
  if (imageAlpha > 0.004 && style.w >= 0.) {
    vec4 texel = textureLod(artwork, vec3(uv, style.w), minMip);
    base = mix(base, texel.rgb, imageAlpha * texel.a);
  }
  color = vec4(base, 1.);
}`

type Batch = {
  images: PosterImages
  view: View
  viewport: ViewportSize
  plan: Pick<PosterPlan, 'slots' | 'opening' | 'fixed'>
  frame: FramePosters
  filled: (index: number) => Poster | undefined
  flying: (index: number) => Poster | undefined
  imageAlpha: number
  sampleHeight: number
  skipFilled: boolean
  portrait?: PortraitLayer
  gpuField?: boolean
  capacity: number
}

const floats = 8
const stride = floats * Float32Array.BYTES_PER_ELEMENT

/** One private surface per host. The visible 2D canvas also owns the wall and lab guides. */
const createRenderer = (capacity: number) => {
  const surface = document.createElement('canvas')
  const gl = surface.getContext('webgl2', { alpha: true, depth: false, stencil: false, antialias: false })
  if (!gl) return null
  const program = createProgramInfo(gl, [vertex, fragment])
  let portraitPass: ReturnType<typeof createPortraitPass> | undefined
  const buffer = gl.createBuffer()
  const texture = gl.createTexture()
  const scratch = document.createElement('canvas')
  const brush = scratch.getContext('2d')
  if (!program || !buffer || !texture || !brush || capacity > gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) {
    throw new Error('Unable to allocate poster renderer')
  }
  const side = Math.min(256, Math.floor(Math.sqrt(32 * 1024 ** 2 / (capacity * 4 * 4 / 3))))
  scratch.width = scratch.height = side
  const target = gl.TEXTURE_2D_ARRAY
  gl.bindTexture(target, texture)
  gl.texStorage3D(target, 1 + Math.floor(Math.log2(side)), gl.RGBA8, side, side, capacity)
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  if (gl.getError() !== gl.NO_ERROR) throw new Error('Poster texture allocation failed')
  gl.useProgram(program.program)
  const offsets = gl.createBuffer()
  if (!offsets) throw new Error('Unable to allocate opening offsets')
  /** Static and live passes share the material layout. Packed flights override only XY. */
  const attributes = (data: WebGLBuffer, xy?: WebGLBuffer): BufferInfo => ({
    numElements: 4,
    attribs: {
      centre: xy
        ? { buffer: xy, numComponents: 2, stride: 4, offset: 0, divisor: 1, type: gl.SHORT }
        : { buffer: data, numComponents: 2, stride, offset: 0, divisor: 1, type: gl.FLOAT },
      startOffset: xy
        ? { buffer: offsets, numComponents: 3, divisor: 1, type: gl.FLOAT }
        : { buffer: data, value: [0, 0, 0] },
      dimensions: { buffer: data, numComponents: 2, stride, offset: 8, divisor: 1, type: gl.FLOAT },
      material: { buffer: data, numComponents: 4, stride, offset: 16, divisor: 1, type: gl.FLOAT },
    },
  })
  const info = attributes(buffer)
  const settled = gl.createBuffer()
  const airborne = gl.createBuffer()
  const positions = gl.createBuffer()
  if (!settled || !airborne || !positions) throw new Error('Unable to allocate field buffers')
  const settledInfo = attributes(settled)
  const airborneInfo = attributes(airborne, positions)
  let field: PosterPlan['fixed']
  let counts = new Uint32Array()
  surface.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
  surface.setAttribute('aria-hidden', 'true')
  const layers = new Map<string, number>()
  let instances = new Float32Array(0)
  let lost = false
  surface.addEventListener('webglcontextlost', () => { lost = true })

  /** Upload each decoded source once. Independent texture layers prevent mip bleeding. */
  const layerFor = (poster: Poster, images: PosterImages): number => {
    const key = poster.srcHigh || poster.src
    const previous = layers.get(key)
    if (previous !== undefined) return previous
    const image = images.imageFor(poster)
    if (!image) return -1
    const index = layers.size
    if (index >= capacity) throw new Error('Poster texture capacity exceeded')
    brush.clearRect(0, 0, side, side)
    brush.drawImage(image, 0, 0, side, side)
    gl.texSubImage3D(target, 0, 0, 0, index, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, scratch)
    layers.set(key, index)
    return index
  }

  /** Counting sort by landing frame. Store positions relative to the moving picture centre. */
  const uploadField = (batch: Batch, fixed: NonNullable<PosterPlan['fixed']>) => {
    const { frames, pictureCentre, rowHeight } = fixed
    const slots = batch.plan.slots
    counts = new Uint32Array(frames.count + 1)
    for (const at of frames.arrival) counts[at]!++
    for (let i = 1; i < counts.length; i++) counts[i]! += counts[i - 1]!
    const ends = counts.slice()
    const data = new Float32Array(slots.length * floats)
    const materials = new Map<number, number[]>()
    /** Copy immutable dimensions and material once per instance, including reserved slots. */
    const write = (index: number, offset: number, flying: boolean) => {
      const slot = slots[index]!
      let style = materials.get(slot.poster)
      if (!style) {
        const poster = batch.filled(slot.poster)
        const rgb = poster?.fill ?? [48, 52, 62]
        style = [rgb[0]! / 255, rgb[1]! / 255, rgb[2]! / 255, poster ? layerFor(poster, batch.images) : -1]
        materials.set(slot.poster, style)
      }
      data[offset] = slot.x - pictureCentre.x
      data[offset + 1] = slot.y - pictureCentre.y
      data[offset + 2] = slot.width
      data[offset + 3] = flying ? rowHeight : slot.height
      data.set(style, offset + 4)
    }
    for (let i = slots.length - 1; i >= 0; --i) write(i, --ends[frames.arrival[i]!]! * floats, false)
    gl.bindBuffer(gl.ARRAY_BUFFER, settled)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    for (let i = 0; i < frames.order.length; i++) write(frames.order[i]!, i * floats, true)
    gl.bindBuffer(gl.ARRAY_BUFFER, airborne)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, positions)
    gl.bufferData(gl.ARRAY_BUFFER, frames.order.length * 4, gl.STREAM_DRAW)
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to upload fixed field')
  }

  /** Reuse the existing visibility lists. Stack filled slots first, then opening and field. */
  const draw = (context: CanvasRenderingContext2D, batch: Batch) => {
    if (lost || gl.isContextLost()) throw new Error('Poster WebGL context lost')
    const { frame, plan, view, viewport, images, imageAlpha } = batch
    const { width, height } = context.canvas
    if (surface.width !== width || surface.height !== height) {
      surface.width = width
      surface.height = height
      gl.viewport(0, 0, width, height)
    }
    const required = frame.count + frame.visibleFilled.length
    if (instances.length < required * floats) {
      instances = new Float32Array(Math.max(required, plan.slots.length + plan.opening.length) * floats)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, instances.byteLength, gl.DYNAMIC_DRAW)
    }
    const before = layers.size
    const fixed = batch.gpuField ? plan.fixed : undefined
    if (fixed && field !== fixed) {
      if (field?.frames !== fixed.frames || field.rowHeight !== fixed.rowHeight) uploadField(batch, fixed)
      gl.bindBuffer(gl.ARRAY_BUFFER, offsets)
      gl.bufferData(gl.ARRAY_BUFFER, fixed.startOffsets, gl.STATIC_DRAW)
      field = fixed
    }
    let offset = 0
    /** Cache the first instance's material per poster for each pass. */
    const append = (index: number, x: number, y: number, w: number, h: number,
      resolve: Batch['flying'], materials: number[]) => {
      const cached = materials[index]
      if (cached === undefined) {
        const poster = resolve(index)
        if (!poster) return
        const fill = poster.fill
        materials[index] = offset + 4
        instances[offset + 4] = (fill?.[0] ?? 48) / 255
        instances[offset + 5] = (fill?.[1] ?? 52) / 255
        instances[offset + 6] = (fill?.[2] ?? 62) / 255
        instances[offset + 7] = imageAlpha > 0.004 ? layerFor(poster, images) : -1
      } else {
        instances[offset + 4] = instances[cached]!
        instances[offset + 5] = instances[cached + 1]!
        instances[offset + 6] = instances[cached + 2]!
        instances[offset + 7] = instances[cached + 3]!
      }
      instances[offset] = x
      instances[offset + 1] = y
      instances[offset + 2] = w
      instances[offset + 3] = h
      offset += floats
    }
    const filled: number[] = []
    const moving: number[] = []
    if (!batch.skipFilled) {
      for (const index of frame.visibleFilled) {
        const slot = plan.slots[index]!
        append(slot.poster, slot.x, slot.y, slot.width, slot.height, batch.filled, filled)
      }
    }
    for (let i = 0; i < frame.count; i++) {
      append(frame.poster[i]!, frame.x[i]!, frame.y[i]!, frame.width[i]!, frame.height[i]!, batch.flying, moving)
    }
    if (before !== layers.size) {
      gl.generateMipmap(target)
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Poster texture upload failed')
    }
    const count = offset / floats
    if (!count && !fixed) return 0
    gl.clear(gl.COLOR_BUFFER_BIT)

    const index = fixed ? Math.floor(view.progress * fixed.frames.count + 1e-8) : 0
    const layer = batch.portrait
    if (fixed && layer) {
      portraitPass ??= createPortraitPass(gl)
      portraitPass.prepare(plan.slots, fixed, layer)
      if (batch.skipFilled) {
        const sx = 2 * view.zoom / viewport.width
        const sy = -2 * view.zoom / viewport.height
        portraitPass.draw(layer, [
          (fixed.pictureCentre.x + view.pan.x) * sx,
          (fixed.pictureCentre.y + view.pan.y) * sy,
        ], [layer.width * sx, layer.height * sy], index, imageAlpha)
        gl.useProgram(program.program)
      }
    }
    setUniforms(program, {
      artwork: texture,
      brake: fixed?.brake ?? 0,
      pan: [view.pan.x, view.pan.y],
      scale: [2 * view.zoom / viewport.width, -2 * view.zoom / viewport.height],
      imageAlpha,
      minMip: Math.max(0, Math.log2(side / Math.max(1, batch.sampleHeight))),
    })
    /** The clip volume discards offscreen quads before rasterization. */
    const pass = (layout: BufferInfo, size: number, origin: number[], unit: number) => {
      if (!size) return
      setBuffersAndAttributes(gl, program, layout)
      setUniforms(program, { origin, unit, frameIndex: index })
      drawBufferInfo(gl, layout, gl.TRIANGLE_STRIP, 4, 0, size)
    }
    const centre = fixed ? [fixed.pictureCentre.x, fixed.pictureCentre.y] : [0, 0]
    const landed = fixed ? counts[index]! : 0
    if (!batch.skipFilled) pass(settledInfo, landed, centre, 1)
    if (count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances, 0, offset)
      pass(info, count, [0, 0], 1)
    }
    const xy = fixed?.frames.positions[index]
    if (fixed && xy?.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, positions)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, xy)
      pass(airborneInfo, xy.length / 2, centre, fixed.rowHeight / fixed.frames.scale)
    }
    if (fixed) {
      frame.filledCount = landed
      if (context.canvas.parentElement && !surface.isConnected) context.canvas.after(surface)
      return landed + count + (xy?.length ?? 0) / 2
    }
    // The host's clip survives resetTransform, including the free-view camera crop.
    context.save()
    context.resetTransform()
    context.drawImage(surface, 0, 0)
    context.restore()
    return count
  }
  /** Release GPU memory when a page unmounts. */
  const dispose = () => {
    portraitPass?.dispose()
    surface.remove()
    gl.deleteBuffer(settled)
    gl.deleteBuffer(airborne)
    gl.deleteBuffer(offsets)
    gl.deleteBuffer(positions)
    gl.deleteBuffer(buffer)
    gl.deleteTexture(texture)
    gl.deleteProgram(program.program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  /** Yield between small batches so uploads do not monopolize the scrolling wall. */
  const prepare = async (ready: Poster[], total: number, images: PosterImages, signal: AbortSignal) => {
    let next = 0
    while (next < total) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      if (signal.aborted) return
      const deadline = performance.now() + 6
      while (next < ready.length && performance.now() < deadline) layerFor(ready[next++]!, images)
    }
    gl.generateMipmap(target)
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Poster texture warmup failed')
  }
  return { draw, dispose, prepare, surface }
}

const renderers = new WeakMap<object, ReturnType<typeof createRenderer>>()

/** Null selects the existing Canvas renderer, including headless exports and context loss. */
export const paintWebGLPosters = (context: CanvasRenderingContext2D, batch: Batch): number | null => {
  if (typeof HTMLCanvasElement === 'undefined' || !(context.canvas instanceof HTMLCanvasElement)) return null
  const host = context.canvas
  try {
    if (!renderers.has(host)) renderers.set(host, createRenderer(batch.capacity))
    return renderers.get(host)?.draw(context, batch) ?? null
  } catch (error) {
    console.warn('Poster animation using Canvas 2D', error)
    renderers.get(host)?.dispose()
    renderers.set(host, null)
    return null
  }
}

/** Release the backing surface without changing the host's canvas context. */
export const releasePosterRenderer = (host: object) => {
  renderers.get(host)?.dispose()
  renderers.delete(host)
}

/** Draw frame zero offscreen, then retain its textures and buffers for the moving wall. */
export const preparePosterRenderer = async (
  host: HTMLCanvasElement,
  posters: readonly Poster[],
  images: PosterImages,
  signal: AbortSignal,
  preview: (canvas: HTMLCanvasElement) => Promise<void>,
): Promise<void> => {
  const canvas = document.createElement('canvas')
  try {
    const ready: Poster[] = []
    const decoded = Promise.all(posters.map(async poster => {
      await images.decodeAll([poster], false)
      ready.push(poster)
    }))
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    if (signal.aborted) return
    const renderer = createRenderer(posters.length)
    renderers.set(canvas, renderer)
    if (renderer) await renderer.prepare(ready, posters.length, images, signal)
    else await decoded
    if (signal.aborted) return
    await preview(canvas)
    if (signal.aborted) return
    renderers.set(host, renderers.get(canvas) ?? null)
    renderers.delete(canvas)
  } catch (error) {
    console.warn('Poster warmup using Canvas 2D', error)
    renderers.set(host, null)
  } finally {
    releasePosterRenderer(canvas)
  }
}

/** Detach the flight surface while preserving its buffers for replay. */
export const hidePosterRenderer = (host: HTMLCanvasElement) => {
  renderers.get(host)?.surface.remove()
}
