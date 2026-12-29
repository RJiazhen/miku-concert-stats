import { computed } from 'vue'
import { navigateTo, useState } from '#imports'
import { useLocale } from './useLocale.ts'
import { CHAT_MAX_ROUNDS, type ChatAction, type ChatMessage } from '~~/shared/chat.ts'
import { randomId } from '~~/shared/random-id.ts'
import {
  CHAT_SESSION_STORAGE_KEY,
  parseStoredChatSession,
  serializeChatSession,
  type ChatSessionMessage,
} from '~~/shared/chat-session.ts'

/** Chat entry kept in the shared transcript (same shape as the cached rows). */
export type ChatUiMessage = ChatSessionMessage

/** Chat lifecycle state shared by the transcript, composer, and submit button. */
export type ChatStatus = 'ready' | 'streaming' | 'error'

/** One server-sent event carried by `POST /api/chat`. */
type ChatStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; message: string; actions: ChatAction[] }
  | { type: 'error'; message: string }

/**
 * Last in-flight request. Module scope (client only) so a layout swap keeps the
 * stream alive instead of aborting the answer the visitor just asked for.
 */
let activeController: AbortController | null = null

/** Pending debounced write to localStorage. */
let persistTimer: ReturnType<typeof setTimeout> | undefined

/** Conversation snapshot the pending write serializes; refreshed by every schedule call. */
let persistSnapshot: { items: ChatUiMessage[]; draft: string } | null = null

/** Whether the persisted conversation was already read during this page load. */
let sessionRestored = false

/** Writes the pending snapshot, ignoring private-mode and quota failures. */
const flushStoredSession = (): void => {
  if (!import.meta.client || persistSnapshot === null) return
  try {
    if (persistSnapshot.items.length === 0 && persistSnapshot.draft === '') {
      localStorage.removeItem(CHAT_SESSION_STORAGE_KEY)
      return
    }
    localStorage.setItem(
      CHAT_SESSION_STORAGE_KEY,
      serializeChatSession(persistSnapshot.items, persistSnapshot.draft),
    )
  } catch {
    // Storage is unavailable or full: the conversation stays in memory for this page.
  }
}

/** Debounces a localStorage write so streamed deltas do not thrash storage. */
const schedulePersist = (items: ChatUiMessage[], draft: string): void => {
  if (!import.meta.client) return
  persistSnapshot = { items, draft }
  if (persistTimer !== undefined) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = undefined
    flushStoredSession()
  }, 300)
}

