import { createProgramInfo, setUniforms } from 'twgl.js'
import type { PosterPlan } from '../data/build-plan'

/** Shared mask resolution for the GPU and Canvas reveal paths. */
export const maskPixelsPerRow = 4

export type PortraitLayer = {
  image: ImageBitmap | HTMLImageElement
  solid: HTMLImageElement
  width: number
  height: number
  reveal: number
}

type Fixed = NonNullable<PosterPlan['fixed']>

const vertex = `#version 300 es
uniform vec2 centre;
uniform vec2 size;
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(centre + (uv - 0.5) * size, 0., 1.);
}`

const fragment = `#version 300 es
precision highp float;
uniform highp usampler2D arrivals;
uniform highp uint frame;
uniform sampler2D solid;
uniform sampler2D image;
uniform float weight;
uniform float reveal;
in vec2 uv;
out vec4 color;
void main() {
  float coverage = texture(arrivals, uv).r <= frame ? 1. : reveal;
  color = mix(texture(solid, uv), texture(image, uv), weight) * coverage;
}`

/** Store the earliest landing in each expanded slot, including overlaps at the silhouette. */
const landingMap = (slots: PosterPlan['slots'], fixed: Fixed, layer: PortraitLayer) => {
  const rows = layer.height / fixed.rowHeight
  const height = Math.round(rows * maskPixelsPerRow)
  const width = Math.ceil(height * layer.width / layer.height)
  const data = new Uint16Array(width * height).fill(65535)
  const sx = width / layer.width
  const sy = height / layer.height
  for (const [i, slot] of slots.entries()) {
    const x = slot.x - fixed.pictureCentre.x + layer.width / 2
    const y = slot.y - fixed.pictureCentre.y + layer.height / 2
    const dx = slot.width / 2 + fixed.rowHeight
    const dy = slot.height / 2 + fixed.rowHeight
    const left = Math.max(0, Math.floor((x - dx) * sx))
    const right = Math.min(width, Math.ceil((x + dx) * sx))
    const bottom = Math.min(height, Math.ceil((y + dy) * sy))
    const frame = fixed.frames.arrival[i]!
    for (let row = Math.max(0, Math.floor((y - dy) * sy)); row < bottom; row++) {
      for (let j = row * width + left; j < row * width + right; j++) {
        if (frame < data[j]!) data[j] = frame
      }
    }
  }
  return { data, width, height }
}

/** One cached quad under the flights. No per-frame canvas copies or texture uploads. */
export const createPortraitPass = (gl: WebGL2RenderingContext) => {
  const program = createProgramInfo(gl, [vertex, fragment])
  if (!program) throw new Error('Portrait shader unavailable')
  const target = gl.TEXTURE_2D
  /** Clamp samples at the edge of the portrait when minifying the two stills. */
  const texture = () => {
    const value = gl.createTexture()
    if (!value) throw new Error('Portrait texture unavailable')
    gl.bindTexture(target, value)
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return value
  }
  const solid = texture()
  const image = texture()
  const arrivals = texture()
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  let previous: PortraitLayer | undefined
  let frames: Fixed['frames'] | undefined
  /** Match the premultiplied pixels used by the settled Canvas blend. */
  const upload = (dest: WebGLTexture, source: PortraitLayer['image']) => {
    gl.bindTexture(target, dest)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(target)
  }
  /** Reuse the same relative slot coordinates across pan changes and replays. */
  const prepare = (slots: PosterPlan['slots'], fixed: Fixed, layer: PortraitLayer) => {
    if (previous?.solid === layer.solid && previous.image === layer.image && frames === fixed.frames) return
    if (previous?.solid !== layer.solid) upload(solid, layer.solid)
    if (previous?.image !== layer.image) upload(image, layer.image)
    if (frames !== fixed.frames) {
      const { data, width, height } = landingMap(slots, fixed, layer)
      gl.bindTexture(target, arrivals)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage2D(target, 0, gl.R16UI, width, height, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, data)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
      frames = fixed.frames
    }
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Portrait texture upload failed')
    previous = layer
  }
  /** Draw in clip space before the rectangular airborne posters overwrite covered pixels. */
  const draw = (layer: PortraitLayer, centre: number[], size: number[], frame: number, weight: number) => {
    gl.useProgram(program.program)
    setUniforms(program, { centre, size, arrivals, frame, solid, image, weight, reveal: layer.reveal })
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  /** Free all portrait resources with their owning wall. */
  const dispose = () => {
    gl.deleteTexture(solid)
    gl.deleteTexture(image)
    gl.deleteTexture(arrivals)
    gl.deleteProgram(program.program)
  }
  return { prepare, draw, dispose }
}
