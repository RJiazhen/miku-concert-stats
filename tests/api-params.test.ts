import { describe, expect, it } from 'vitest'
import { parseInclude, parseOffset } from '../shared/api-params.ts'

describe('parseInclude', () => {
  it('keeps the endpoint default when the parameter is absent or empty', () => {
    expect(parseInclude(undefined, ['characters'])).toEqual({ ok: true, value: null })
    expect(parseInclude('', ['characters'])).toEqual({ ok: true, value: null })
    expect(parseInclude(' , ', ['characters'])).toEqual({ ok: true, value: null })
  })

  it('returns the named sections without duplicates', () => {
    expect(parseInclude('characters,producers,characters', ['characters', 'producers'])).toEqual({
      ok: true,
      value: ['characters', 'producers'],
    })
  })

  it('rejects an unknown section with the names it accepts', () => {
    const result = parseInclude('characters,bogus', ['characters', 'producers'])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toContain('characters / producers')
    expect(result.message).toContain('bogus')
  })
})

describe('parseOffset', () => {
  it('defaults to the first page', () => {
    expect(parseOffset(undefined)).toEqual({ ok: true, value: 0 })
  })

  it('reads a non-negative integer', () => {
    expect(parseOffset('20')).toEqual({ ok: true, value: 20 })
  })

  it('rejects a negative or fractional offset', () => {
    expect(parseOffset('-1').ok).toBe(false)
    expect(parseOffset('1.5').ok).toBe(false)
    expect(parseOffset('abc').ok).toBe(false)
  })
})
