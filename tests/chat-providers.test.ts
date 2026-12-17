import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const round = {
  messages: [{ role: 'user' as const, content: 'Compare these concerts' }],
  tools: [{ name: 'find_performances', description: 'Find concerts', parameters: { type: 'object' } }],
  temperature: 0.2,
}

/** Simulate a per-model free quota with spending disabled. */
const exhausted = () => Response.json({ error: { code: 'AllocationQuota.FreeTierOnly' } }, { status: 403 })

/** Simulate a successful OpenAI-compatible completion. */
const answer = () => Response.json({ choices: [{ message: { content: 'answer' } }] })

describe('chat provider failover', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('keeps the tool result and final instruction when the next round switches providers', async () => {
    const { runModel } = await import('../server/lib/llm/index.ts')
    const run = vi.fn()
      .mockResolvedValueOnce({ tool_calls: [{ name: 'find_performances', arguments: { query: 'Tokyo' } }] })
      .mockRejectedValueOnce(new Error('4006'))
    const http = vi.mocked(fetch).mockResolvedValueOnce(answer())
    const execute = vi.fn().mockResolvedValue({ content: 'two matches', finalInstruction: 'Ask which one' })
    const result = await runModel({ ...round, model: 'cf', ai: { run }, apiKey: 'test-key', execute })
    expect(result).toEqual({ text: 'answer', model: 'deepseek-v4.1-flash-1017' })
    expect(execute).toHaveBeenCalledOnce()
    const body = JSON.parse(String(http.mock.calls[0]![1]!.body))
    expect(body.tools).toBeUndefined()
    expect(body.messages.slice(-2)).toEqual([
      { role: 'tool', tool_call_id: 'call-0', content: 'two matches' },
      { role: 'system', content: 'Ask which one' },
    ])
    expect(round.messages).toHaveLength(1)
  })

  it('continues a tool round, remembers exhausted models and probes CF again after cooldown', async () => {
    const { createModelProvider } = await import('../server/lib/llm/providers.ts')
    const primary = vi.fn().mockResolvedValueOnce('tool request').mockRejectedValueOnce(new Error('3036: account limited')).mockResolvedValue('ok')
    const http = vi.mocked(fetch).mockResolvedValueOnce(exhausted()).mockResolvedValueOnce(answer()).mockResolvedValueOnce(answer())
    const complete = createModelProvider('cf', primary, 'test-key')
    expect((await complete(round)).model).toBe('cf')
    const messages = [...round.messages, { role: 'assistant' as const, content: '', tool_calls: [{ id: 'a', type: 'function' as const, function: { name: 'find_performances', arguments: '{}' } }] }, { role: 'tool' as const, tool_call_id: 'a', content: 'result' }]
    expect((await complete({ ...round, messages })).model).toBe('kimi-k3.1-pro')
    const body = JSON.parse(String(http.mock.calls[1]![1]!.body))
    expect(body).toMatchObject({ messages, tools: [{ type: 'function', function: round.tools[0] }], enable_thinking: false })
    expect(body).not.toHaveProperty('temperature')
    expect((await createModelProvider('cf', primary, 'test-key')(round)).model).toBe('kimi-k3.1-pro')
    expect(primary).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(600_000)
    expect((await createModelProvider('cf', primary, 'test-key')(round)).model).toBe('cf')
  })

  it('tries each grant once in expiry order and never enables optional thinking', async () => {
    const { createModelProvider } = await import('../server/lib/llm/providers.ts')
    const http = vi.mocked(fetch).mockImplementation(async () => exhausted())
    await expect(createModelProvider('cf', undefined, 'test-key')(round)).rejects.toThrow()
    const bodies = http.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))
    expect(bodies.map((body) => body.model)).toEqual([
      'deepseek-v4.1-flash-1017', 'kimi-k3.1-pro', 'qwen4-max', 'qwen4-35b-a3b', 'glm-5.4', 'deepseek-v4.1-flash-1214',
    ])
    for (const body of bodies) {
      if (body.model === 'glm-5.4') {
        expect(body.reasoning_effort).toBe('low')
        expect(body).not.toHaveProperty('enable_thinking')
      } else expect(body.enable_thinking).toBe(false)
    }
  })

  it('moves past a stalled primary and unsupported thinking settings without enabling thinking', async () => {
    const { createModelProvider } = await import('../server/lib/llm/providers.ts')
    const http = vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ error: { message: 'unsupported enable_thinking' } }, { status: 400 }))
      .mockResolvedValueOnce(answer())
    const pending = createModelProvider('cf', () => new Promise(() => {}), 'test-key')(round)
    await vi.advanceTimersByTimeAsync(20_000)
    expect((await pending).model).toBe('kimi-k3.1-pro')
    expect(http).toHaveBeenCalledTimes(2)
  })

  it('skips expired grants at Beijing midnight and stops on a bad key or rejected input', async () => {
    const { createModelProvider } = await import('../server/lib/llm/providers.ts')
    vi.setSystemTime(new Date('2027-03-05T16:00:00Z'))
    const http = vi.mocked(fetch).mockResolvedValueOnce(answer())
    expect((await createModelProvider('cf', undefined, 'test-key')(round)).model).toBe('deepseek-v4.1-flash-1214')
    vi.setSystemTime(new Date('2027-03-16T16:00:00Z'))
    await expect(createModelProvider('cf', undefined, 'test-key')(round)).rejects.toThrow()
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))
    http.mockResolvedValueOnce(Response.json({ error: { code: 'InvalidApiKey' } }, { status: 401 }))
    await expect(createModelProvider('cf', undefined, 'test-key')(round)).rejects.toThrow()
    await expect(createModelProvider('cf', vi.fn().mockRejectedValue(new Error('5004: invalid input')), 'test-key')(round)).rejects.toThrow()
    await expect(createModelProvider('cf', vi.fn().mockRejectedValue(new Error('4006')))(round)).rejects.toThrow()
    expect(http).toHaveBeenCalledTimes(2)
  })
})
