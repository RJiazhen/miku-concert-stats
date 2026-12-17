import type { AiMessage, AiTool } from './types.ts'

/** Each grant is usable through the listed Beijing calendar date. Equal dates retain list order. */
const grants = [
  { model: 'deepseek-v4.1-flash-1017', through: '2027-01-17' },
  { model: 'kimi-k3.1-pro', through: '2027-02-02' },
  { model: 'qwen4-max', through: '2027-02-14' },
  { model: 'qwen4-35b-a3b', through: '2027-03-05' },
  { model: 'glm-5.4', through: '2027-03-05' },
  { model: 'deepseek-v4.1-flash-1214', through: '2027-03-16' },
].sort((a, b) => a.through.localeCompare(b.through))

const endpoint = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
const minute = 60_000
// Only cooldown timestamps are shared within a warm Worker. No history or credentials are cached.
const cooldowns = new Map<string, number>()

type Round = { messages: AiMessage[]; tools?: AiTool[]; temperature: number }
type Completion = {
  choices?: { message?: { content?: string; tool_calls?: unknown[]; reasoning_content?: string } }[]
  error?: { code?: string; message?: string }
  code?: string
  message?: string
}

/** Distinguish account exhaustion from brief overload. Do not reroute input or policy errors. */
const cloudflareCooldown = (error: unknown) => {
  const { code, status, statusCode, message } = (error ?? {}) as Record<string, unknown>
  const detail = `${code} ${status ?? statusCode} ${message ?? error}`
  if (/\b(3036|4006)\b|daily free allocation|neurons? limit/i.test(detail)) return 10 * minute
  if (/\b(429|3040|5006|5026|5035|5\d\d)\b|out of capacity|timed? ?out|network connection lost/i.test(detail)) return 30_000
  return 0
}

/** Bound the wait for a stalled binding when another provider is available. */
const withTimeout = async (request: Promise<unknown>) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Workers AI timed out')), 20_000)
  })
  try {
    return await Promise.race([request, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/** Request one OpenAI-compatible completion without forwarding Cloudflare-only sampling options. */
const bailianRound = async (key: string, model: string, round: Round, timeout: number) => {
  const thinking = model === 'glm-5.4' ? { reasoning_effort: 'low' } : { enable_thinking: false }
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      ...thinking,
      messages: round.messages,
      tools: round.tools?.map((tool) => ({ type: 'function', function: tool })),
    }),
  })
  const data = await response.json().catch(() => null) as Completion | null
  const code = data?.error?.code ?? data?.code
  if (code === 'AllocationQuota.FreeTierOnly') return { failure: 'quota' } as const
  if (response.status === 429 || response.status >= 500 || response.status === 408) {
    return { failure: 'temporary' } as const
  }
  if (code === 'ModelNotFound' || code === 'Model.AccessDenied' ||
    (response.status === 400 && /enable_thinking|reasoning_effort/i.test(data?.error?.message ?? data?.message ?? ''))) {
    return { failure: 'unsupported' } as const
  }
  const message = data?.choices?.[0]?.message
  if (!response.ok || data?.error || !message) return { failure: 'rejected' } as const
  if (!message.content?.trim() && !message.tool_calls?.length) return { failure: 'empty' } as const
  return { data, reasoning: message.reasoning_content } as const
}

/** Preserve the selected provider across tool rounds and advance only on eligible failures. */
export const createModelProvider = (
  primary: string,
  runPrimary: ((round: Round) => Promise<unknown>) | undefined,
  key?: string,
) => {
  let index = runPrimary ? -1 : 0
  let deadline = 0
  // Keep reasoning from GLM tool turns local to that model and this request.
  const reasoning = new Map<number, string>()

  /** Finish the current round using the history already collected by the caller. */
  return async (round: Round) => {
    if (index === -1 && runPrimary && (cooldowns.get(primary) ?? 0) <= Date.now()) {
      try {
        const request = runPrimary(round)
        return { model: primary, response: await (key ? withTimeout(request) : request) }
      } catch (error) {
        const delay = cloudflareCooldown(error)
        if (!delay || !key) throw error
        cooldowns.set(primary, Date.now() + delay)
        console.warn('[llm] primary unavailable', primary, delay)
      }
    }
    if (!key) throw new Error('No chat provider available')
    if (!deadline) deadline = Date.now() + 60_000
    for (index = Math.max(0, index); index < grants.length; index++) {
      const { model, through } = grants[index]!
      const now = Date.now()
      const expiry = Date.parse(through + 'T23:59:59.999+08:00')
      if (now > expiry || now < (cooldowns.get(model) ?? 0)) continue
      if (now >= deadline) break
      const messages = model === 'glm-5.4' && reasoning.size
        ? round.messages.map((row, i) => reasoning.has(i) ? { ...row, reasoning_content: reasoning.get(i) } : row)
        : round.messages
      const result = await bailianRound(key, model, { ...round, messages }, Math.min(20_000, deadline - now))
        .catch(() => ({ failure: 'network' } as const))
      if ('data' in result) {
        if (model === 'glm-5.4' && result.reasoning) reasoning.set(messages.length, result.reasoning)
        return { model, response: result.data }
      }
      console.warn('[llm] fallback unavailable', model, result.failure)
      if (result.failure === 'rejected') break
      if (result.failure === 'quota') cooldowns.set(model, expiry + 1)
      if (result.failure === 'unsupported') cooldowns.set(model, now + 10 * minute)
      if (result.failure === 'temporary' || result.failure === 'network') cooldowns.set(model, now + 30_000)
    }
    throw new Error('No chat provider available')
  }
}
