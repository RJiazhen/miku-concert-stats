import toursFile from '~~/data/tours.json'
import {
  buildSetlistExportTracks,
  layoutSetlistImage,
  SETLIST_IMAGE_INK,
  SETLIST_IMAGE_MARGIN,
  SETLIST_IMAGE_MEDLEY_TINT,
  SETLIST_IMAGE_TEAL,
  SETLIST_IMAGE_WIDTH,
  type SetlistExportTrack,
  type SetlistShare,
} from '~~/shared/setlist-export.ts'
import { SITE_HOST } from '~~/shared/site.ts'
import type { Locale, Translate } from '~~/shared/i18n/index.ts'
import type { ShowSetlistPrintItem, ShowSetlistPrintRow } from '~~/shared/performance-setlists.ts'
import { derivedItemsByShow, derivedItemSongIds, mergeShowSetlists } from '~~/shared/performance-setlists.ts'
import { performanceDateLabel, performanceStatusOf } from '~~/shared/performance-date-label.ts'
import { showSlotOrder } from '~~/shared/event-schedule.ts'
import { producerNamesFor } from '~~/shared/producer-options.ts'
import { posterForPerformance } from '~~/shared/homepage-carousel.ts'
import { programmePrintRows, tourProgrammeOf } from '~~/shared/tour-programme.ts'
import { parseTours, tourForPerformance, tourPath } from '~~/shared/tours.ts'
import type { Catalog, PerformanceShowSetlistItemRow, PerformanceShowSetlistRow } from '~~/shared/types.ts'

export { buildSetlistExportTracks, setlistExportTrack, type SetlistShare } from '~~/shared/setlist-export.ts'

/** Decode local artwork before drawing it into the canvas. */
const loadImage = async (src?: string) => {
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

/** Paints the precomputed setlist layout, encodes it, and downloads or shares the file. */
export const outputSetlist = async (
  info: SetlistShare,
  heading: string,
  rows: readonly SetlistExportTrack[],
  action: 'download' | 'share',
) => {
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
  const width = SETLIST_IMAGE_WIDTH
  const margin = SETLIST_IMAGE_MARGIN
  const artHeight = poster ? width * poster.naturalHeight / poster.naturalWidth : 0
  const measure = (text: string, font: string): number => {
    ctx.font = font
    return ctx.measureText(text).width
  }
  const layout = layoutSetlistImage(info, heading, rows, measure, artHeight, qrSize)
  canvas.width = layout.canvasWidth
  canvas.height = layout.canvasHeight
  ctx.scale(layout.scale, layout.scale)
  // Echo the site's stage-glow palette across the full length of the list.
  const glow = ctx.createLinearGradient(0, artHeight, width, layout.height)
  glow.addColorStop(0, '#cbf5f1')
  glow.addColorStop(0.45, '#eff7fc')
  glow.addColorStop(0.7, '#fee5f1')
  glow.addColorStop(1, '#d2edff')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, canvas.width / layout.scale, canvas.height / layout.scale)
  if (poster) {
    ctx.fillStyle = SETLIST_IMAGE_INK
    ctx.fillRect(0, 0, width, artHeight)
    ctx.drawImage(poster, 0, 0, width, artHeight)
  }
  ctx.fillStyle = '#39c5bb'
  ctx.fillRect(0, artHeight, width, 12)
  ctx.fillStyle = SETLIST_IMAGE_MEDLEY_TINT
  for (const band of layout.bands) {
    ctx.fillRect(margin - 16, band.top, width - (margin - 16) * 2, band.bottom - band.top)
  }
  ctx.fillStyle = 'rgba(21, 107, 104, 0.22)'
  for (const top of layout.rules) ctx.fillRect(margin, top, width - margin * 2, 2)
  ctx.textBaseline = 'alphabetic'
  for (const line of layout.lines) {
    ctx.font = line.font
    ctx.fillStyle = line.color
    ctx.fillText(line.text, line.x, line.y)
  }
  // Preserve a four-module quiet zone and use high error correction for the central logo.
  ctx.save()
  ctx.translate(Math.floor((width - qrSize) / 2), layout.qrTop)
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
  ctx.fillStyle = SETLIST_IMAGE_TEAL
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
): SetlistExportTrack[] => {
  const songs = new Map(catalog.songs.map((song) => [song.id, song]))
  return buildSetlistExportTracks(rows, {
    medleyTag: helpers.t('setlist.medleyTag'),
    encore: helpers.t('setlist.encore'),
    encoreSecond: helpers.t('setlist.encoreSecond'),
    rotationOf,
    songsOf: (entry) => derivedItemSongIds(catalog, entry.item).map((id) => {
      const song = songs.get(id) ?? null
      const original = entry.item.performed_title ?? helpers.songName(id).trim()
      const title = entry.item.performed_title ?? helpers.primaryTitle(id, original)
      return {
        title,
        original: original === title ? '' : original,
        producers: song ? producerNamesFor(song).join(' / ') : '',
      }
    }),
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
export const exportSetlistForPerformance = async (
  performanceId: number,
  catalog: Catalog,
  helpers: SetlistExportHelpers,
): Promise<'downloaded' | 'fallback' | 'shared' | 'cancelled'> => {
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
