import type { ToolCall } from './types.ts'

/** Returns the first text response from a Workers AI output payload. */
export const extractTextResponse = (raw: unknown): string => {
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
export const extractToolCalls = (raw: unknown): ToolCall[] => {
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
