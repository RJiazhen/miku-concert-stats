import {
  describeSetlistProgrammes,
  programmeEncores,
  formatSetlistNumber,
  groupSlotCredits,
  type ShowSetlistPrintItem,
  type ShowSetlistPrintRow,
} from './performance-setlist-query.ts'

/** Tour metadata carried into the exported setlist image. */
export type SetlistShare = {
  title: string
  subtitle: string
  cityCounts: string
  poster?: { src: string, artistCredit: string | null } | null
  path: string
}

/** One song line of an exported track, already localized by the caller. */
export type SetlistExportSong = {
  title: string
  original: string
  producers: string
}

/** One printed row passed to the browser-only setlist image exporter. */
export type SetlistExportTrack = {
  /** Padded printed programme number on the group's first row, empty elsewhere. */
  number: string
  encoreTag?: string | null
  medleyTag: string | null
  rotation: string
  /** Whether this row belongs to a medley programme group and gets the field tint. */
  medleyGroup: boolean
  /** 1-based medley part number printed before the part title; null for ordinary rows and repeats. */
  part: number | null
  songs: SetlistExportSong[]
}

/** Printed row fields needed to shape one export track. */
export type SetlistExportTrackInput = {
  programmeNumber: string
  startsProgramme: boolean
  encoreTag?: string | null
  medleyTag: string | null
  medleyGroup: boolean
  part: number | null
  rotation: string
  songs: SetlistExportSong[]
}

/**
 * Shapes one printed row into an export track.
 * The programme number and localized medley group label print only on the group's first row.
 */
export const setlistExportTrack = (input: SetlistExportTrackInput): SetlistExportTrack => ({
  number: input.startsProgramme ? formatSetlistNumber(input.programmeNumber) : '',
  encoreTag: input.startsProgramme ? input.encoreTag : null,
  medleyTag: input.startsProgramme ? input.medleyTag : null,
  rotation: input.rotation,
  medleyGroup: input.medleyGroup,
  part: input.part,
  songs: input.songs,
})

/** Callbacks supplying localized song rows and rotation wording for export tracks. */
export type SetlistExportTrackHooks = {
  /** Localized medley group label printed under a medley group's number. */
  medleyTag: string
  encore: string
  encoreSecond: string
  /** Song lines of one printed alternative. */
  songsOf: (entry: ShowSetlistPrintItem) => SetlistExportSong[]
  /** Localized rotation label of one printed alternative. */
  rotationOf: (entry: ShowSetlistPrintItem) => string
}

/**
 * Shapes printed setlist rows into export tracks with the same medley grouping as the web table:
 * programme group ordinals, localized medley tag under the first number, `#n` part markers, and
 * medley tint flags, omitting the medley first-song remark/title text.
 */
export const buildSetlistExportTracks = (
  rows: readonly ShowSetlistPrintRow[],
  hooks: SetlistExportTrackHooks,
): SetlistExportTrack[] => {
  const programmes = describeSetlistProgrammes(rows)
  const encores = programmeEncores(rows, programmes)
  const tracks: SetlistExportTrack[] = []
  for (const [rowIndex, row] of rows.entries()) {
    const groups = groupSlotCredits(row)
    const programme = programmes[rowIndex]!
    // The first medley alternative owns the `#n` badge even when a non-medley replacement
    // alternative for another show occupies an earlier group on the same printed row.
    const firstMedleyIndex = groups.findIndex((credits) => credits[0]?.item.medleyPart !== undefined)
    for (const [index, credits] of groups.entries()) {
      const entry = credits[0]!
      const replacement = row.items.some(({ item }) =>
        item.song_id !== entry.item.song_id || item.medley_id !== entry.item.medley_id)
      const medleyPart = entry.item.medleyPart !== undefined
      const startsProgramme = programme.startsGroup && index === 0
      const startsPart = programme.startsPart && medleyPart && index === firstMedleyIndex
      tracks.push(setlistExportTrack({
        programmeNumber: programme.number,
        startsProgramme,
        encoreTag: encores[rowIndex] === 2 ? hooks.encoreSecond : encores[rowIndex] ? hooks.encore : null,
        medleyTag: startsProgramme && programme.medley ? hooks.medleyTag : null,
        medleyGroup: programme.medley || entry.item.medley_id !== null,
        part: medleyPart && startsPart ? programme.part : null,
        rotation: replacement ? credits.map((credit) => hooks.rotationOf(credit)).join(' / ') : '',
        songs: hooks.songsOf(entry),
      }))
    }
  }
  return tracks
}

/** One positioned text line in the export image. */
export type SetlistImageLine = {
  text: string
  font: string
  color: string
  x: number
  y: number
}

/** Vertical tint band behind a consecutive medley programme group. */
export type SetlistImageBand = {
  top: number
  bottom: number
}

/** Precomputed geometry and paint operations for one setlist image. */
export type SetlistImageLayout = {
  lines: SetlistImageLine[]
  rules: number[]
  bands: SetlistImageBand[]
  qrTop: number
  height: number
  scale: number
  canvasWidth: number
  canvasHeight: number
}

