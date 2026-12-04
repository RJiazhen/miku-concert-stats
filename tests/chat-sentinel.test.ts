import { describe, expect, it } from 'vitest'
import { CHAT_UNANSWERABLE_ANSWER, isUnanswerableAnswer } from '../shared/chat-sentinel.ts'

describe('isUnanswerableAnswer', () => {
  it('recognizes only the bare sentinel', () => {
    expect(isUnanswerableAnswer(CHAT_UNANSWERABLE_ANSWER)).toBe(true)
    expect(isUnanswerableAnswer(' 0 ')).toBe(true)
  })

  it('keeps answers that merely contain a zero', () => {
    expect(isUnanswerableAnswer('0 次')).toBe(false)
    expect(isUnanswerableAnswer('- **场次**: 102\n- **演出**: 67')).toBe(false)
    expect(isUnanswerableAnswer('')).toBe(false)
  })
})
