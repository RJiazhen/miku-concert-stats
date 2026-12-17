import { createModelProvider } from './providers.ts'
import { extractTextResponse, extractToolCalls } from './response.ts'
import type { AiBinding, AiMessage, AiTool, ToolCall } from './types.ts'

export type { AiMessage, AiTool, AiBinding } from './types.ts'

/** A tool may ask for a final text turn with extra guidance instead of another lookup. */
type ToolResult = { content: string; finalInstruction?: string }

type ModelRequest = {
  ai?: AiBinding
  apiKey?: string
  model: string
  messages: AiMessage[]
  temperature?: number
  maxRounds?: number
  tools?: AiTool[]
  execute?: (call: ToolCall) => Promise<ToolResult>
  trace?: (label: string, detail: unknown) => void
}

/** Runs a request-local conversation with optional tools and provider failover. */
export const runModel = async (request: ModelRequest) => {
  const { ai, apiKey, model, tools, execute, trace, temperature = 0.2, maxRounds = 5 } = request
  const messages = [...request.messages]
  const affinityId = crypto.randomUUID()
  const complete = createModelProvider(
    model,
    ai && ((payload) => ai.run(model, payload, { extraHeaders: { 'x-session-affinity': affinityId } })),
    apiKey?.trim(),
  )
  let final = !tools?.length || !execute
  for (let round = 0; round < maxRounds; round++) {
    const lastRound = final || round === maxRounds - 1
    const result = await complete({ messages, tools: lastRound ? undefined : tools, temperature })
    const { response } = result
    const text = extractTextResponse(response)
    const calls = extractToolCalls(response)
    trace?.(`round ${round}${lastRound ? ' (final)' : ''}`, {
      tools: !lastRound,
      text: text.slice(0, 80),
      calls: calls.map((call) => ({ name: call.name, args: call.arguments })),
    })
    const usage = (response as { usage?: { prompt_tokens?: number; completion_tokens?: number; neurons?: number } })?.usage
    if (usage) {
      console.log(`[llm] usage round ${round}`, JSON.stringify({
        model: result.model,
        in: usage.prompt_tokens ?? null,
        out: usage.completion_tokens ?? null,
        neurons: usage.neurons == null ? null : Number(usage.neurons.toFixed(2)),
      }))
    }
    if (!calls.length || lastRound || !execute) return { text, model: result.model }
    messages.push({
      role: 'assistant',
      content: text,
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.arguments) },
      })),
    })
    let instruction: string | undefined
    for (const call of calls) {
      if (!tools?.some((tool) => tool.name === call.name)) throw new Error('Undeclared model tool')
      const output = await execute(call)
      messages.push({ role: 'tool', tool_call_id: call.id, content: output.content })
      instruction ??= output.finalInstruction
    }
    if (instruction) {
      final = true
      messages.push({ role: 'system', content: instruction })
    }
  }
  throw new Error('A model request requires at least one round')
}
