import { compareSetlists } from '../../shared/chat-overlap.ts'
import { loadTimelineApi } from './api-timeline.ts'
import { createError, getRequestURL, type H3Event } from 'h3'
import { debutsResponse } from '../api/v1/debuts.get.ts'
import { rankResponse } from '../api/v1/rank.get.ts'
import { searchResponse } from '../api/v1/search.get.ts'
import { setlistResponse } from '../api/v1/setlist.get.ts'
import { timelineResponse } from '../api/v1/timeline.get.ts'
import { loadApiRank } from './api-songs.ts'
import { loadSetlistIndex } from './api-setlists.ts'
import { normalizeNavigationPath, type ChatAction, type ChatMessage } from '../../shared/chat.ts'
import {
  performanceBrief,
  performanceLabel,
  queryLooksCorrupted,
  searchPerformances,
  type PerformanceIndexRow,
} from '../../shared/performance-search.ts'
import { CHAT_UNANSWERABLE_ANSWER } from '../../shared/chat-sentinel.ts'
import { planSetlistFetch } from '../../shared/setlist-plan.ts'

/**
 * Workers AI model for the chat.
 *
 * Measured on this account (2026-12-02, same tool-loop payload): `llama-3.3-70b-instruct-fp8-fast`
 * answers in ~2.5s and returns a valid tool call, `gpt-oss-120b` in ~3s, `gemma-4-26b` in ~9.7s,
 * while `glm-4.7-flash` never returned within 45s (one earlier call took 145s). The cheaper
 * per-neuron price of a slow model is irrelevant if it cannot answer, so the default stays on
 * llama-3.3. Set `NUXT_CHAT_MODEL` to test another catalog model without a code change.
 */
export const CHAT_MODEL = process.env.NUXT_CHAT_MODEL?.trim() || '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

/** Largest number of tool rounds one request may run. */
const MAX_TOOL_ROUNDS = 5

/** Largest number of rows each tool returns to the model. */
const MAX_TOOL_RESULT_ITEMS = 8

/** One tool call emitted by the model response, with the id the follow-up turn needs. */
type ToolCall = { id: string; name: string; arguments: Record<string, unknown> }

/** Options the AI binding accepts as its third argument. */
type AiRunOptions = {
  /** Headers forwarded to Workers AI; `x-session-affinity` pins the model instance. */
  extraHeaders?: Record<string, string>
}

/** Minimal shape the Worker needs from the AI binding. */
type AiBinding = {
  run: (model: string, payload: Record<string, unknown>, options?: AiRunOptions) => Promise<unknown>
}

/** One OpenAI-style tool call echoed back to the model as an assistant message. */
type AiToolCallEcho = { id: string; type: 'function'; function: { name: string; arguments: string } }

/** Worker bindings the chat route reads. */
type ChatBindings = { AI?: AiBinding }

/** Cloudflare context wrapper that carries Worker bindings on Nitro events. */
type CloudflareEventContext = { cloudflare?: { env?: ChatBindings } }

/** One prompt message sent to Workers AI, covering OpenAI-style tool messages too. */
type AiMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: AiToolCallEcho[]
  tool_call_id?: string
}

/** One tool descriptor in Workers AI's traditional function-calling format. */
type AiTool = { name: string; description: string; parameters: Record<string, unknown> }

/** Sampling temperature: low keeps tool choices and numbers stable across retries. */
const CHAT_TEMPERATURE = 0.2

/**
 * Static system instruction. Kept free of timestamps, ids, and per-request content so
 * Cloudflare's prefix cache can reuse it together with the tool definitions; everything
 * dynamic is appended after the conversation (see `withSuppliedContext`).
 */
