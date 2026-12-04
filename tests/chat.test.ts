import { describe, expect, it } from 'vitest'
import { CHAT_MAX_MESSAGE_CHARS, CHAT_MAX_MESSAGES, normalizeNavigationPath, parseChatRequest } from '../shared/chat.ts'

/** Builds a minimal valid chat payload and lets tests override fields. */
const validRequest = () => ({
  messages: [{ role: 'user', content: '打开魔法未来 2024 页面' }],
})

/** Asserts the parser rejected input and returns the localized reason. */
const rejection = (raw: unknown): string => {
  const result = parseChatRequest(raw)
  if (result.ok) throw new Error('expected request to be rejected')
  return result.message
}

describe('parseChatRequest', () => {
  it('rejects non-object payloads', () => {
    for (const value of [null, undefined, 'text', 3, []]) {
      expect(rejection(value)).toBe('请求内容不是有效的对话数据')
    }
  })

  it('enforces non-empty bounded message arrays', () => {
    expect(rejection({ messages: [] })).toBe('请至少发送一条消息')
    expect(
      rejection({
        messages: Array.from({ length: CHAT_MAX_MESSAGES + 1 }, () => ({ role: 'user', content: 'x' })),
      }),
    ).toBe(`对话消息最多 ${CHAT_MAX_MESSAGES} 条`)
  })

  it('validates role and content shape', () => {
    expect(rejection({ messages: [{ role: 'system', content: 'x' }] })).toBe(
      `每条消息必须是 user/assistant 且不超过 ${CHAT_MAX_MESSAGE_CHARS} 个字符`,
    )
    expect(rejection({ messages: [{ role: 'user', content: '' }] })).toBe(
      `每条消息必须是 user/assistant 且不超过 ${CHAT_MAX_MESSAGE_CHARS} 个字符`,
    )
  })

  it('trims content and accepts mixed roles', () => {
    const parsed = parseChatRequest({
      messages: [
        { role: 'user', content: '  你好  ' },
        { role: 'assistant', content: '  好的  ' },
      ],
    })
    if (!parsed.ok) throw new Error(parsed.message)
    expect(parsed.value.messages[0]).toEqual({ role: 'user', content: '你好' })
    expect(parsed.value.messages[1]).toEqual({ role: 'assistant', content: '好的' })
  })

  it('accepts a standard valid request', () => {
    const parsed = parseChatRequest(validRequest())
    expect(parsed.ok).toBe(true)
  })
})

describe('normalizeNavigationPath', () => {
  it('allows approved in-site destinations', () => {
    expect(normalizeNavigationPath('/')).toBe('/')
    expect(normalizeNavigationPath('/tours/magical-mirai-2024#p-7215')).toBe('/tours/magical-mirai-2024#p-7215')
    expect(normalizeNavigationPath('/rank?mode=event')).toBe('/rank?mode=event')
    expect(normalizeNavigationPath('/songs/1322')).toBe('/songs/1322')
  })

  it('rejects unsafe or out-of-scope paths', () => {
    expect(normalizeNavigationPath('https://example.com')).toBeNull()
    expect(normalizeNavigationPath('//example.com')).toBeNull()
    expect(normalizeNavigationPath('/admin/feedback')).toBeNull()
    expect(normalizeNavigationPath('/api/v1/search?q=Melt')).toBeNull()
    expect(normalizeNavigationPath('/not-supported')).toBeNull()
  })
})
