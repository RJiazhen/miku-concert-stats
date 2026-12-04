/**
 * Screens Workers AI catalog models against the chat's real workload.
 *
 * Why this exists: neuron price alone is not a decision. `glm-4.7-flash` is 3.6x cheaper
 * per neuron than `llama-3.3-70b` but never answered inside 45s here, and
 * `granite-4.0-h-micro` is 15x cheaper but mangles Chinese titles while retyping them.
 * This probe measures latency, whether a valid tool call comes back, the reported neuron
 * cost, and the cached-token count, so a model is chosen on evidence.
 *
 * Usage:
 *   pnpm exec tsx scripts/model-screen.ts                    # built-in candidate list
 *   pnpm exec tsx scripts/model-screen.ts @cf/meta/llama-3.1-8b-instruct
 *   PROBE_TIMEOUT=60000 pnpm exec tsx scripts/model-screen.ts  # slower models
 *
 * Costs neurons: two calls per model. Run it when the daily allowance is fresh.
 */
import { getPlatformProxy } from 'wrangler'

/** Models worth measuring; the current default is first so the baseline is visible. */
const DEFAULT_MODELS = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/openai/gpt-oss-20b',
  '@cf/mistralai/mistral-small-3.1-24b-instruct',
  '@cf/ibm-granite/granite-4.0-h-micro',
  '@cf/meta/llama-4-scout-17b-16e-instruct',
]

/** One tool, shaped exactly like the chat's own declaration. */
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'find_performances',
      description: 'Search performances by tour, series, year, city, or venue.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    },
  },
]

/** Roughly the length of the real system prompt, so prefill cost is comparable. */
const SYSTEM = `You are Miku Concert Data Assistant, the assistant of a Hatsune Miku concert setlist site.
${'Answer in the visitor language with complete sentences; call tools for catalogue facts. '.repeat(38)}`

/** Usage numbers Workers AI reports back. */
type Usage = {
  neurons?: number
  prompt_tokens?: number
  completion_tokens?: number
  prompt_tokens_details?: { cached_tokens?: number }
}

/** Minimal AI binding shape this script needs. */
type AiBinding = {
  run: (
    model: string,
    payload: Record<string, unknown>,
    options?: { extraHeaders?: Record<string, string> },
  ) => Promise<unknown>
}

/** One measurement line for a single call. */
type Measurement = {
  ms: number
  toolCalls: number
  toolName: string
  args: string
  input: number | null
  output: number | null
  cached: number
  neurons: number | null
  error?: string
}

/** Runs one model call with a timeout and extracts the interesting fields. */
const measure = async (ai: AiBinding, model: string, timeoutMs: number, affinity: string): Promise<Measurement> => {
  const started = Date.now()
  const call = ai.run(
    model,
    { messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: '魔法未来 2024 东京场的歌单是什么？' }], tools: TOOLS, temperature: 0.2 },
    { extraHeaders: { 'x-session-affinity': affinity } },
  )
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`timeout ${timeoutMs}ms`)), timeoutMs)
  })
  try {
    const reply = (await Promise.race([call, timeout])) as {
      usage?: Usage
      choices?: { message?: { tool_calls?: unknown } }[]
      tool_calls?: unknown
    }
    const fromChoice = reply.choices?.[0]?.message?.tool_calls
    const calls = Array.isArray(fromChoice) ? fromChoice : Array.isArray(reply.tool_calls) ? reply.tool_calls : []
    const first = calls[0] as
      | { name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } }
      | undefined
    const usage = reply.usage ?? {}
    return {
      ms: Date.now() - started,
      toolCalls: calls.length,
      toolName: first?.function?.name ?? first?.name ?? '-',
      args: JSON.stringify(first?.function?.arguments ?? first?.arguments ?? '').slice(0, 60),
      input: usage.prompt_tokens ?? null,
      output: usage.completion_tokens ?? null,
      cached: usage.prompt_tokens_details?.cached_tokens ?? 0,
      neurons: usage.neurons ?? null,
    }
  } catch (error) {
    return {
      ms: Date.now() - started,
      toolCalls: 0,
      toolName: '-',
      args: '',
      input: null,
      output: null,
      cached: 0,
      neurons: null,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 90),
    }
  }
}

/** Renders one measurement as a table row. */
const row = (label: string, value: Measurement): string => {
  if (value.error !== undefined) {
    return `${label.padEnd(6)} ${String(value.ms).padStart(6)}ms  ERROR ${value.error}`
  }
  return (
    `${label.padEnd(6)} ${String(value.ms).padStart(6)}ms  tool=${value.toolCalls} ${value.toolName} ` +
    `in=${value.input ?? '-'} out=${value.output ?? '-'} cached=${value.cached} neurons=${value.neurons?.toFixed(2) ?? '-'}`
  )
}

const main = async (): Promise<void> => {
  const models = process.argv.slice(2).filter((arg) => arg.startsWith('@cf/'))
  const list = models.length > 0 ? models : DEFAULT_MODELS
  const timeoutMs = Number(process.env.PROBE_TIMEOUT ?? '30000')
  const proxy = await getPlatformProxy({ configPath: 'wrangler.toml' })
  const ai = (proxy.env as { AI?: AiBinding }).AI
  if (ai === undefined) throw new Error('AI binding missing; run: pnpm exec wrangler login')

  for (const model of list) {
    // Same affinity for both calls, which is what a real conversation looks like.
    const affinity = `screen-${Math.random().toString(36).slice(2, 10)}`
    console.log(`\n${model}`)
    const first = await measure(ai, model, timeoutMs, affinity)
    const second = await measure(ai, model, timeoutMs, affinity)
    console.log(`  ${row('1st', first)}`)
    console.log(`  ${row('2nd', second)}`)
    if (first.neurons !== null && second.neurons !== null && second.cached === 0) {
      console.log('  note: cached_tokens stays 0 — this model does not serve a cached prefix')
    }
  }

  await proxy.dispose()
}

await main()
