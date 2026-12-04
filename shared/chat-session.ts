/** Key holding the persisted single-conversation transcript. */
export const CHAT_SESSION_STORAGE_KEY = 'miku-concert-stats-ai-chat'

/** Bumped whenever the stored shape changes, so older payloads are ignored. */
export const CHAT_SESSION_VERSION = 1

/** Anything cached for longer than a day is treated as a finished conversation. */
export const CHAT_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** One text part in the AI SDK-compatible message shape ChatMessages expects. */
export type ChatSessionPart = { type: 'text'; text: string }

/** One transcript row, mirrored in the cache so a reload can restore it. */
export type ChatSessionMessage = { id: string; role: 'user' | 'assistant'; parts: ChatSessionPart[] }

/** Shape written to localStorage. */
export type StoredChatSession = {
  version: number
  savedAt: number
  items: ChatSessionMessage[]
  draft: string
}

/** Narrows one stored row back into a transcript message, dropping interrupted answers. */
const parseStoredRow = (value: unknown): ChatSessionMessage | null => {
  if (typeof value !== 'object' || value === null) return null
  const row = value as { id?: unknown; role?: unknown; parts?: unknown }
  if (typeof row.id !== 'string') return null
  if (row.role !== 'user' && row.role !== 'assistant') return null
  if (!Array.isArray(row.parts)) return null
  const parts: ChatSessionPart[] = []
  for (const part of row.parts) {
    if (typeof part !== 'object' || part === null) continue
    const textPart = part as { type?: unknown; text?: unknown }
    if (textPart.type !== 'text' || typeof textPart.text !== 'string') continue
    parts.push({ type: 'text', text: textPart.text })
  }
  // An answer without text means the stream was cut off by a reload; keep the question.
  if (row.role === 'assistant' && parts.length === 0) return null
  return { id: row.id, role: row.role, parts }
}

/** Parses one raw localStorage payload, returning null when it is stale or malformed. */
export const parseStoredChatSession = (raw: string, now = Date.now()): StoredChatSession | null => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const value = parsed as { version?: unknown; savedAt?: unknown; items?: unknown; draft?: unknown }
  if (value.version !== CHAT_SESSION_VERSION) return null
  if (typeof value.savedAt !== 'number' || now - value.savedAt > CHAT_SESSION_MAX_AGE_MS) return null
  if (!Array.isArray(value.items)) return null
  const items: ChatSessionMessage[] = []
  for (const entry of value.items) {
    const row = parseStoredRow(entry)
    if (row !== null) items.push(row)
  }
  const draft = typeof value.draft === 'string' ? value.draft : ''
  return { version: CHAT_SESSION_VERSION, savedAt: value.savedAt, items, draft }
}

/** Serializes the current conversation for localStorage. */
export const serializeChatSession = (
  items: ChatSessionMessage[],
  draft: string,
  savedAt = Date.now(),
): string => {
  const payload: StoredChatSession = { version: CHAT_SESSION_VERSION, savedAt, items, draft }
  return JSON.stringify(payload)
}
