import { describe, expect, it } from 'vitest'
import { buildSetlistExportTracks, layoutSetlistImage, setlistExportTrack } from '../shared/setlist-export.ts'
import { LOCALES } from '../shared/i18n/locale.ts'
import { catalogForLocale } from '../shared/i18n/split-modules.ts'
import type { ShowSetlistPrintRow } from '../shared/performance-setlists.ts'
import type { PerformanceShowSetlistItemRow } from '../shared/types.ts'

/** Deterministic text measuring so layout tests do not need a canvas. */
const measure = (text: string, font: string): number => {
  const match = /(\d+)px/.exec(font)
  const size = match ? Number(match[1]) : 16
  return [...text].reduce((width, char) => width + (char.charCodeAt(0) < 128 ? 0.6 : 1) * size, 0)
}

const share = {
  title: '初音ミクシンフォニー 2020',
  subtitle: '2020-09-21 – 2020-11-27',
  cityCounts: '',
  path: '/tours/hatsune-miku-symphony-2020',
}

const printItem = (
  position: number,
  songId: number,
  medleyPosition?: number,
): PerformanceShowSetlistItemRow => ({
  performance_id: 1,
  show_key: '1:a',
  position,
  source_position: position,
  song_id: songId,
  medley_id: null,
  evidence: 'curated',
  notes: null,
  encore: 0,
  ...(medleyPosition === undefined
    ? {}
    : { medleyPart: { id: 7, number: '3', position: medleyPosition } }),
})

describe('setlist export tracks', () => {
  it('uses table medley grouping, tags, part markers, and tint without medley remark text', () => {
    const rows: ShowSetlistPrintRow[] = [
      { position: 1, items: [{ item: { ...printItem(1, 10), encore: 1 } }] },
      { position: 2, items: [{ item: printItem(2, 20, 1) }] },
      { position: 3, items: [{ item: { ...printItem(3, 21, 2), encore: 2 } }] },
    ]
    const tracks = buildSetlistExportTracks(rows, {
      encore: '安可',
      encoreSecond: '二次安可',
      medleyTag: '组曲',
      songsOf: ({ item }) => [{ title: `Song ${item.song_id}`, original: '', producers: '' }],
      rotationOf: () => '',
    })
    expect(tracks.map(track => track.encoreTag)).toEqual(['安可', '二次安可', null])
    const { lines } = layoutSetlistImage(share, '', tracks, measure, 0, 100)
    const labels = lines.filter(line => ['02', '二次安可', '组曲', '#2'].includes(line.text))
    expect(labels.map(line => line.text)).toEqual(['02', '二次安可', '组曲', '#2'])
    expect(labels.every((line, index) => !index || line.y > labels[index - 1]!.y)).toBe(true)
    expect(tracks.map((track) => ({
      number: track.number,
      medleyTag: track.medleyTag,
      medleyGroup: track.medleyGroup,
      part: track.part,
    }))).toEqual([
      { number: '01', medleyTag: null, medleyGroup: false, part: null },
      { number: '02', medleyTag: '组曲', medleyGroup: true, part: 1 },
      { number: '', medleyTag: null, medleyGroup: true, part: 2 },
    ])
    expect(tracks.some((track) => 'medley' in track)).toBe(false)
  })
})

describe('setlist image export layout', () => {
  it('prints the localized medley label under the group number and #n badges on part titles', () => {
    for (const locale of LOCALES) {
      const messages = catalogForLocale(locale)
      const tracks = [
        setlistExportTrack({
          encoreTag: messages['setlist.encoreSecond'],
          programmeNumber: '9',
          startsProgramme: true,
          medleyTag: messages['setlist.medleyTag'],
          medleyGroup: true,
          part: 1,
          rotation: '',
          songs: [{ title: 'Song A', original: '', producers: 'Producer' }],
        }),
        setlistExportTrack({
          programmeNumber: '9',
          startsProgramme: false,
          medleyTag: messages['setlist.medleyTag'],
          medleyGroup: true,
          part: 2,
          rotation: '',
          songs: [{ title: 'Song B', original: '', producers: 'Producer' }],
        }),
      ]
      const layout = layoutSetlistImage(share, 'Each show 2 songs', tracks, measure, 0, 100)
      const texts = layout.lines.map((line) => line.text)
      const tags = layout.lines.filter(line => line.x === 60 && line.text && line.text !== '09' && line.y > layout.rules[0]!)
      expect(tags.map(line => line.text).join('')).toBe(messages['setlist.encoreSecond'].replaceAll(' ', '') + messages['setlist.medleyTag'])
      expect(tags.every(line => line.x + measure(line.text, line.font) < 150)).toBe(true)
      expect(texts).toContain(messages['setlist.medleyTag'])
      expect(texts).toContain('#1')
      expect(texts).toContain('#2')
      expect(texts.some((text) => text.startsWith('setlist.'))).toBe(false)
      expect(tracks[0]?.number).toBe('09')
      expect(tracks[1]?.number).toBe('')
      expect(tracks[1]?.medleyTag).toBeNull()
      expect(layout.bands).toHaveLength(1)
      expect(layout.bands[0]!.bottom).toBeGreaterThan(layout.bands[0]!.top)
      const badge = layout.lines.find((line) => line.text === '#1')
      const title = layout.lines.find((line) => line.text === 'Song A')
      expect(badge?.y).toBe(title?.y)
    }
  })

  it('does not draw the first medley song remark/title text in the export', () => {
    const medleyRemark = 'メドレー：5th Anniversary ver.'
    const tracks = [
      setlistExportTrack({
        programmeNumber: '9',
        startsProgramme: true,
        medleyTag: '组曲',
        medleyGroup: true,
        part: 1,
        rotation: '',
        songs: [{ title: 'Song A', original: '', producers: 'Producer' }],
      }),
    ]
    const layout = layoutSetlistImage(share, 'Each show 2 songs', tracks, measure, 0, 100)
    const texts = layout.lines.map((line) => line.text)
    expect(texts).toContain('组曲')
    expect(texts).not.toContain(medleyRemark)
    expect(texts.some((text) => text.includes('5th Anniversary ver.'))).toBe(false)
  })

  it('tints consecutive medley groups without spanning non-medley rows', () => {
    const track = (
      programmeNumber: string,
      startsProgramme: boolean,
      medleyGroup: boolean,
      part: number | null,
      title: string,
    ) => setlistExportTrack({
      programmeNumber,
      startsProgramme,
      medleyTag: medleyGroup && startsProgramme ? '组曲' : null,
      medleyGroup,
      part,
      rotation: '',
      songs: [{ title, original: '', producers: '' }],
    })
    const layout = layoutSetlistImage(share, 'heading', [
      track('1', true, true, 1, 'A'),
      track('1', false, true, 2, 'B'),
      track('2', true, false, null, 'C'),
      track('3', true, true, 1, 'D'),
      track('3', false, true, 2, 'E'),
      track('4', true, false, null, 'F'),
    ], measure, 0, 100)
    expect(layout.bands).toHaveLength(2)
    expect(layout.bands[0]!.bottom).toBeLessThan(layout.bands[1]!.top)
    expect(layout.lines.filter((line) => line.text === '组曲')).toHaveLength(2)
    // Each tint band starts on its group's top divider and ends on the next divider.
    expect(layout.bands[0]!.top).toBe(layout.rules[0])
    expect(layout.bands[0]!.bottom).toBe(layout.rules[1])
    expect(layout.bands[1]!.top).toBe(layout.rules[2])
    expect(layout.bands[1]!.bottom).toBe(layout.rules[3])
  })
})