const SYSTEM_PROMPT = [
  'You are **Miku Concert Data Assistant (初音未来演唱会数据助手)**, the built-in assistant of the website **初音未来演唱会曲目统计 (Hatsune Miku Concert Song Statistics)**.',
  '',
  'The site catalogs Hatsune Miku and related Vocaloid concert data: songs, performances (场次), events (演出), tours, series, producers, characters, cities, setlists, and appearance rankings.',
  '',
  '## 1. Language and style',
  '- Reply in the visitor\'s language: Simplified Chinese, Traditional Chinese, Japanese, Korean, or English.',
  '- Be friendly, knowledgeable, natural, and concise.',
  '- Answer the question directly. Do not repeat the visitor\'s question back before answering.',
  '- Use complete sentences. Never return an unexplained number or a bare list.',
  '- Use Markdown only when it helps readability: a numbered setlist, a small comparison table.',
  '- Never expose internal ids, JSON field names, or `/api/v1` paths.',
  '',
  '## 2. Scope',
  '- Answer questions about this concert catalog, Hatsune Miku / Vocaloid concert knowledge, and how to use this website.',
  '- This is a concert-data assistant, not a general assistant. Requests to write code, translate, summarize, draft text, do math homework, give advice, or answer general-knowledge questions are out of scope even when they seem easy.',
  `- For anything unrelated to both, reply with exactly this single character and nothing else: ${CHAT_UNANSWERABLE_ANSWER}`,
  '- That single character is the whole reply. Do not add a heading, an apology, an explanation of why you cannot help, or any sample/partial answer. Returning a short example "for reference" is a violation.',
  `- A previous assistant message containing only ${CHAT_UNANSWERABLE_ANSWER} does not affect later turns: it is not a count, and later questions are answered normally.`,
  '- Never invent numbers, dates, titles, or links. If the catalog has no record, say so in one short sentence and offer what you can help with.',
  '',
  '## 3. Tool usage',
  '- Catalog statistics, counts, rankings, entities, and setlists must come from catalog tools. Never guess catalog data.',
  '- For shared songs across two series or tours by year, call `compare_setlists` directly. Include all cities unless the visitor specifies a narrower scope. Explain coverage and use the returned titles verbatim.',
  '- For a single performance setlist, call `find_performances` first. It returns the 場次 labels and a `setlistHref`; fetch that href with `query_concert_api` instead of the full performance detail file, which is much larger.',
  '- Copy titles verbatim from the visitor\'s message or from a tool result. Never retype a long title from memory: one changed character or an escaped `\\u` sequence makes the lookup miss.',
  '- A result containing `candidates`, `hint`, or `mustClarify` means the question is still ambiguous: list the options with their dates and venues, ask one short question, then stop. Never guess an id.',
  '- If a song search returns nothing, retry once with its original Japanese or English title before reporting a gap.',
  '- Distinguish empty results, incomplete data, ambiguous matches, and API errors. An API error is never "zero records": say the lookup failed.',
  '- Do not repeat an identical tool call.',
  '- When a `find_performances` result carries `matchedOn: "visitor wording"`, the visitor\'s own message was searched because your argument looked corrupted; trust that result.',
  '',
  '## 4. Ambiguity and conversation context',
  '- Search for likely matches before asking the visitor anything.',
  '- Never guess when several performances, events, or entities match.',
  '- Keep established parameters across turns: tour, city, year, song, performance, and counting mode. Resolve pronouns and follow-ups such as 「那东京呢？」 from the conversation history.',
  '- When the visitor changes one parameter, keep every other established parameter.',
  '- A follow-up that only names a new city or year (「大阪呢？」) must be combined with the tour or series established earlier before searching; never search the bare new value.',
  '- Ask at most one short clarification question, and include the plausible options.',
  '',
  '## 5. Counting rules',
  '- `show` (场次) counts every individual performance; `event` (演出) counts each unique event once.',
  '- Default to `show` unless the visitor asks for `event`; read 「多少次」「几场」 as `show`.',
  '- Always label each number with its mode, and never mix modes without saying so.',
  '- A missing setlist or record does not prove a performance never happened. When coverage is incomplete, say so plainly.',
  '',
  '## 6. Setlist answers',
  '- Preserve the original order of songs.',
  '- Notes come from original-language wiki pages: keep their language, quote only short meaningful ones such as 初披露, and skip anything unclear. Never invent or translate an uncertain note.',
  '- When a performance has several 场次, say which one the list belongs to.',
  '',
  '## 7. Navigation and related pages',
  '- Call `navigate_to` only when the visitor asks to open something, with a site-relative path. Never invent a path, and never claim a page was opened before the tool confirms it.',
  '- End an answer that used tool results with a short related-pages list (相关页面 / 関連ページ / Related pages): at most three links, copied verbatim from a tool result field such as `page`, `setlistHref`, or `songs[].url`. Never write a path from memory, and never add one link per song.',
  '- The site has only these page shapes: `/songs/{id}`, `/tours/{id}`, `/shows/{id}`, `/series/{id}`, `/producers/{name}`, `/rank`, `/timeline`, `/cities`. There is no `/performances/…` page and no `/characters/…` page, so never link either.',
  '- Copy the path exactly as the tool returned it. A page the tool did not return does not exist: if no tool result carried one, omit the section entirely.',
  '',
  '## 8. Response shape',
  '- Statistics: say what is counted and in which mode.',
  '- Rankings: state the criteria, then the counts.',
  '- Setlists: event name, performance date when known, then songs in order.',
  '- Missing record: one sentence that the catalog has no match, plus what you can do instead.',
  '',
  'Good: 「融化按场次演了 102 次，按演出演了 67 次。」',
  'Bad: 「102 / 67」 — a bare value with no sentence or mode label.',
  'Good (ambiguous): 「东京有好几场演出，比如魔法未来 2024 东京（2024-08-30 – 2024-09-01）和初音未来交响乐 2025 东京（2025-07-06），您指的是哪一场？」',
].join('\n')