/** Removes the cached conversation, e.g. after the visitor clears the chat. */
const dropStoredSession = (): void => {
  persistSnapshot = null
  if (persistTimer !== undefined) {
    clearTimeout(persistTimer)
    persistTimer = undefined
  }
  if (!import.meta.client) return
  try {
    localStorage.removeItem(CHAT_SESSION_STORAGE_KEY)
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}

/** Narrows one streamed action to a client navigation request. */
const isChatAction = (value: unknown): value is ChatAction => {
  if (typeof value !== 'object' || value === null) return false
  const action = value as { type?: unknown; path?: unknown }
  return action.type === 'navigate' && typeof action.path === 'string'
}

/** Parses one SSE frame into a chat stream event, skipping comments and keep-alives. */
const parseStreamFrame = (frame: string): ChatStreamEvent | null => {
  const line = frame.split('\n').find((entry) => entry.startsWith('data:'))
  if (line === undefined) return null
  const raw = line.slice(5).trim()
  if (raw === '') return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const payload = value as { type?: unknown; text?: unknown; message?: unknown; actions?: unknown }
  if (payload.type === 'delta' && typeof payload.text === 'string') {
    return { type: 'delta', text: payload.text }
  }
  if (payload.type === 'done' && typeof payload.message === 'string') {
    const actions = Array.isArray(payload.actions) ? payload.actions.filter(isChatAction) : []
    return { type: 'done', message: payload.message, actions }
  }
  if (payload.type === 'error' && typeof payload.message === 'string') {
    return { type: 'error', message: payload.message }
  }
  return null
}

/** Splits the buffered SSE text into complete frames plus the trailing partial frame. */
const takeFrames = (buffer: string): { frames: string[]; rest: string } => {
  const frames: string[] = []
  let rest = buffer
  let boundary = rest.indexOf('\n\n')
  while (boundary !== -1) {
    frames.push(rest.slice(0, boundary))
    rest = rest.slice(boundary + 2)
    boundary = rest.indexOf('\n\n')
  }
  return { frames, rest }
}

/**
 * Shared AI chat session: transcript, status, draft, and the streaming request.
 * State lives in `useState`, so navigating to another page (and swapping layouts)
 * keeps the conversation instead of remounting an empty panel.
 */
export const useAiChatSession = () => {
  const { t } = useLocale()

  /** Messages currently shown in the transcript. */
  const items = useState<ChatUiMessage[]>('ai-chat-items', () => [])

  /** Lifecycle state driving the indicator, composer, and submit button. */
  const status = useState<ChatStatus>('ai-chat-status', () => 'ready')

  /** Human hint shown when the last request failed. */
  const errorMessage = useState<string>('ai-chat-error', () => '')

  /** Composer text, kept here so it survives a layout swap while typing. */
  const draft = useState<string>('ai-chat-draft', () => '')

  /** Whether the transcript already has at least one message. */
  const hasMessages = computed(() => items.value.length > 0)

  /** Whether a request is currently streaming. */
  const isStreaming = computed(() => status.value === 'streaming')

  /** How many user turns the current conversation already used. */
  const roundsUsed = computed(() => items.value.filter((item) => item.role === 'user').length)

  /** Turns still available before the conversation cap. */
  const roundsLeft = computed(() => Math.max(CHAT_MAX_ROUNDS - roundsUsed.value, 0))

  /** Whether the conversation reached the per-conversation turn limit. */
  const roundLimitReached = computed(() => roundsLeft.value === 0)

  /** The API error as an Error so ChatPrompt can disable the composer and offer reload. */
  const promptError = computed(() => (errorMessage.value === '' ? undefined : new Error(errorMessage.value)))

  /** Creates one deterministic message row with a single text part. */
  const messageRow = (role: 'user' | 'assistant', content: string): ChatUiMessage => {
    return { id: randomId(), role, parts: content === '' ? [] : [{ type: 'text', text: content }] }
  }

  /** Flattens the transcript into the payload `/api/chat` accepts, dropping empty rows. */
  const toApiMessages = (): ChatMessage[] => {
    const rows: ChatMessage[] = []
    for (const item of items.value) {
      const content = item.parts.map((part) => part.text).join('')
      if (content === '') continue
      rows.push({ role: item.role, content })
    }
    return rows
  }

  /** Finds the transcript row by id so streamed text updates through the reactive array. */
  const findRow = (rowId: string): ChatUiMessage | undefined => {
    return items.value.find((item) => item.id === rowId)
  }

  /** Appends one streamed delta to the pending assistant row. */
  const appendReplyText = (rowId: string, text: string): void => {
    const row = findRow(rowId)
    if (row === undefined) return
    const first = row.parts[0]
    if (first === undefined) {
      row.parts.push({ type: 'text', text })
      schedulePersist(items.value, draft.value)
      return
    }
    first.text += text
    schedulePersist(items.value, draft.value)
  }

  /** Replaces the pending reply with the authoritative text from the `done` frame. */
  const setReplyText = (rowId: string, text: string): void => {
    const row = findRow(rowId)
    if (row === undefined) return
    const first = row.parts[0]
    if (first === undefined) {
      row.parts.push({ type: 'text', text })
      schedulePersist(items.value, draft.value)
      return
    }
    first.text = text
    schedulePersist(items.value, draft.value)
  }

  /** Drops a reply row that never received any text, keeping partial answers on stop. */
  const dropEmptyReply = (rowId: string): void => {
    const index = items.value.findIndex((item) => item.id === rowId)
    if (index === -1) return
    const row = items.value[index]
    const text = row?.parts.map((part) => part.text).join('') ?? ''
    if (text === '') items.value.splice(index, 1)
    schedulePersist(items.value, draft.value)
  }

  /** Reads an h3 error payload and returns a human hint. */
  const messageFromError = (error: unknown): string => {
    if (error instanceof Error && error.message.trim() !== '') return error.message
    return t('chat.failed')
  }

  /** Reads a failed response body as a human hint. */
  const errorTextFrom = async (response: Response): Promise<string> => {
    try {
      const payload = (await response.json()) as { message?: unknown; statusMessage?: unknown }
      if (typeof payload.message === 'string' && payload.message.trim() !== '') return payload.message
      if (typeof payload.statusMessage === 'string' && payload.statusMessage.trim() !== '') {
        return payload.statusMessage
      }
    } catch {
      // Fall through to the generic hint when the body is not JSON.
    }
    return t('chat.failed')
  }

  /** Applies validated assistant actions one by one on the client. */
  const applyActions = async (actions: ChatAction[]): Promise<void> => {
    for (const action of actions) {
      if (action.type !== 'navigate') continue
      await navigateTo(action.path)
    }
  }

  /** Reads the SSE body, forwarding deltas and returning the final reply. */
  const readReplyStream = async (
    body: ReadableStream<Uint8Array> | null,
    rowId: string,
  ): Promise<{ message: string; actions: ChatAction[] }> => {
    if (body === null) throw new Error(t('chat.failed'))
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let failure = ''
    let reply: { message: string; actions: ChatAction[] } | null = null

    /** Applies every complete frame in the buffer, keeping any trailing partial frame. */
    const consume = (): void => {
      const { frames, rest } = takeFrames(buffer)
      buffer = rest
      for (const frame of frames) {
        const event = parseStreamFrame(frame)
        if (event === null) continue
        if (event.type === 'delta') appendReplyText(rowId, event.text)
        if (event.type === 'done') reply = { message: event.message, actions: event.actions }
        if (event.type === 'error') failure = event.message
      }
    }

    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      consume()
    }
    buffer += decoder.decode()
    consume()

    if (failure !== '') throw new Error(failure)
    const done = reply as { message: string; actions: ChatAction[] } | null
    if (done === null) throw new Error(t('chat.failed'))
    return done
  }

  /** Streams one `/api/chat` turn and appends the assistant reply as it arrives. */
  const requestReply = async (): Promise<void> => {
    const messages = toApiMessages()
    if (messages.length === 0) return

    errorMessage.value = ''
    const controller = new AbortController()
    activeController = controller
    const rowId = randomId()
    items.value.push({ id: rowId, role: 'assistant', parts: [] })
    status.value = 'streaming'

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({ messages }),
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(await errorTextFrom(response))
      const reply = await readReplyStream(response.body, rowId)
      setReplyText(rowId, reply.message)
      status.value = 'ready'
      // Navigation happens last so the transcript settles before the layout swaps.
      await applyActions(reply.actions)
    } catch (error) {
      dropEmptyReply(rowId)
      if (controller.signal.aborted) {
        if (activeController === controller) status.value = 'ready'
        return
      }
      errorMessage.value = messageFromError(error)
      status.value = 'error'
    } finally {
      if (activeController === controller) activeController = null
    }
  }

  /** Sends one chat turn using either the draft or an explicit prompt string. */
  const sendText = async (raw: string): Promise<void> => {
    if (isStreaming.value || roundLimitReached.value) return
    const text = raw.trim()
    if (text === '') return

    errorMessage.value = ''
    items.value.push(messageRow('user', text))
    draft.value = ''
    schedulePersist(items.value, draft.value)
    await requestReply()
  }

  /** Sends the current draft from the composer. */
  const send = async (): Promise<void> => {
    await sendText(draft.value)
  }

  /** Cancels the in-flight stream; partial text stays in the transcript. */
  const stop = (): void => {
    activeController?.abort()
  }

  /** Retries the last user turn after a failed request. */
  const retry = async (): Promise<void> => {
    if (status.value !== 'error') return
    const last = items.value.at(-1)
    if (last !== undefined && last.role === 'assistant') items.value.pop()
    schedulePersist(items.value, draft.value)
    await requestReply()
  }

  /** Clears the transcript, draft, and any error, aborting an in-flight reply. */
  const clearChat = (): void => {
    activeController?.abort()
    items.value = []
    draft.value = ''
    errorMessage.value = ''
    status.value = 'ready'
    dropStoredSession()
  }

  /** Reads the cached conversation once per page load, so a refresh keeps the transcript. */
  const restore = (): void => {
    if (!import.meta.client || sessionRestored) return
    sessionRestored = true
    if (items.value.length > 0) return
    let raw: string | null = null
    try {
      raw = localStorage.getItem(CHAT_SESSION_STORAGE_KEY)
    } catch {
      return
    }
    if (raw === null) return
    const stored = parseStoredChatSession(raw)
    if (stored === null) return
    items.value = stored.items
    draft.value = stored.draft
  }

  return {
    items,
    status,
    errorMessage,
    draft,
    hasMessages,
    isStreaming,
    roundsLeft,
    roundLimitReached,
    promptError,
    send,
    sendText,
    stop,
    retry,
    clearChat,
    restore,
  }
}
