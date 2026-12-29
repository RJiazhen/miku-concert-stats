import { createError, defineEventHandler, readBody, type H3Event } from 'h3'
import { parseChatRequest } from '../../shared/chat.ts'
import { buildChatPreviewReply, type ChatPreviewReply } from '../../shared/chat-preview.ts'
import { runChatWithTools } from '../utils/chat.ts'

/** Chinese error raised for invalid client payloads. */
const badRequest = (message: string) => {
  return createError({ statusCode: 400, statusMessage: 'Invalid chat request', message })
}

/** One complete reply the route assembles before it starts streaming. */
type ChatReply = ChatPreviewReply

/**
 * Delay between preview chunks, so local dev reads like a live token stream without
 * spending a minute revealing a long fixed setlist answer one character at a time.
 */
const PREVIEW_CHUNK_SIZE = 12
const PREVIEW_CHUNK_DELAY_MS = 12

/** Encodes one server-sent event frame carrying a JSON payload. */
const sseFrame = (payload: unknown): string => `data: ${JSON.stringify(payload)}\n\n`

/** Resolves after the given delay. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Streams one reply as `text/event-stream`: `delta` frames carry text, a final `done`
 * frame carries the actions, and `error` frames report a mid-stream failure.
 * `reveal` spreads the text over time so the local demo matches the live typing effect.
 */
const streamReply = (reply: ChatReply, reveal: boolean): Response => {
  const encoder = new TextEncoder()
  let cancelled = false

  const body = new ReadableStream<Uint8Array>({
    /** Writes every frame and, in `reveal` mode, paces the text out character by character. */
    start: async (controller) => {
      /** Enqueues one frame; returns false once the client has gone away. */
      const write = (payload: unknown): boolean => {
        if (cancelled) return false
        try {
          controller.enqueue(encoder.encode(sseFrame(payload)))
          return true
        } catch {
          cancelled = true
          return false
        }
      }

      if (reply.error !== undefined && reply.error !== '') {
        write({ type: 'error', message: reply.error })
        controller.close()
        return
      }

      if (reveal) {
        const characters = Array.from(reply.message)
        for (let index = 0; index < characters.length; index += PREVIEW_CHUNK_SIZE) {
          const chunk = characters.slice(index, index + PREVIEW_CHUNK_SIZE).join('')
          if (!write({ type: 'delta', text: chunk })) return
          await wait(PREVIEW_CHUNK_DELAY_MS)
        }
      } else if (!write({ type: 'delta', text: reply.message })) {
        return
      }

      if (!write({ type: 'done', message: reply.message, actions: reply.actions, model: reply.model })) return
      controller.close()
    },
    /** Stops the producer once the browser aborts the request. */
    cancel: () => {
      cancelled = true
    },
  })

  return new Response(body, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

/** Handles `POST /api/chat`: streams an answer with safe client navigation actions. */
const chatHandler = async (event: H3Event): Promise<Response> => {
  const body = await readBody(event)
  const parsed = parseChatRequest(body)
  if (!parsed.ok) throw badRequest(parsed.message)

  if (import.meta.dev && process.env.NUXT_CHAT_MODE !== 'live') {
    return streamReply(buildChatPreviewReply(parsed.value.messages), true)
  }

  const result = await runChatWithTools(event, parsed.value.messages)
  return streamReply({ message: result.message, actions: result.actions, model: result.model }, false)
}

export default defineEventHandler(chatHandler)
