/** One tool call emitted by the model response, with the id the follow-up turn needs. */
export type ToolCall = { id: string; name: string; arguments: Record<string, unknown> }

/** Options the AI binding accepts as its third argument. */
type AiRunOptions = {
  /** Headers forwarded to Workers AI; `x-session-affinity` pins the model instance. */
  extraHeaders?: Record<string, string>
}

/** Minimal shape the Worker needs from the AI binding. */
export type AiBinding = {
  run: (model: string, payload: Record<string, unknown>, options?: AiRunOptions) => Promise<unknown>
}

/** One OpenAI-style tool call echoed back to the model as an assistant message. */
type AiToolCallEcho = { id: string; type: 'function'; function: { name: string; arguments: string } }

/** One prompt message sent to Workers AI, covering OpenAI-style tool messages too. */
export type AiMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: AiToolCallEcho[]
  tool_call_id?: string
}

/** One tool descriptor in Workers AI's traditional function-calling format. */
export type AiTool = { name: string; description: string; parameters: Record<string, unknown> }
