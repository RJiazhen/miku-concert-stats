import { describe, expect, it } from 'vitest'
import { songVocalistSql, vocalistsOfSong } from '../scripts/vocadb/vocalists.ts'

describe('song vocalist collection', () => {
  it('keeps only the Vocalist credits, trimmed and deduplicated', () => {
    const vocalists = vocalistsOfSong({
      id: 680530,
      name: 'Hand in Hand',
      artistString: 'kz, Unknown producer(s) feat. various',
      artists: [
        { name: 'kz', categories: 'Producer', roles: 'Composer, Lyricist' },
        { name: 'Unknown producer(s)', categories: 'Producer', roles: 'VoiceManipulator' },
        { name: '初音ミク', categories: 'Vocalist', roles: 'Default' },
        { name: '初音ミク', categories: 'Vocalist', roles: 'Default' },
        { name: '鏡音レン', categories: 'Vocalist', roles: 'Default' },
        { name: 'MEIKO', categories: 'Producer, Vocalist', roles: 'Vocalist' },
        { name: '  ', categories: 'Vocalist', roles: 'Default' },
      ],
    })
    expect(vocalists).toEqual([
      { song_id: 680530, name: '初音ミク', role: 'lead' },
      { song_id: 680530, name: '鏡音レン', role: 'lead' },
      { song_id: 680530, name: 'MEIKO', role: 'lead' },
    ])
  })

  it('falls back to the nested artist name and returns nothing without a vocalist', () => {
    expect(vocalistsOfSong({
      id: 1,
      name: 'Song',
      artists: [{ categories: 'Vocalist', artist: { name: '巡音ルカ' } }],
    })).toEqual([{ song_id: 1, name: '巡音ルカ', role: 'lead' }])
    expect(vocalistsOfSong({ id: 2, name: 'Song', artists: [{ name: 'ryo', categories: 'Producer' }] })).toEqual([])
  })

  it('marks VocaDB support vocalists as harmony', () => {
    expect(vocalistsOfSong({
      id: 161199,
      name: 'テオ',
      artists: [
        { name: '初音ミク', categories: 'Vocalist', isSupport: false },
        { name: 'GUMI', categories: 'Vocalist', isSupport: true },
        { name: 'IA', categories: 'Vocalist', isSupport: true },
        { name: '鏡音リン', categories: 'Vocalist', isSupport: true },
      ],
    })).toEqual([
      { song_id: 161199, name: '初音ミク', role: 'lead' },
      { song_id: 161199, name: 'GUMI', role: 'harmony' },
      { song_id: 161199, name: 'IA', role: 'harmony' },
      { song_id: 161199, name: '鏡音リン', role: 'harmony' },
    ])
    expect(vocalistsOfSong({
      id: 1277,
      name: 'ヴェノマニア公の狂気',
      artists: [
        { name: '神威がくぽ', categories: 'Vocalist', isSupport: false },
        { name: 'GUMI', categories: 'Vocalist', isSupport: true },
        { name: 'KAITO', categories: 'Vocalist', isSupport: true },
      ],
    })).toEqual([
      { song_id: 1277, name: '神威がくぽ', role: 'lead' },
      { song_id: 1277, name: 'GUMI', role: 'harmony' },
      { song_id: 1277, name: 'KAITO', role: 'harmony' },
    ])
  })

  it('replaces the table whenever the increment is applied', () => {
    const sql = songVocalistSql([{ song_id: 680530, name: 'KAITO', role: 'lead' }], '2026-11-04T00:00:00.000Z')
    expect(sql).toContain('DELETE FROM song_vocalists;')
    expect(sql).toContain("INSERT INTO song_vocalists (song_id, name, role) VALUES\n(680530, 'KAITO', 'lead');")
    expect(songVocalistSql([], '2026-11-04T00:00:00.000Z')).not.toContain('INSERT')
  })
})
