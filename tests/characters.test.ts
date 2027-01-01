import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { applyCatalogSql } from '../scripts/build-catalog.ts'
import {
  assignCharacterItems,
  assignCharacters,
  parseCharacterConfig,
  vocalistCredits,
  vocalistNames,
} from '../shared/characters.ts'
import { buildNameCoverage, renderNameCoverage } from '../shared/name-coverage.ts'
import { loadCatalog } from '../shared/catalog.ts'
import { splitCharacterChipsWithCounter } from '../shared/character-chips.ts'
import type { SqlRow } from '../shared/types.ts'

const rules = parseCharacterConfig(JSON.parse(readFileSync(new URL('../data/characters.json', import.meta.url), 'utf8')) as unknown)

describe('character names', () => {
  it('merges voicebank variants and ignores producers before feat.', () => {
    expect(assignCharacters(rules, {
      artistString: 'sasakure.UK feat. 初音ミク Append (Unknown), 初音ミク V4X (Original), 初音ミク V4X (Dark)',
    }).characters).toEqual(['初音ミク'])
    expect(assignCharacters(rules, {
      artistString: 'DECO*27 feat. 鏡音リン V4X (Power), 鏡音レン Append (Power), MEIKO V3 (Power), KAITO V3 (Straight)',
    }).characters).toEqual(['鏡音リン', '鏡音レン', 'MEIKO', 'KAITO'])
    expect(assignCharacters(rules, { artistString: 'wowaka feat. 巡音ルカ V4X English (Straight)' }).characters).toEqual(['巡音ルカ'])
    expect(assignCharacters(rules, { artistString: 'producer feat. Hatsune Miku' }).characters).toEqual(['初音ミク'])
    expect(assignCharacters(rules, { artistString: 'Various artists' })).toEqual({ characters: [], unmatched: [] })
    expect(assignCharacters(rules, { artistString: 'halyosy feat. various' }).unmatched).toEqual(['various'])
  })

  it('prefers structured Vocalist credits over the artist string', () => {
    const artists = [
      { name: 'ryo', categories: 'Producer', roles: 'Default' },
      { name: '初音ミク V4X (Dark)', categories: 'Vocalist', artist: { name: '初音ミク' } },
    ]
    expect(vocalistNames(artists)).toEqual(['初音ミク V4X (Dark)'])
    expect(vocalistNames([{ name: 'ryo', categories: 'Producer' }])).toBeNull()
    expect(vocalistNames([
      { name: '神威がくぽ', categories: 'Vocalist', isSupport: false },
      { name: 'GUMI', categories: 'Vocalist', isSupport: true },
    ])).toEqual(['神威がくぽ'])
    expect(vocalistCredits([
      { name: '神威がくぽ', categories: 'Vocalist', isSupport: false },
      { name: 'GUMI', categories: 'Vocalist', isSupport: true },
    ])).toEqual([
      { name: '神威がくぽ', role: 'lead' },
      { name: 'GUMI', role: 'harmony' },
    ])
    expect(assignCharacterItems(rules, {
      vocalists: [
        { name: '初音ミク', role: 'lead' },
        { name: 'GUMI', role: 'harmony' },
        { name: '鏡音リン', role: 'harmony' },
      ],
    })).toEqual([
      { name: '初音ミク', role: 'lead' },
      { name: '鏡音リン', role: 'harmony' },
      { name: 'GUMI', role: 'harmony' },
    ])
    expect(assignCharacters(rules, {
      artistString: 'ryo feat. KAITO',
      artists,
    }).characters).toEqual(['初音ミク'])
    expect(assignCharacters(rules, {
      artistString: 'ryo feat. KAITO',
      artists: [{ name: 'ryo', categories: 'Producer' }],
    }).characters).toEqual(['KAITO'])
  })

  it('prefers collected vocalists over both credit sources', () => {
    expect(assignCharacters(rules, {
      vocalists: ['KAITO', 'MEIKO', '初音ミク', '巡音ルカ', '鏡音リン', '鏡音レン'],
      artistString: 'kz, Unknown producer(s) feat. various',
    }).characters).toEqual(['初音ミク', '鏡音リン', '鏡音レン', '巡音ルカ', 'MEIKO', 'KAITO'])
    expect(assignCharacters(rules, {
      vocalists: [],
      artistString: 'halyosy feat. various',
    }).unmatched).toEqual(['various'])
  })

  it('reserves the +N slot when desktop caps lead chips at seven', () => {
    const names = (count: number): string[] => Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index))
    expect(splitCharacterChipsWithCounter(names(6), 7)).toEqual({ visible: names(6), hidden: [] })
    expect(splitCharacterChipsWithCounter(names(7), 7)).toEqual({ visible: names(7), hidden: [] })
    expect(splitCharacterChipsWithCounter(names(8), 7)).toEqual({ visible: names(6), hidden: ['G', 'H'] })
    expect(splitCharacterChipsWithCounter(names(9), 7)).toEqual({ visible: names(6), hidden: ['G', 'H', 'I'] })
  })

  it('rejects a config entry that cannot match anything', () => {
    expect(() => parseCharacterConfig({ 初音ミク: {} })).toThrow(/no patterns/)
    expect(() => parseCharacterConfig({ 初音ミク: { patterns: ['['] } })).toThrow(/pattern failed/)
  })

  it('resolves folded casts for ranking filters and reports only missing credits', () => {
    const db = new Database(':memory:')
    try {
      applyCatalogSql(db)
      const catalog = loadCatalog({
        /** Reads the in-memory catalog built from committed SQL. */
        all: (sql: string) => db.prepare(sql).all() as SqlRow[],
      })
      const trio = ['初音ミク', '鏡音リン', '鏡音レン']
      const ensemble = [...trio, '巡音ルカ', 'MEIKO', 'KAITO', 'GUMI', '神威がくぽ']
      for (const [id, leads] of [
        [13724, ensemble], [22102, ensemble], [63660, ensemble],
        [563199, trio], [581632, trio], [586830, ['初音ミク', 'KAITO']],
      ] as const) {
        const song = catalog.songs.find((row) => row.id === id)
        const items = assignCharacterItems(rules, { vocalists: song?.vocalists, artistString: song?.artist_string })
        expect(items.filter((item) => item.role === 'lead').map((item) => item.name).sort(), String(id))
          .toEqual([...leads].sort())
        expect(items.filter((item) => item.role === 'harmony').map((item) => item.name))
          .toEqual(id === 563199 ? ['KAITO'] : [])
      }
      const coverage = buildNameCoverage({ catalog, characterRules: rules, zhTitles: {}, hantTitles: {}, songAliases: {} })
      expect(renderNameCoverage(coverage)).not.toMatch(/\bvarious\b/i)
      expect(coverage.unmatched.map((entry) => entry.token)).toEqual(expect.arrayContaining(['Mes', 'しぐれうい']))
      const dark = catalog.songs.find((song) => song.artist_string?.includes('初音ミク Append (Dark)'))
      expect(assignCharacters(rules, { artistString: dark?.artist_string }).characters).toContain('初音ミク')
    } finally {
      db.close()
    }
  })
})
