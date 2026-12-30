import { describe, expect, it } from 'vitest'
import { decideMedley } from '../shared/medley.ts'
import {
  formatMedleyProgrammeNumber,
  generatedMedleyName,
  isGeneratedMedley,
  parseMedleyProgrammeNumber,
} from '../shared/medley-programme.ts'

describe('decideMedley', () => {
  it('keeps a non-mashup as the listed song', () => {
    expect(decideMedley({ songType: 'Original', listedSongId: 10, notes: null, webLinkUrls: [] })).toEqual({
      kind: 'single',
      songIds: [10],
    })
  })

  it('splits a mashup that cites two other VocaDB songs', () => {
    const decision = decideMedley({
      songType: 'Mashup',
      listedSongId: 99,
      notes: 'See https://vocadb.net/S/3 and https://vocadb.net/Song/Details/8',
      webLinkUrls: [],
    })
    expect(decision).toEqual({ kind: 'split', songIds: [3, 8] })
  })

  it('quarantines a mashup without two verifiable components', () => {
    const decision = decideMedley({
      songType: 'Mashup',
      listedSongId: 99,
      notes: 'medley',
      webLinkUrls: ['https://vocadb.net/S/99'],
    })
    expect(decision.kind).toBe('quarantine')
  })
})

describe('medley programme numbers', () => {
  it('reads the printed slot and the encore flag', () => {
    expect(parseMedleyProgrammeNumber('12')).toEqual({ number: 12, encore: false })
    expect(parseMedleyProgrammeNumber('E1')).toEqual({ number: 1, encore: true })
  })

  it('rejects any spelling but the canonical one', () => {
    expect(parseMedleyProgrammeNumber('e1')).toBeNull()
    expect(parseMedleyProgrammeNumber('E01')).toBeNull()
    expect(parseMedleyProgrammeNumber('0')).toBeNull()
    expect(parseMedleyProgrammeNumber('Encore')).toBeNull()
  })

  it('renders the canonical form back', () => {
    expect(formatMedleyProgrammeNumber({ number: 12, encore: false })).toBe('12')
    expect(formatMedleyProgrammeNumber({ number: 1, encore: true })).toBe('E1')
  })

  it('marks a generated name so pages do not print it as a title', () => {
    expect(generatedMedleyName('12')).toBe('メドレー 12')
    expect(isGeneratedMedley('generated')).toBe(true)
    expect(isGeneratedMedley(null)).toBe(false)
  })
})
