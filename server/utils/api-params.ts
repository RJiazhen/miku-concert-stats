import { z } from 'zod'
import { createError } from 'h3'
import { parseInclude, parseOffset, type ParsedParam } from '../../shared/api-params.ts'

/** Turns a failed parameter parse into the 400 the public API answers with. */
const fail = <T>(result: ParsedParam<T>, statusMessage: string): T => {
  if (result.ok) return result.value
  throw createError({ statusCode: 400, statusMessage, message: result.message })
}

/** Reads `include` as a whitelist of the sections the caller wants; `null` keeps the default. */
export const includeList = (raw: unknown, allowed: readonly string[]): string[] | null =>
  fail(parseInclude(raw, allowed), 'Invalid include')

/** Reads `offset`: how many ranked rows the caller skips before the returned page starts. */
export const offsetParameter = (raw: unknown): number => fail(parseOffset(raw), 'Invalid offset')

/** Produce the existing h3 error when a Zod query field rejects wire input. */
export const invalidQuery = (field: string, message: string) => (): never => {
  throw createError({ statusCode: 400, statusMessage: 'Invalid ' + field, message })
}

/** Accept a single calendar year or a series year as four decimal digits. */
export const yearValue = (key: string) => {
  const error = invalidQuery('year', key + ' 必须是四位年份')
  return z
    .string({ error })
    .trim()
    .regex(/^\d{4}$/, { error })
    .transform(Number)
}

/** H3 exposes repeated keys as arrays. Preserve the endpoint-specific treatment of those values. */
export const wire = z.union([z.string(), z.array(z.string())])