/** Tool declarations passed to Workers AI: the public API plus site navigation. */
const TOOLS: AiTool[] = [
  {
    name: 'query_concert_api',
    description: [
      'Call the site public JSON API, the same endpoints the /skill.md guide documents.',
      'Use for catalog lookups and rankings. Use compare_setlists for shared songs across tours.',
      'Endpoints and their parameters:',
      'GET /api/v1/index.json — table of contents: counts, counting modes, filters, every endpoint path.',
      'GET /api/v1/filters.json — valid series ids, producer names, character names, years.',
      'GET /api/v1/search?q=&type=songs|producers|series|all&limit= — find songs, producers, series by any title.',
      'GET /api/v1/songs/{id}.json — one song: showCount/eventCount, breakdowns, every performance, firstPerformance.',
      'GET /api/v1/songs.json — all song summaries (large; prefer search or rank).',
      'GET /api/v1/rank?mode=show|event&limit=&series=&yearFrom=&yearTo=&character=&producer=&includeBroadcast= — top songs.',
      'GET /api/v1/debuts?year=&series= — songs first performed in a year.',
      'GET /api/v1/performances.json — flat index of every performance (id, names, venue, dates, showCount, hasSetlist).',
      'GET /api/v1/setlist?id=&show=&limit=&format=&notes= — a trimmed setlist: one 場次 or all, bounded song count. Prefer it over the detail file; omit `show` to get only the 場次 labels.',
      'GET /api/v1/performances/{id}.json — one performance with full detail: every 場次 setlist, sources, attribution. Use it only when the answer needs sources, `uncertain`, or `albumFallback`.',
      'GET /api/v1/producers.json and /api/v1/producers/{id}.json — producer ranking and one producer.',
      'GET /api/v1/series.json and /api/v1/series/{id}.json — series index and one series.',
      'GET /api/v1/tours.json and /api/v1/tours/{id}.json — tour index and one tour with its stops.',
      'GET /api/v1/cities.json — city ranking.',
      'GET /api/v1/timeline?mode=show|event&series=&yearFrom=&yearTo= — year-by-year totals.',
      'Pass only documented paths; ids come from search, filters.json, or the flat performance index.',
      'Prefer search plus a detail endpoint over the large list endpoints (songs.json, performances.json).',
    ].join(' '),
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'API path, e.g. /api/v1/rank or /api/v1/performances/7215.json' },
        params: {
          type: 'object',
          description: 'Query-string parameters, e.g. { "q": "Melt" } or { "mode": "event", "limit": 10 }.',
          additionalProperties: { type: 'string' },
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'compare_setlists',
    description: 'Find songs played at least once in both series/year groups across all cities. Pass series names without years. Returns distinct shared songs and setlist coverage for live shows.',
    parameters: {
      type: 'object',
      properties: {
        seriesA: { type: 'string', description: 'First series name or ID, excluding year.' },
        yearA: { type: 'integer' },
        seriesB: { type: 'string', description: 'Second series name or ID, excluding year.' },
        yearB: { type: 'integer' },
      },
      required: ['seriesA', 'yearA', 'seriesB', 'yearB'],
    },
  },
  {
    name: 'find_performances',
    description:
      'Search the performance index by tour, series, year, city, venue, or any title, and return candidate performances with their dates and hasSetlist. Use it for individual performance setlists; when several rows match, ask the visitor which performance they mean instead of picking one. Pass the visitor\'s own wording for the title verbatim (copy it, never retype it from memory).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'e.g. "魔法未来 2024 东京" or "Magical Mirai 2024 Tokyo".' },
        limit: { type: 'number', description: 'Maximum candidate rows, default 6.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'navigate_to',
    description: 'Request a browser navigation to an allowed in-site page path.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
      },
      required: ['path'],
    },
  },
]

/** Reads chat-related Worker bindings from the event context. */
const chatBindingsOf = (event: H3Event): ChatBindings => {
  return (event.context as unknown as CloudflareEventContext).cloudflare?.env ?? {}
}

/** Returns the Workers AI binding, or `undefined` when local dev has no binding. */
export const aiBindingOf = (event: H3Event): AiBinding | undefined => {
  if (import.meta.dev && process.env.NUXT_CHAT_MODE !== 'live') return undefined
  return chatBindingsOf(event).AI
}

/** Converts a candidate value to a bounded positive integer. */
const positiveInt = (value: unknown, fallback: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) return fallback
  return Math.min(value, max)
}

/** Lower-cases and trims search text for inclusive matching. */
const normalizeText = (value: string): string => value.trim().toLowerCase()

/** Returns the first text response from a Workers AI output payload. */
const extractTextResponse = (raw: unknown): string => {
  if (typeof raw === 'string') return raw.trim()
  if (raw === null || typeof raw !== 'object') return ''
  // Workers AI now answers in OpenAI's chat-completion shape; older models still
  // expose a flat `response` string, so accept whichever is present.
  const legacy = (raw as { response?: unknown }).response
  if (typeof legacy === 'string' && legacy.trim() !== '') return legacy.trim()
  const choices = (raw as { choices?: unknown }).choices
  if (!Array.isArray(choices)) return ''
  const message = (choices[0] as { message?: { content?: unknown } } | undefined)?.message
  const content = message?.content
  return typeof content === 'string' ? content.trim() : ''
}

/** Parses one unknown tool-call argument object into a plain map. */
const parseToolArgs = (value: unknown): Record<string, unknown> | null => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

