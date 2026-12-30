import { describe, expect, it } from 'vitest'
import { encoreNodeRows } from '../shared/performance-setlists.ts'
import { splitEncoreNote } from '../shared/setlist-encore.ts'

describe('splitEncoreNote', () => {
  it('reads the encore a note names and keeps the rest of the remark', () => {
    expect(splitEncoreNote('安可')).toEqual({ segment: 1, note: null })
    expect(splitEncoreNote('安可，首次披露')).toEqual({ segment: 1, note: '首次披露' })
    expect(splitEncoreNote('アンコール / 合唱団（コーラス）')).toEqual({ segment: 1, note: '合唱団（コーラス）' })
    expect(splitEncoreNote('Encore #2')).toEqual({ segment: 2, note: null })
  })

  it('names the second encore for the double markers', () => {
    expect(splitEncoreNote('双安可')).toEqual({ segment: 2, note: null })
    expect(splitEncoreNote('ダブルアンコール')).toEqual({ segment: 2, note: null })
    expect(splitEncoreNote('ダブルアンコール・神戸のみ')).toEqual({ segment: 2, note: '神戸のみ' })
  })

  it('keeps a note that names no encore', () => {
    expect(splitEncoreNote('歌唱未確認')).toEqual({ segment: null, note: '歌唱未確認' })
    expect(splitEncoreNote(null)).toEqual({ segment: null, note: null })
    expect(splitEncoreNote('  ')).toEqual({ segment: null, note: null })
  })

  it('does not read a marker that only appears inside a remark', () => {
    expect(splitEncoreNote('アンコール・メドレー')).toEqual({ segment: 1, note: 'メドレー' })
  })
})

describe('encoreNodeRows', () => {
  it('marks the first row of each encore segment', () => {
    expect(encoreNodeRows([0, 0, 1, 1, 0, 2])).toEqual([false, false, true, false, false, true])
  })

  it('marks nothing when the programme has no encore', () => {
    expect(encoreNodeRows([0, 0, 0])).toEqual([false, false, false])
  })
})
