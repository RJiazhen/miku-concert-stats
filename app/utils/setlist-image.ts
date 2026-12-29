import { SITE_HOST } from '~~/shared/site.ts'
export type SetlistShare = {
  title: string
  subtitle: string
  cityCounts: string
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
  const site = SITE_HOST
  const qr = makeQr('https://' + site + info.path, { ecc: 'H', border: 4 })
  const cell = Math.floor(360 / qr.size)
  const qrSize = cell * qr.size
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const artHeight = poster ? width * poster.naturalHeight / poster.naturalWidth : 0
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
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, width, artHeight)
    ctx.drawImage(poster, 0, 0, width, artHeight)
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

import toursFile from '~~/data/tours.json'
import type { Locale, Translate } from '~~/shared/i18n/index.ts'
import type { ShowSetlistPrintItem, ShowSetlistPrintRow } from '~~/shared/performance-setlists.ts'
import { derivedItemsByShow, derivedItemSongIds, groupSlotCredits, mergeShowSetlists } from '~~/shared/performance-setlists.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import { showSlotOrder } from '~~/shared/event-schedule.ts'
import { producerNamesFor } from '~~/shared/producer-options.ts'
import { posterForPerformance } from '~~/shared/homepage-carousel.ts'
import { programmePrintRows, tourProgrammeOf } from '~~/shared/tour-programme.ts'
import { parseTours, tourForPerformance, tourPath } from '~~/shared/tours.ts'
import type { Catalog, PerformanceShowSetlistItemRow, PerformanceShowSetlistRow } from '~~/shared/types.ts'

/** Parsed tour registry shared by every chat-triggered export. */
const chatTours = parseTours(toursFile)

/** Localized helpers the widget already binds, so the export matches the page typography. */
export type SetlistExportHelpers = {
  t: Translate
  locale: Locale
  songName: (songId: number) => string
  primaryTitle: (songId: number, fallback: string) => string
  localizeTour: (name: string, seriesName: string) => string
}

/** Formats one 场次 date and half as the table heading does. */
const showHeadingOf = (row: PerformanceShowSetlistRow, catalog: Catalog, t: Translate, performanceId: number): string => {
  const date = row.date ?? performanceDateLabel(null, t, {
    status: performanceStatusOf(catalog.performanceStatus, performanceId),
  })
  if (row.half === 'morning') return `${date} ${t('common.morningShow')}`
  if (row.half === 'day') return `${date} ${t('common.dayShow')}`
  if (row.half === 'night') return `${date} ${t('common.nightShow')}`
  return date
}

/** Turns printed table rows into the flat export tracks outputSetlist expects. */
const tracksOf = (
  rows: readonly ShowSetlistPrintRow[],
  catalog: Catalog,
  helpers: SetlistExportHelpers,
  rotationOf: (item: ShowSetlistPrintItem) => string,
): Track[] => {
  const songs = new Map(catalog.songs.map((song) => [song.id, song]))
  const medleys = new Map(catalog.medleys.map((row) => [row.id, row.name]))
  const medleyName = (item: PerformanceShowSetlistItemRow): string | null => {
    if (item.medley_id === null) return null
    return medleys.get(item.medley_id) ?? helpers.t('setlist.medley', { id: item.medley_id })
  }
  return rows.flatMap((row) => {
    const groups = groupSlotCredits(row)
    return groups.map((credits, index) => {
      const entry = credits[0]!
      const replacement = row.items.some(({ item }) =>
        item.song_id !== entry.item.song_id || item.medley_id !== entry.item.medley_id)
      const tracks = derivedItemSongIds(catalog, entry.item).map((id) => {
        const song = songs.get(id) ?? null
        const original = entry.item.performed_title ?? helpers.songName(id).trim()
        const title = entry.item.performed_title ?? helpers.primaryTitle(id, original)
        return {
          title,
          original: original === title ? '' : original,
          producers: song ? producerNamesFor(song).join(' / ') : '',
        }
      })
      return {
        number: index === 0 ? String(row.position).padStart(2, '0') : '',
        rotation: replacement ? credits.map((credit) => rotationOf(credit)).join(' / ') : '',
        medley: medleyName(entry.item),
        songs: tracks,
      }
    })
  })
}

/** Shrinks one 场次's short date label; the year already appears on the poster. */
const shortDate = (date: string | null): string => {
  if (date === null || date.length < 10) return ''
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
}