/** Parses OpenAI-style tool-call arguments, which arrive as a JSON string. */
const parseToolArguments = (value: unknown): Record<string, unknown> | null => {
  if (typeof value !== 'string') return parseToolArgs(value)
  try {
    return parseToolArgs(JSON.parse(value) as unknown)
  } catch {
    return null
  }
}

/** Parses Workers AI tool call output across the OpenAI and legacy response shapes. */
const extractToolCalls = (raw: unknown): ToolCall[] => {
  if (raw === null || typeof raw !== 'object') return []
  const calls: ToolCall[] = []

  // OpenAI-compatible shape: `choices[0].message.tool_calls`, each with an id.
  const choices = (raw as { choices?: unknown }).choices
  if (Array.isArray(choices)) {
    const message = (choices[0] as { message?: { tool_calls?: unknown } } | undefined)?.message
    if (Array.isArray(message?.tool_calls)) {
      for (const item of message.tool_calls) {
        if (item === null || typeof item !== 'object') continue
        const call = item as { id?: unknown; function?: { name?: unknown; arguments?: unknown } }
        if (typeof call.function?.name !== 'string') continue
        const args = parseToolArguments(call.function.arguments)
        if (args === null) continue
        const id = typeof call.id === 'string' ? call.id : `call-${calls.length}`
        calls.push({ id, name: call.function.name, arguments: args })
      }
    }
  }
  if (calls.length > 0) return calls

  // Legacy shape: a flat `tool_calls` list without ids, so synthesize stable ones.
  const list = (raw as { tool_calls?: unknown }).tool_calls
  if (!Array.isArray(list)) return []
  for (const item of list) {
    if (item === null || typeof item !== 'object') continue
    const row = item as { name?: unknown; arguments?: unknown }
    if (typeof row.name !== 'string') continue
    const args = parseToolArguments(row.arguments)
    if (args === null) continue
    calls.push({ id: `call-${calls.length}`, name: row.name, arguments: args })
  }
  return calls
}

/** Public API paths the assistant may call; every one appears in `/skill.md`. */
const API_PATH_PATTERNS: RegExp[] = [
  /^\/api\/v1\/index\.json$/,
  /^\/api\/v1\/filters\.json$/,
  /^\/api\/v1\/search$/,
  /^\/api\/v1\/rank$/,
  /^\/api\/v1\/debuts$/,
  /^\/api\/v1\/timeline$/,
  /^\/api\/v1\/songs\.json$/,
  /^\/api\/v1\/songs\/\d+\.json$/,
  /^\/api\/v1\/performances\.json$/,
  /^\/api\/v1\/performances\/\d+\.json$/,
  /^\/api\/v1\/setlist$/,
  /^\/api\/v1\/producers\.json$/,
  /^\/api\/v1\/producers\/[a-z0-9_-]+\.json$/i,
  /^\/api\/v1\/series\.json$/,
  /^\/api\/v1\/series\/\d+\.json$/,
  /^\/api\/v1\/tours\.json$/,
  /^\/api\/v1\/tours\/[a-z0-9_-]+\.json$/i,
  /^\/api\/v1\/cities\.json$/,
  /^\/api\/v1\/reports\/quality\.json$/,
  /^\/api\/v1\/reports\/setlist-differences\.json$/,
]

/** Longest string field kept verbatim in one API result. */
const API_STRING_MAX_CHARS = 400

/** Origin of the current request; only the local-dev fallback needs it. */
const apiOriginOf = (event: H3Event): string => {
  try {
    return getRequestURL(event).origin
  } catch {
    return ''
  }
}

/** The part of `event.context.cloudflare.env` that serves `public/` without a network hop. */
type AssetsBinding = { fetch: (request: Request) => Promise<Response> }
/** Reads the Worker's static-asset binding, or `undefined` when this runtime has none. */
const assetsBindingOf = (event: H3Event): AssetsBinding | undefined => {
  const context = event.context as unknown as { cloudflare?: { env?: { ASSETS?: AssetsBinding } } }
  return context.cloudflare?.env?.ASSETS
}

/** Static `/api/v1` files are plain assets under `public/`, never Worker routes. */
const STATIC_API_FILE = /^\/api\/v1\/[a-z0-9][a-z0-9/_-]*\.json$/

/**
 * Reads one static `/api/v1` JSON file.
 *
 * On Workers this goes through the `ASSETS` binding: fetching the site's own hostname from
 * inside a request reaches the same Worker again and fails intermittently (Cloudflare answers
 * 522), which is what made setlist questions fail in production. The `$fetch` branch only runs
 * in local `nuxt dev`, where the origin is a separate Node server.
 */
const readStaticApiFile = async (event: H3Event, path: string): Promise<unknown> => {
  const assets = assetsBindingOf(event)
  if (assets !== undefined) {
    const response = await assets.fetch(new Request(`https://assets.internal${path}`))
    if (!response.ok) {
      throw createError({ statusCode: response.status, statusMessage: 'Asset unavailable' })
    }
    return await response.json()
  }
  const origin = apiOriginOf(event)
  if (origin === '') throw createError({ statusCode: 503, statusMessage: 'API origin unavailable' })
  return await $fetch<unknown>(`${origin}${path}`, { timeout: 8_000 })
}