/** Fixed export image geometry and palette shared by layout and painting. */
export const SETLIST_IMAGE_WIDTH = 1080
export const SETLIST_IMAGE_MARGIN = 60
export const SETLIST_IMAGE_INK = '#12343d'
export const SETLIST_IMAGE_TEAL = '#007f78'
export const SETLIST_IMAGE_MUTED = '#486973'
export const SETLIST_IMAGE_MEDLEY_TINT = 'rgba(0, 127, 120, 0.06)'

const contentX = 150

/** Canvas font string for one line of export text. */
export const setlistExportFont = (weight: number, size: number): string =>
  `${weight} ${size}px "Hiragino Sans", "Microsoft YaHei", sans-serif`

/**
 * Measures wrapped lines before allocating the full canvas.
 * `measure` mirrors `ctx.measureText` after setting the line font, so tests can run without a canvas.
 */
export const layoutSetlistImage = (
  info: SetlistShare,
  heading: string,
  rows: readonly SetlistExportTrack[],
  measure: (text: string, font: string) => number,
  artHeight: number,
  qrSize: number,
): SetlistImageLayout => {
  const width = SETLIST_IMAGE_WIDTH
  const margin = SETLIST_IMAGE_MARGIN
  let y = artHeight + 48
  const lines: SetlistImageLine[] = []
  const rules: number[] = []
  const bands: SetlistImageBand[] = []
  const segments = new Intl.Segmenter()
  /** Vertical gap above and below each horizontal divider line. */
  const dividerGap = 18

  /** Appends one text paragraph, wrapping at grapheme boundaries and keeping originals inline. */
  const paragraph = (text: string, size: number, color: string, x = margin, weight = 500, original = '', right = width - margin): void => {
    if (!text) return
    let left = x
    const runs = [{ text, size, color, weight }]
    if (original) runs.push({ text: '（' + original + '）', size: size - 6, color: '#607582', weight: 400 })
    for (const run of runs) {
      const font = setlistExportFont(run.weight, run.size)
      let line = ''
      for (const { segment } of segments.segment(run.text)) {
        if (left + measure(line + segment, font) > right) {
          if (line) lines.push({ text: line, font, color: run.color, x: left, y: y + size })
          y += size * 1.42
          left = x
          line = ''
        }
        line += segment
      }
      lines.push({ text: line, font, color: run.color, x: left, y: y + size })
      left += measure(line, font)
    }
    y += size * 1.42
  }

  if (artHeight > 0 && info.poster?.artistCredit) paragraph('Art  /  ' + info.poster.artistCredit, 24, SETLIST_IMAGE_MUTED)
  paragraph(info.title, 58, SETLIST_IMAGE_INK, margin, 700)
  paragraph(info.subtitle, 32, SETLIST_IMAGE_MUTED)
  y += 36
  paragraph(heading, 36, SETLIST_IMAGE_TEAL, margin, 700)
  let bandTop: number | null = null
  for (const [rowIndex, row] of rows.entries()) {
    const rowTop = y
    if (row.medleyGroup && bandTop === null) bandTop = rowTop + dividerGap
    y += dividerGap
    if (row.number) rules.push(y)
    y += dividerGap
    lines.push({ text: row.number, font: 'bold 36px monospace', color: SETLIST_IMAGE_TEAL, x: margin, y: y + 40 })
    const titleTop = y
    y += 48
    for (const tag of [row.encoreTag, row.medleyTag]) {
      if (!tag) continue
      const right = contentX - 8
      const parts = measure(tag, setlistExportFont(600, 20)) > right - margin ? tag.split(' ') : [tag]
      for (const part of parts) paragraph(part, 20, SETLIST_IMAGE_MUTED, margin, 600, '', right)
    }
    const numberBottom = y
    y = titleTop
    const titleSize = row.medleyGroup ? 36 : 40
    for (const song of row.songs) {
      if (row.part !== null) {
        const badge = `#${row.part}`
        const badgeFont = setlistExportFont(600, 28)
        lines.push({ text: badge, font: badgeFont, color: SETLIST_IMAGE_TEAL, x: contentX, y: y + titleSize })
        const titleX = contentX + measure(badge, badgeFont) + 10
        paragraph(song.title, titleSize, SETLIST_IMAGE_INK, titleX, 600, song.original)
        paragraph(song.producers, 27, SETLIST_IMAGE_MUTED, titleX, 400)
      } else {
        paragraph(song.title, titleSize, SETLIST_IMAGE_INK, contentX, 600, song.original)
        paragraph(song.producers, 27, SETLIST_IMAGE_MUTED, contentX, 400)
      }
    }
    paragraph(row.rotation, 28, SETLIST_IMAGE_TEAL, contentX, 500)
    y = Math.max(y, numberBottom)
    const next = rows[rowIndex + 1]
    if (bandTop !== null && (!row.medleyGroup || next?.medleyGroup !== true)) {
      // Align the tint edges with the divider lines above and below the group. The last group
      // has no following divider, so it keeps the same bottom padding as a divider-bounded band.
      bands.push({ top: bandTop, bottom: y + dividerGap })
      bandTop = null
    }
  }
  const qrTop = Math.ceil(y + 60)
  const height = qrTop + qrSize + 112
  const scale = Math.min(1, 15000 / height)
  return {
    lines,
    rules,
    bands,
    qrTop,
    height,
    scale,
    canvasWidth: Math.ceil(width * scale),
    canvasHeight: Math.ceil(height * scale),
  }
}
