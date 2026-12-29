import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomId } from '../shared/random-id.ts'

/** Restores the original `crypto.randomUUID` after each stubbed case. */
const originalRandomUUID = globalThis.crypto.randomUUID
afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: originalRandomUUID, configurable: true })
})

describe('randomId', () => {
  it('returns a v4-shaped id when crypto.randomUUID exists', () => {
    expect(randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  })

  it('falls back to getRandomValues when crypto.randomUUID is unavailable', () => {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true })
    const id = randomId()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(randomId()).not.toBe(id)
  })
})