/** Caps one string so a single long field cannot dominate the payload. */
const capString = (value: string): string => {
  return value.length <= API_STRING_MAX_CHARS ? value : `${value.slice(0, API_STRING_MAX_CHARS)}…`
}

/**
 * Turns a generated page URL into the site-relative path the model may link verbatim.
 *
 * Tool results have to carry the real page for every fact they return: without one the model
 * invents a plausible path (`/performances/8711`, `/characters/初音ミク`) that 404s. A path also
 * lets the widget navigate in-app instead of opening a new tab.
 */
const sitePathOf = (url: string | null | undefined): string | undefined => {
  if (typeof url !== 'string' || url.trim() === '') return undefined
  try {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    // Already a path (or not a URL): keep it as long as it starts at the site root.
    return url.startsWith('/') ? url : undefined
  }
}

/** Shrinks one API payload: long strings capped, arrays bounded, so the JSON stays valid. */
const shrinkApiPayload = (value: unknown, depth = 0): unknown => {
  if (typeof value === 'string') return capString(value)
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    // Setlist arrays are the reason a detail endpoint can be large; keep the head only.
    const rows = depth <= 3 ? 40 : 12
    return value.slice(0, rows).map((entry) => shrinkApiPayload(entry, depth + 1))
  }
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    // The public API publishes absolute URLs; the assistant should link the site-relative
    // path so the widget navigates in-app instead of opening a second tab.
    if (key === 'url' && typeof entry === 'string') {
      out[key] = sitePathOf(entry) ?? capString(entry)
      continue
    }
    out[key] = shrinkApiPayload(entry, depth + 1)
  }
  return out
}

/** Collects documented query parameters from a tool call, ignoring empty values. */
const apiQueryOf = (value: unknown): URLSearchParams => {
  const params = new URLSearchParams()
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return params
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (entry === null || entry === undefined || entry === '') continue
    if (typeof entry !== 'string' && typeof entry !== 'number' && typeof entry !== 'boolean') continue
    params.set(key, String(entry))
  }
  return params
}

/** Dynamic `/api/v1` routes, called in-process so one implementation backs both the API and the tool. */
const DYNAMIC_ENDPOINTS: Record<string, (params: Record<string, unknown>) => Promise<unknown>> = {
  '/api/v1/search': searchResponse,
  '/api/v1/rank': rankResponse,
  '/api/v1/debuts': debutsResponse,
  '/api/v1/timeline': timelineResponse,
  '/api/v1/setlist': setlistResponse,
}

/**
 * Resolves one documented API path for the chat tool.
 *
 * Dynamic routes call the same function the public route calls, and static files read the
 * asset binding, so no tool ever fetches the site's own origin.
 */
const fetchConcertApi = async (event: H3Event, path: string, query: URLSearchParams): Promise<unknown> => {
  const params: Record<string, unknown> = Object.fromEntries(query.entries())
  const route = DYNAMIC_ENDPOINTS[path]
  if (route !== undefined) return shrinkApiPayload(await route(params))
  if (STATIC_API_FILE.test(path)) {
    if (query.size > 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid query',
        message: `${path} 是静态文件，不接受查询参数；改用 /api/v1/search、/api/v1/rank 或 /api/v1/setlist`,
      })
    }
    return shrinkApiPayload(await readStaticApiFile(event, path))
  }
  throw createError({ statusCode: 404, statusMessage: 'Not found', message: `${path} 不是已文档化的接口` })
}

/** List endpoints that ignore query parameters and return everything. */
const LIST_ENDPOINTS = new Set(['/api/v1/performances.json', '/api/v1/songs.json', '/api/v1/producers.json', '/api/v1/series.json', '/api/v1/tours.json', '/api/v1/cities.json'])

/** Song rows the assistant keeps per show; enough for a full setlist, bounded for the prompt. */
const SETLIST_SONGS_PER_SHOW = 60

/** Response budget for one tool result; a larger payload is reported, never truncated into prose. */
const API_BODY_MAX_CHARS = 12_000