/** Rotation note: curated appearance label first, otherwise the dates/half that played the row. */
const rotationLabel = (entry: ShowSetlistPrintItem, showLabel: (row: PerformanceShowSetlistRow) => string): string => {
  if (entry.whenDisplay) return entry.whenDisplay
  return (entry.shows ?? []).map(showLabel).join(' / ')
}

/**
 * Loads the catalog rows for one performance and exports its setlist image in the browser.
 * Mirrors the tour page's programme selection and print rows, then delegates drawing and
 * downloading to the existing {@link outputSetlist} canvas path.
 */
export async function exportSetlistForPerformance(
  performanceId: number,
  catalog: Catalog,
  helpers: SetlistExportHelpers,
): Promise<'downloaded' | 'fallback' | 'shared' | 'cancelled'> {
  const performance = catalog.performances.find((row) => row.id === performanceId)
  if (!performance) throw new Error('Performance not found')
  const tour = tourForPerformance(chatTours, performanceId)
  if (!tour) throw new Error('Tour not found')
  const series = catalog.series.find((row) => row.id === tour.seriesId)
  const title = helpers.localizeTour(tour.name, series?.name ?? '')
  const poster = posterForPerformance(performanceId)
  const t = helpers.t
  const showLabel = (row: PerformanceShowSetlistRow): string => {
    const date = shortDate(row.date)
    const half = row.half === 'morning' ? t('common.morningShow') : row.half === 'day' ? t('common.dayShow') : row.half === 'night' ? t('common.nightShow') : ''
    return [date, half].filter(Boolean).join(' ')
  }
  const showsOf = (ids: readonly number[]): PerformanceShowSetlistRow[] =>
    catalog.performanceShowSetlists
      .filter((row) => ids.includes(row.performance_id))
      .sort((left, right) => (left.date ?? '9999').localeCompare(right.date ?? '9999') || showSlotOrder(left.half) - showSlotOrder(right.half))
  const itemsOf = (showKey: string): PerformanceShowSetlistItemRow[] =>
    catalog.performanceShowSetlistItems
      .filter((row) => row.show_key === showKey)
      .sort((left, right) => left.position - right.position)
  const rowsOfShow = (show: PerformanceShowSetlistRow): ShowSetlistPrintRow[] =>
    itemsOf(show.show_key).map((item) => ({ position: item.position, items: [{ item }] }))

  const programme = tourProgrammeOf(catalog, tour.id)
  let printRows: ShowSetlistPrintRow[]
  let heading: string
  if (programme !== null && programme.shows.some((show) => show.performanceId === performanceId)) {
    printRows = programmePrintRows(programme)
    heading = [t('setlist.mergedTitle'), t('setlist.everyShow', { n: programme.slots.length })].join('  ·  ')
  } else {
    const shows = showsOf([performanceId])
    if (shows.length === 0) throw new Error('Setlist unavailable')
    const merged = shows.length >= 2 ? mergeShowSetlists(shows, derivedItemsByShow(catalog, performanceId)) : null
    if (merged?.mergeable === true) {
      const counts = [...new Set(shows.map((row) => row.item_count))]
      const summary = counts.length === 1 ? t('setlist.everyShow', { n: counts[0] ?? 0 }) : t('setlist.perShow', { list: counts.join(' / ') })
      printRows = merged.rows
      heading = [t('setlist.mergedTitle'), summary].join('  ·  ')
    } else if (shows.length === 1) {
      const show = shows[0]!
      printRows = rowsOfShow(show)
      heading = [t('setlist.title'), t('common.songs', { n: show.item_count })].join('  ·  ')
    } else {
      const show = shows[0]!
      printRows = rowsOfShow(show)
      heading = [showHeadingOf(show, catalog, t, performanceId), t('common.songs', { n: show.item_count })].join('  ·  ')
    }
  }

  const dateText = performanceDateLabel(performance.start_date, t, {
    endDate: performance.end_date,
    status: performanceStatusOf(catalog.performanceStatus, performanceId),
  })
  const info: SetlistShare = {
    title,
    subtitle: dateText,
    cityCounts: '',
    poster: poster ? { src: poster.src, artistCredit: poster.artistCredit } : null,
    path: tourPath(tour.id),
  }
  const tracks = tracksOf(printRows, catalog, helpers, (entry) => rotationLabel(entry, showLabel))
  return outputSetlist(info, heading, tracks, 'download')
}
