/** Largest number of user turns one conversation keeps (one question plus its reply). */
export const CHAT_MAX_ROUNDS = 39

/** Largest number of chat messages one request may send: both sides of every kept turn. */
export const CHAT_MAX_MESSAGES = CHAT_MAX_ROUNDS * 2

/** Largest number of characters accepted in one chat message. */
export const CHAT_MAX_MESSAGE_CHARS = 4000

/** One role the chat API accepts from the browser. */
export type ChatRole = 'user' | 'assistant'

/** One chat message exchanged between the browser and the Worker. */
export type ChatMessage = { role: ChatRole; content: string }

/** One client-side action the assistant asks the browser to execute. */
export type ChatAction = { type: 'navigate'; path: string }

/** Payload accepted by `POST /api/chat`. */
export type ChatRequest = { messages: ChatMessage[] }

/** Successful response body of `POST /api/chat`. */
export type ChatResponse = { ok: true; message: string; actions: ChatAction[]; model: string }

/** Validation result used by payload and tool argument parsers. */
type Validation<T> = { ok: true; value: T } | { ok: false; message: string }

/** Returns true when the value is a plain JSON object map. */
const isRecord = (value: unknown): value is Record<string, unknown> => {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Normalizes and bounds one chat message, returning `null` when it is invalid. */
const parseMessage = (value: unknown): ChatMessage | null => {
  if (!isRecord(value)) return null
  if (value.role !== 'user' && value.role !== 'assistant') return null
  if (typeof value.content !== 'string') return null
  const content = value.content.trim()
  if (content === '' || content.length > CHAT_MAX_MESSAGE_CHARS) return null
  return { role: value.role, content }
}

/** Parses and validates a browser chat payload. */
export const parseChatRequest = (raw: unknown): Validation<ChatRequest> => {
  if (!isRecord(raw) || !Array.isArray(raw.messages)) {
    return { ok: false, message: '请求内容不是有效的对话数据' }
  }
  if (raw.messages.length === 0) {
    return { ok: false, message: '请至少发送一条消息' }
  }
  if (raw.messages.length > CHAT_MAX_MESSAGES) {
    return { ok: false, message: `对话消息最多 ${CHAT_MAX_MESSAGES} 条` }
  }
  const messages: ChatMessage[] = []
  for (const item of raw.messages) {
    const parsed = parseMessage(item)
    if (parsed === null) {
      return { ok: false, message: `每条消息必须是 user/assistant 且不超过 ${CHAT_MAX_MESSAGE_CHARS} 个字符` }
    }
    messages.push(parsed)
  }
  return { ok: true, value: { messages } }
}

/** Returns true when the path is an allowed in-site navigation destination. */
const isAllowedPathname = (pathname: string): boolean => {
  if (pathname === '/' || pathname === '/rank' || pathname === '/timeline' || pathname === '/cities' || pathname === '/series') {
    return true
  }
  if (/^\/series\/[a-z0-9-]+$/i.test(pathname)) return true
  if (/^\/tours\/[a-z0-9-]+$/i.test(pathname)) return true
  if (/^\/songs\/\d+$/.test(pathname)) return true
  if (/^\/producers\/[a-z0-9-]+$/i.test(pathname)) return true
  return false
}

/** Normalizes one user-provided in-site path and rejects unsafe targets. */
export const normalizeNavigationPath = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (text === '' || !text.startsWith('/') || text.startsWith('//')) return null
  let parsed: URL
  try {
    parsed = new URL(text, 'https://miku-concert-stats.rjiazhen.top')
  } catch {
    return null
  }
  if (parsed.origin !== 'https://miku-concert-stats.rjiazhen.top') return null
  if (parsed.pathname.startsWith('/admin') || parsed.pathname.startsWith('/api')) return null
  if (!isAllowedPathname(parsed.pathname)) return null
  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}