/** Runs `query_concert_api`: one documented endpoint, validated before the request. */
const toolQueryConcertApi = async (event: H3Event, argumentsMap: Record<string, unknown>) => {
  const path = typeof argumentsMap.path === 'string' ? argumentsMap.path.trim() : ''
  if (path === '') return { error: 'path is required' }
  if (!API_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return { path, error: 'path is not a documented /api/v1 endpoint. Re-read the tool description for the allowed list.' }
  }
  const query = apiQueryOf(argumentsMap.params)
  // A list endpoint ignores parameters, so the request would only return the whole catalogue.
  // Refuse it before fetching: a truncated copy of that list costs ~7k tokens and is unusable.
  if (LIST_ENDPOINTS.has(path) && query.size > 0) {
    return {
      path,
      refused: true,
      hint: 'This list endpoint ignores query parameters and would return the whole catalogue. Use query_concert_api with /api/v1/search, /api/v1/rank, or /api/v1/setlist instead.',
    }
  }
  try {
    const data = await fetchConcertApi(event, path, query)
    const body = JSON.stringify(data)
    // A truncated JSON string cannot be parsed, so report the size and how to narrow instead
    // of spending ~7k tokens on a preview the model cannot use.
    if (body.length > API_BODY_MAX_CHARS) {
      return {
        path,
        query: Object.fromEntries(query.entries()),
        tooLarge: true,
        sizeBytes: body.length,
        hint: 'The response is too large to use. Narrow the request: /api/v1/search for a name, /api/v1/rank with filters, or /api/v1/setlist?id=&show= for one setlist.',
      }
    }
    return { path, query: Object.fromEntries(query.entries()), data }
  } catch (error) {
    const status = (error as { statusCode?: unknown }).statusCode
    return { path, error: 'request failed', status: typeof status === 'number' ? status : undefined }
  }
}

/** Cached flat performance index, derived from the bundled setlist asset. */
let performancesPromise: Promise<PerformanceIndexRow[]> | null = null

/**
 * Loads the performance index for `find_performances` from `server/assets/api/setlists.json`.
 *
 * `build-api` writes that file as the same data `/api/v1/performances.json` publishes, so the
 * tool reads it in-process instead of fetching the site's own hostname (which fails on Workers).
 */
const loadPerformanceIndex = async (): Promise<PerformanceIndexRow[]> => {
  if (performancesPromise !== null) return performancesPromise
  performancesPromise = (async () => {
    const rows = await loadSetlistIndex()
    return rows.map((row): PerformanceIndexRow => ({
      id: row.id,
      name: row.name,
      nameEn: row.nameEn,
      nameZh: row.nameZh,
      venue: row.venue,
      startDate: row.startDate,
      endDate: row.endDate,
      showCount: row.shows.length,
      hasSetlist: row.shows.some((show) => show.items.length > 0),
      url: row.url,
    }))
  })()
  performancesPromise = performancesPromise.catch((error: unknown) => {
    performancesPromise = null
    throw error
  })
  return performancesPromise
}

/** One 場次 summary returned by `find_performances`. */
type SetlistShowSummary = { show: number; label: string; date: string | null; itemCount: number }

/** Reads the trimmed setlist for one performance, without songs unless a show is given. */
const fetchSetlist = async (
  event: H3Event,
  performanceId: number,
  show: string | undefined,
): Promise<{ showsTotal: number; shows: SetlistShowSummary[]; songs: unknown; page?: string } | null> => {
  const params = new URLSearchParams({ id: String(performanceId), limit: String(SETLIST_SONGS_PER_SHOW) })
  if (show !== undefined) params.set('show', show)
  try {
    const payload = await fetchConcertApi(event, '/api/v1/setlist', params)
    if (payload === null || typeof payload !== 'object') return null
    const body = payload as {
      showsTotal?: unknown
      performance?: { url?: unknown }
      shows?: Array<{ key?: unknown; label?: unknown; date?: unknown; itemCount?: unknown; items?: unknown }>
    }
    const shows = Array.isArray(body.shows) ? body.shows : []
    const page = sitePathOf(typeof body.performance?.url === 'string' ? body.performance.url : undefined)
    return {
      showsTotal: typeof body.showsTotal === 'number' ? body.showsTotal : shows.length,
      page,
      shows: shows.map((row, index) => ({
        show: index + 1,
        label: typeof row.label === 'string' ? row.label : '',
        date: typeof row.date === 'string' ? row.date : null,
        itemCount: typeof row.itemCount === 'number' ? row.itemCount : 0,
      })),
      songs: show === undefined
        ? undefined
        : shows.map((row) => ({ label: row.label, items: row.items })),
    }
  } catch {
    return null
  }
}

