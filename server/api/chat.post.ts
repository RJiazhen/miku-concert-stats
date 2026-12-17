import { createError, defineEventHandler, readBody, type H3Event } from 'h3'
import { parseChatRequest, type ChatAction, type ChatMessage } from '../../shared/chat.ts'
import { answerOverlap, parseOverlapQuestion } from '../../shared/chat-overlap.ts'
import { loadTimelineApi } from '../utils/api-timeline.ts'
import { runChatWithTools } from '../utils/chat.ts'

/** Chinese error raised for invalid client payloads. */
const badRequest = (message: string) => {
  return createError({ statusCode: 400, statusMessage: 'Invalid chat request', message })
}

/** One complete reply the route assembles before it starts streaming. */
type ChatReply = { message: string; actions: ChatAction[]; model: string }

/** Delay between preview characters, so local dev reads like a live token stream. */
const PREVIEW_CHAR_DELAY_MS = 20

/** Encodes one server-sent event frame carrying a JSON payload. */
const sseFrame = (payload: unknown): string => `data: ${JSON.stringify(payload)}\n\n`

/** Resolves after the given delay. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Builds the fixed demo reply used when local dev has no Workers AI binding. */
const previewReply = (messages: ChatMessage[]): ChatReply => {
  const prompt = messages.at(-1)?.content ?? ''
  const asksForTourPage = /魔法未来|魔法未來|マジカルミライ|마지컬 미라이|magical mirai/i.test(prompt)
    && /请|請|打开|開|開いて|열|please|open/i.test(prompt)

  if (asksForTourPage) {
    const message = /マジカルミライ/.test(prompt)
      ? 'マジカルミライ 2024 のツアーページを開きます。'
      : /마지컬 미라이/.test(prompt)
        ? '마지컬 미라이 2024 투어 페이지를 엽니다.'
        : /magical mirai/i.test(prompt)
          ? 'Opening the Magical Mirai 2024 tour page.'
          : /請|開啟|未來/.test(prompt)
            ? '正在打开魔法未来 2024 巡演页面。'
            : '正在打开魔法未来 2024 巡演页面。'
    return {
      message,
      actions: [{ type: 'navigate', path: '/tours/magical-mirai-2024' }],
      model: 'local-preview',
    }
  }

  return {
    message: [
      '### 本地演示回复',
      '',
      '我收到了你的问题。当前曲目统计请以对应资料页为准：',
      '',
      '- 按 **场次** 查看：[歌曲排行](/rank)',
      '- 按 **演出** 查看：[时间线](/timeline)',
      '- 想找某场演出的歌单：[系列](/series)',
      '',
      '> 本地开发环境未连接 Workers AI，这里只是 Markdown 格式预览。',
    ].join('\n'),
    actions: [],
    model: 'local-preview',
  }
}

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

      if (reveal) {
        for (const character of Array.from(reply.message)) {
          if (!write({ type: 'delta', text: character })) return
          await wait(PREVIEW_CHAR_DELAY_MS)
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

  // Resolve cross-city comparisons before the single-performance clarification loop.
  const last = parsed.value.messages.at(-1)
  const pair = last?.role === 'user' ? parseOverlapQuestion(last.content) : null
  if (pair) {
    const message = answerOverlap(pair, (await loadTimelineApi()).asset)
    if (message) return streamReply({ message, actions: [], model: 'catalog' }, false)
  }

  if (import.meta.dev && process.env.NUXT_CHAT_MODE !== 'live') {
    return streamReply(previewReply(parsed.value.messages), true)
  }

  const result = await runChatWithTools(event, parsed.value.messages)
  return streamReply({ message: result.message, actions: result.actions, model: result.model }, false)
}

export default defineEventHandler(chatHandler)
