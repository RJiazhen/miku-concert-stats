export type SetlistShare = {
  title: string
  subtitle: string
  poster?: { src: string, artistCredit: string | null } | null
  path: string
}

type Track = {
  number: string
  rotation: string
  medley: string | null
  songs: { title: string, original: string, producers: string }[]
}

const width = 1080
const margin = 60
const ink = '#12343d'
const teal = '#007f78'
const muted = '#486973'

/** Decode local artwork before drawing it into the canvas. */
async function loadImage(src?: string) {
  if (!src) return null
  const image = new Image()
  image.src = src
  try {
    await image.decode()
    return image
  } catch {
    return null
  }
}

/** Measure wrapped lines before allocating the full canvas, then paint at a mobile-safe scale. */
export async function outputSetlist(info: SetlistShare, heading: string, rows: Track[], action: 'download' | 'share') {
  const [{ encode: makeQr }, poster, logo] = await Promise.all([
    import('uqr'), loadImage(info.poster?.src), loadImage('/logo.png'),
  ])
  if (!logo) throw new Error('Site logo unavailable')
  const site = 'miku-concert-stats.rjiazhen.top'
  const qr = makeQr('https://' + site + info.path, { ecc: 'H', border: 4 })
  const cell = Math.floor(360 / qr.size)
  const qrSize = cell * qr.size
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const artHeight = poster ? Math.min(1350, width * poster.naturalHeight / poster.naturalWidth) : 0
  let y = artHeight + 48
  const lines: { text: string, font: string, color: string, x: number, y: number }[] = []
  const rules: number[] = []

  /** Keep the original inline on the same baseline, wrapping both names at grapheme boundaries. */
  function paragraph(text: string, size: number, color: string, x = margin, weight = 500, original = '') {
    if (!text || !ctx) return
    let left = x
    const runs = [{ text, size, color, weight }]
    if (original) runs.push({ text: '（' + original + '）', size: size - 6, color: '#607582', weight: 400 })
    for (const run of runs) {
      const font = `${run.weight} ${run.size}px "Hiragino Sans", "Microsoft YaHei", sans-serif`
      ctx.font = font
      let line = ''
      for (const { segment } of segments.segment(run.text)) {
        if (left + ctx.measureText(line + segment).width > width - margin) {
          if (line) lines.push({ text: line, font, color: run.color, x: left, y: y + size })
          y += size * 1.42
          left = x
          line = ''
        }
        line += segment
      }
      lines.push({ text: line, font, color: run.color, x: left, y: y + size })
      left += ctx.measureText(line).width
    }
    y += size * 1.42
  }

  const segments = new Intl.Segmenter()
  if (poster && info.poster?.artistCredit) paragraph('Art  /  ' + info.poster.artistCredit, 24, muted)
  paragraph(info.title, 58, ink, margin, 700)
  paragraph(info.subtitle, 32, muted)
  y += 36
  paragraph(heading, 36, teal, margin, 700)
  for (const row of rows) {
    y += 18
    if (row.number) rules.push(y)
    y += 18
    lines.push({ text: row.number, font: 'bold 36px monospace', color: teal, x: margin, y: y + 40 })
    if (row.medley) paragraph(row.medley, 40, ink, 150, 600)
    for (const song of row.songs) {
      paragraph(song.title, row.medley ? 36 : 40, ink, 150, 600, song.original)
      paragraph(song.producers, 27, muted, 150, 400)
    }
    paragraph(row.rotation, 28, teal, 150, 500)
  }
  const qrTop = Math.ceil(y + 60)
  const height = qrTop + qrSize + 112
  const scale = Math.min(1, 15000 / height)
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  ctx.scale(scale, scale)
  // Echo the site's stage-glow palette across the full length of the list.
  const glow = ctx.createLinearGradient(0, artHeight, width, height)
  glow.addColorStop(0, '#cbf5f1')
  glow.addColorStop(0.45, '#eff7fc')
  glow.addColorStop(0.7, '#fee5f1')
  glow.addColorStop(1, '#d2edff')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale)
  if (poster) {
    const artWidth = artHeight * poster.naturalWidth / poster.naturalHeight
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, width, artHeight)
    ctx.drawImage(poster, (width - artWidth) / 2, 0, artWidth, artHeight)
  }
  ctx.fillStyle = '#39c5bb'
  ctx.fillRect(0, artHeight, width, 12)
  ctx.fillStyle = 'rgba(21, 107, 104, 0.22)'
  for (const top of rules) ctx.fillRect(margin, top, width - margin * 2, 2)
  ctx.textBaseline = 'alphabetic'
  for (const line of lines) {
    ctx.font = line.font
    ctx.fillStyle = line.color
    ctx.fillText(line.text, line.x, line.y)
  }
  // Preserve a four-module quiet zone and use high error correction for the central logo.
  ctx.save()
  ctx.translate(Math.floor((width - qrSize) / 2), qrTop)
  ctx.fillStyle = '#eafbf9'
  ctx.fillRect(0, 0, qrSize, qrSize)
  const modules = ctx.createLinearGradient(0, 0, qrSize, qrSize)
  modules.addColorStop(0, '#156b68')
  modules.addColorStop(1, '#123451')
  ctx.fillStyle = modules
  for (const [row, cells] of qr.data.entries()) {
    for (const [column, dark] of cells.entries()) {
      if (dark) ctx.fillRect(column * cell, row * cell, cell, cell)
    }
  }
  const badge = Math.floor((qr.size - 8) / 5) * cell
  const inset = (qrSize - badge) / 2
  ctx.fillStyle = '#eafbf9'
  ctx.fillRect(inset - cell, inset - cell, badge + cell * 2, badge + cell * 2)
  ctx.drawImage(logo, inset, inset, badge, badge)
  ctx.font = '500 28px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = teal
  ctx.fillText(site, qrSize / 2, qrSize + 50)
  ctx.restore()

  /** Unsupported encoders normally return PNG, but some browsers return null. */
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9))
  const name = [info.title, info.subtitle, heading].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]/g, '-').slice(0, 75)
  const sharing = action === 'share' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
  /** Probe format support before encoding, keeping WebP for download-only browsers. */
  const supports = (format: 'webp' | 'png') => navigator.canShare({
    files: [new File([], name + '.' + format, { type: 'image/' + format })],
  })
  const pngOnly = sharing && !supports('webp') && supports('png')
  const blob = (pngOnly ? null : await encode('image/webp')) ?? await encode('image/png')
  if (!blob) throw new Error('Image encoding failed')
  const extension = blob.type === 'image/webp' ? '.webp' : '.png'
  const file = new File([blob], name + extension, { type: blob.type })
  if (sharing && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (error) {
      // Closing the share sheet should never trigger an unwanted download.
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  return action === 'share' ? 'fallback' : 'downloaded'
}