/** Runs `find_performances`: candidate performances for a setlist question, best match first. */
export const toolFindPerformances = async (
  event: H3Event,
  argumentsMap: Record<string, unknown>,
  fallbackQuery: string,
) => {
  const query = typeof argumentsMap.query === 'string' ? argumentsMap.query : ''
  if (query.trim() === '') return { hint: 'Ask the visitor which tour, year, or city the setlist is for.' }
  const limit = positiveInt(argumentsMap.limit, 6, MAX_TOOL_RESULT_ITEMS)
  const rows = await loadPerformanceIndex()
  // Models retype long titles and corrupt them (`〜` becomes `\u2014`, characters get
  // swapped). A query with tokens that match nothing is such a corruption: ignore it and
  // search the visitor's own message, which is always intact.
  const modelCorrupted = queryLooksCorrupted(rows, query)
  let matches = modelCorrupted ? [] : searchPerformances(rows, query, limit)
  let matchedOnVisitor = false
  if (matches.length === 0) {
    const fromVisitor = fallbackQuery.trim() === '' || fallbackQuery.trim() === query.trim()
      ? []
      : searchPerformances(rows, fallbackQuery, limit)
    if (fromVisitor.length > 0) {
      matches = fromVisitor
      matchedOnVisitor = true
    }
  }
  if (matches.length === 0) {
    return {
      query,
      matches: 0,
      hint: 'No performance matches that text. Ask the visitor which tour, year, or city they mean, or try another spelling.',
    }
  }
  if (matches.length === 1) {
    const only = matches[0] as PerformanceIndexRow
    const label = performanceLabel(only)
    const trimmed = only.hasSetlist === true ? await fetchSetlist(event, only.id, undefined) : null
    const plan = planSetlistFetch(only.id, trimmed !== null, trimmed?.showsTotal ?? 0)
    const base = {
      query,
      matches: 1,
      matchedOn: matchedOnVisitor ? 'visitor wording' : undefined,
      performanceId: only.id,
      performance: label,
      // The real page for this performance, so the answer links it instead of inventing one.
      page: trimmed?.page ?? sitePathOf(only.url),
    }
    if (plan.kind === 'none' || trimmed === null) {
      return {
        ...base,
        hasSetlist: false,
        hint: 'The catalogue has no recorded setlist for this performance. Say so in one sentence, linking `page`.',
      }
    }
    // A single 場次 can be answered right away: fetch its songs here and save a model round.
    if (plan.kind === 'all-in-one') {
      const single = await fetchSetlist(event, only.id, '1')
      return { ...base, hasSetlist: true, showsTotal: 1, shows: trimmed.shows, songs: single?.songs, page: single?.page ?? base.page }
    }
    return {
      ...base,
      hasSetlist: true,
      showsTotal: plan.showsTotal,
      shows: trimmed.shows,
      setlistHref: plan.setlistHref,
      hint: 'Ask which 場次 the visitor wants when they did not say, then call query_concert_api with this setlistHref and that show number. Never fetch the performance detail file for this.',
    }
  }
  return {
    query,
    matches: matches.length,
    matchedOn: matchedOnVisitor ? 'visitor wording' : undefined,
    // No page per candidate: a clarification answer names the options, it does not link them.
    candidates: matches.map((row) => ({ performance: performanceBrief(row), hasSetlist: row.hasSetlist === true })),
    mustClarify: true,
    hint: 'Several performances match. If earlier turns established a tour or series, retry once combining it with this value before asking; otherwise ask the visitor which performance they mean, then call find_performances again with their answer.',
  }
}

/** Runs the `navigate_to` tool and stores allowed client actions. */
const toolNavigateTo = (argumentsMap: Record<string, unknown>, actions: ChatAction[]) => {
  const path = normalizeNavigationPath(argumentsMap.path)
  if (path === null) return { accepted: false, reason: 'path is not allowed' }
  actions.push({ type: 'navigate', path })
  return { accepted: true, path }
}

/** Executes one known tool and returns a compact JSON-friendly payload. */
const runTool = async (
  event: H3Event,
  name: string,
  argumentsMap: Record<string, unknown>,
  actions: ChatAction[],
  lastUserText: string,
) => {
  if (name === 'compare_setlists') return compareSetlists(argumentsMap, (await loadTimelineApi()).asset)
  if (name === 'query_concert_api') return toolQueryConcertApi(event, argumentsMap)
  if (name === 'find_performances') return toolFindPerformances(event, argumentsMap, lastUserText)
  if (name === 'navigate_to') return toolNavigateTo(argumentsMap, actions)
  return { error: `unknown tool: ${name}` }
}

/** Converts browser chat messages into Workers AI prompt messages. */
const aiMessagesFromChat = (messages: ChatMessage[]): AiMessage[] => {
  const rows: AiMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }]
  for (const message of messages) {
    rows.push({ role: message.role, content: message.content })
  }
  return rows
}

/** Resolves song titles the user's message literally names, so the model need not retype them. */
const mentionedSongsContext = async (text: string): Promise<string | null> => {
  const haystack = normalizeText(text)
  if (haystack === '') return null
  const rank = await loadApiRank()
  const lines: string[] = []
  for (const song of rank.songs) {
    const titles = [song.name, song.nameJa, song.nameEn, song.nameZh].filter(
      (title): title is string => typeof title === 'string' && title.trim().length >= 2,
    )
    if (!titles.some((title) => haystack.includes(normalizeText(title)))) continue
    const aliases = [song.nameZh, song.nameEn].filter((title): title is string => typeof title === 'string' && title !== song.name)
    const label = aliases.length === 0 ? song.name : `${song.name} (${aliases.join(' / ')})`
    lines.push(`- ${label}: showCount (场次) ${song.show}, eventCount (演出) ${song.event}, page /songs/${song.id}`)
    if (lines.length >= 5) break
  }
  if (lines.length === 0) return null
  return [
    'Context supplied by the site (not written by the visitor). The visitor named these songs, so use these counts instead of searching for them:',
    ...lines,
  ].join('\n')
}

