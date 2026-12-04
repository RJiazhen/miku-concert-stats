import { describe, expect, it } from 'vitest'
import {
  CHAT_SESSION_MAX_AGE_MS,
  CHAT_SESSION_VERSION,
  parseStoredChatSession,
  serializeChatSession,
  type ChatSessionMessage,
} from '../shared/chat-session.ts'

/** Builds a two-row conversation for round-trip checks. */
const conversation = (): ChatSessionMessage[] => [
  { id: 'u1', role: 'user', parts: [{ type: 'text', text: '融化演了多少次？' }] },
  { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: '### 回答\n\n- **24** 次' }] },
]

describe('parseStoredChatSession', () => {
  it('round-trips a conversation and its draft', () => {
    const raw = serializeChatSession(conversation(), '草稿', 1_000)
    const stored = parseStoredChatSession(raw, 2_000)
    expect(stored?.items).toEqual(conversation())
    expect(stored?.draft).toBe('草稿')
    expect(stored?.version).toBe(CHAT_SESSION_VERSION)
  })

  it('rejects unknown versions, expired payloads, and malformed JSON', () => {
    const raw = serializeChatSession(conversation(), '', 1_000)
    expect(parseStoredChatSession('not json', 2_000)).toBeNull()
    expect(parseStoredChatSession(JSON.stringify({ version: 99, savedAt: 1_000, items: [] }), 2_000)).toBeNull()
    expect(parseStoredChatSession(raw, 1_000 + CHAT_SESSION_MAX_AGE_MS + 1)).toBeNull()
  })

  it('drops rows with an unknown role or an interrupted answer', () => {
    const raw = JSON.stringify({
      version: CHAT_SESSION_VERSION,
      savedAt: 1_000,
      draft: '',
      items: [
        { id: 'u1', role: 'user', parts: [{ type: 'text', text: '问题' }] },
        { id: 'a1', role: 'assistant', parts: [] },
        { id: 'x1', role: 'system', parts: [{ type: 'text', text: '系统' }] },
      ],
    })
    const stored = parseStoredChatSession(raw, 2_000)
    expect(stored?.items.map((item) => item.id)).toEqual(['u1'])
  })

  it('keeps only text parts and ignores non-string drafts', () => {
    const raw = JSON.stringify({
      version: CHAT_SESSION_VERSION,
      savedAt: 1_000,
      draft: 42,
      items: [{ id: 'u1', role: 'user', parts: [{ type: 'file', text: 'x' }, { type: 'text', text: '保留' }] }],
    })
    const stored = parseStoredChatSession(raw, 2_000)
    expect(stored?.items[0]?.parts).toEqual([{ type: 'text', text: '保留' }])
    expect(stored?.draft).toBe('')
  })
})
