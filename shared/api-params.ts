/**
 * Query parameter parsing shared by the public API routes.
 *
 * The parsing itself is free of any framework, so the rules can be tested without a Worker
 * runtime; `server/utils/api-params.ts` turns a failed parse into the 400 the API answers with.
 */

/** Result of parsing one query parameter: a value, or the message of the error to report. */
export type ParsedParam<T> = { ok: true; value: T } | { ok: false; message: string }

/**
 * Reads a comma-separated `include` whitelist.
 *
 * `null` means the caller did not narrow the response, so the endpoint keeps its own default.
 * An empty value means the same as an omitted one. An unknown name is an error rather than a
 * silent drop: a caller that asks for a section which does not exist has a mistake worth
 * reporting, and silently ignoring it would hand back a payload that does not match the request.
 */
export const parseInclude = (raw: unknown, allowed: readonly string[]): ParsedParam<string[] | null> => {
  if (raw === undefined) return { ok: true, value: null }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'include 必须是逗号分隔的字段名' }
  }
  const names = [...new Set(raw.split(',').map((part) => part.trim()).filter((part) => part !== ''))]
  if (names.length === 0) return { ok: true, value: null }
  const unknown = names.filter((name) => !allowed.includes(name))
  if (unknown.length > 0) {
    return {
      ok: false,
      message: `include 只能是 ${allowed.join(' / ')}；未知字段：${unknown.join(', ')}`,
    }
  }
  return { ok: true, value: names }
}

/**
 * Reads `offset`: how many ranked rows the caller skips before the returned page starts.
 *
 * A negative or non-numeric value is an error, so a caller never gets a silently different
 * window than it asked for.
 */
export const parseOffset = (raw: unknown): ParsedParam<number> => {
  if (raw === undefined) return { ok: true, value: 0 }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    return { ok: false, message: 'offset 必须是非负整数' }
  }
  return { ok: true, value: Number(raw) }
}