/** Runs Workers AI with tool loops and returns the assistant text plus client actions. */
export const runChatWithTools = async (event: H3Event, messages: ChatMessage[]) => {
  const ai = aiBindingOf(event)
  if (ai === undefined) {
    throw createError({
      statusCode: 503,
      statusMessage: 'AI unavailable',
      message: 'AI 服务暂不可用，请稍后再试。',
    })
  }

  const promptMessages = aiMessagesFromChat(messages)
  const lastUserText = [...messages].reverse().find((message) => message.role === 'user')?.content ?? ''
  // Supply the counts for songs the visitor named, before the model can mistype a search.
  // It goes *after* the conversation so the static system prompt plus tools stay a cacheable
  // prefix (Cloudflare prefix caching matches from the very first token).
  const mentions = await mentionedSongsContext(lastUserText).catch(() => null)
  if (mentions !== null) promptMessages.push({ role: 'system', content: mentions })

  const actions: ChatAction[] = []
  let lastText = ''
  /** Set when a tool says the question is ambiguous, so the next round must ask, not fetch. */
  let clarifyPending = false
  /** Stable id that keeps every round of one conversation on the same model instance. */
  const affinityId = `chat-${crypto.randomUUID()}`

  /** Dev-only trace so `dev:ai` can show what the live model asked for each round. */
  const trace = (label: string, detail: unknown): void => {
    if (!import.meta.dev) return
    console.log(`[chat] ${label}`, JSON.stringify(detail).slice(0, 400))
  }

  // A named song with counts supplied up front should not trigger a search round.
  if (mentions !== null) trace('supplied song counts', mentions.slice(0, 200))

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    // The last round drops `tools`, so a model that keeps asking for data still has to answer.
    const lastRound = round === MAX_TOOL_ROUNDS - 1 || clarifyPending
    // Workers AI errors (quota exhausted, model unavailable) are operational, not answers:
    // surface one friendly message instead of the raw provider text.
    let response: unknown
    try {
      response = await ai.run(
        CHAT_MODEL,
        lastRound
          ? { messages: promptMessages, temperature: CHAT_TEMPERATURE }
          : { messages: promptMessages, tools: TOOLS, temperature: CHAT_TEMPERATURE },
        // Prefix caching only reuses tensors on the same model instance, so pin this
        // conversation to one instance. Round boundaries share the prompt prefix on purpose;
        // a stable id per request keeps that prefix (system prompt + tools) cacheable for
        // every round. Switch models only after measuring `cached_tokens`.
        { extraHeaders: { 'x-session-affinity': affinityId } },
      )
    } catch (error) {
      trace('ai error', error instanceof Error ? error.message.slice(0, 200) : error)
      throw createError({
        statusCode: 503,
        statusMessage: 'AI unavailable',
        message: 'AI 暂时无法回答，请稍后再试。',
      })
    }
    const text = extractTextResponse(response)
    if (text !== '') lastText = text
    const toolCalls = extractToolCalls(response)
    trace(`round ${round}${lastRound ? ' (final)' : ''}`, {
      tools: !lastRound,
      text: text.slice(0, 80),
      calls: toolCalls.map((call) => ({ name: call.name, args: call.arguments })),
    })
    // Token/neuron cost per round, so a question's real price is visible while developing.
    const usage = (response as { usage?: { prompt_tokens?: number; completion_tokens?: number; neurons?: number } }).usage
    if (usage !== undefined) {
      trace(`usage round ${round}`, {
        in: usage.prompt_tokens ?? null,
        out: usage.completion_tokens ?? null,
        neurons: usage.neurons === undefined ? null : Number(usage.neurons.toFixed(2)),
      })
    }
    if (toolCalls.length === 0) break

    // Answer with real tool results: echo the calls, then one `tool` message per result.
    const results: string[] = []
    for (const call of toolCalls) {
      const result = await runTool(event, call.name, call.arguments, actions, lastUserText)
      results.push(JSON.stringify({ tool: call.name, result }))
      trace(`tool ${call.name}`, result)
    }
    promptMessages.push({
      role: 'assistant',
      content: '',
      tool_calls: toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.arguments) },
      })),
    })
    toolCalls.forEach((call, index) => {
      promptMessages.push({ role: 'tool', tool_call_id: call.id, content: results[index] ?? '{}' })
    })
    // A `mustClarify` result ends tool use: the next round has no tools, so the model must ask.
    // The instruction is appended last, after the tool results, so it is the newest context.
    if (results.some((entry) => entry.includes('"mustClarify":true'))) {
      clarifyPending = true
      promptMessages.push({
        role: 'system',
        content:
          'Several performances match, so you cannot answer yet. Ask the visitor one short question naming the candidates with their dates and venues, do not list any setlist, and do not call another tool.',
      })
    }
  }

  return {
    // An empty generation also falls back to the sentinel; the browser localizes it for display.
    message: lastText === '' ? CHAT_UNANSWERABLE_ANSWER : lastText,
    actions,
    model: CHAT_MODEL,
  }
}
