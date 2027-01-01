import { createError, defineEventHandler, getQuery } from 'h3'
import {
  trimSetlist,
  type ApiSetlistPerformance,
} from '../../../shared/setlist-api.ts'
import { z } from 'zod'
import type { PublicContract } from '../../../shared/public-contract.ts'
import { parseInclude } from '../../../shared/api-params.ts'

/** Reads `show`: a 1-based index, a show key, or `all`. */
const showParameter = (raw: unknown, performance: ApiSetlistPerformance): string | undefined => {
  if (raw === undefined) return undefined
  const parsed = query.shape.show.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid show', message: 'show 必须是场次序号、场次 key 或 all' })
  }
  const value = parsed.data!
  if (value === 'all') return 'all'
  if (/^\d+$/.test(value)) {
    const row = performance.shows[Number(value) - 1]
    if (row === undefined) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid show',
        message: `show 超出范围：该演出有 ${performance.shows.length} 个场次`,
      })
    }
    return row.key
  }
  if (!performance.shows.some((row) => row.key === value)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid show', message: 'show 不是该演出的场次 key' })
  }
  return value
}

const nullableText = z.string().nullable()
const song = z.object({
  position: z.number(), name: z.string(), nameZh: nullableText, notes: nullableText.optional(),
})
const tuple = [song.shape.position, song.shape.name, nullableText] as const
const response = z.object({
  performanceId: z.number().describe('The requested 演出 id.'),
  performance: z.object({
    name: z.string(), nameEn: nullableText, nameZh: nullableText, venue: z.string(),
    startDate: nullableText, endDate: nullableText, url: z.string(),
  }).optional().describe('演出 summary, omitted when performance is excluded.'),
  showsTotal: z.number().optional().describe('Number of 場次, omitted together with shows.'),
  itemFields: z.array(z.string()).describe('Column order for tuple items.'),
  shows: z.array(z.object({
    key: z.string(), label: z.string(), date: nullableText, itemCount: z.number(),
    truncated: z.boolean().optional(),
    items: z.array(z.union([song, z.tuple(tuple), z.tuple([...tuple, nullableText])])).optional(),
  })).optional().describe('One row per 場次 with items only for selected shows.'),
})

const digits = z.string().trim().regex(/^\d+$/)
const query = z.object({
  id: digits.transform(Number).meta({ description: '演出 id from performances.json.', examples: ['7215'] }),
  show: z.string().trim().min(1).optional().meta({
    description: '1-based 場次 index, show key or all. Omit to list shows without songs.', examples: ['1'],
  }),
  limit: z.string().trim().regex(/^0*[1-9]\d*$/).default('100').transform(Number).pipe(z.number().positive())
    .transform(value => Math.min(value, 200)).meta({ description: 'Songs per selected show, capped at 200.', examples: ['40'] }),
  format: z.enum(['tuple', 'object']).default('tuple').meta({
    description: 'Tuple rows follow itemFields. Object rows use named fields.', examples: ['object'],
  }),
  notes: z.string().default('true').transform(value => !['0', 'false'].includes(value.trim().toLowerCase()))
    .meta({ description: '0 or false drops wiki notes from each row.', examples: ['0'] }),
  include: z.string().optional().transform((value, context) => {
    const result = parseInclude(value, ['performance', 'shows'])
    if (result.ok) return result.value
    context.addIssue({ code: 'custom', message: result.message })
    return z.NEVER
  })
    .meta({ description: 'Comma-separated performance and shows sections. Omit to keep both.', examples: ['shows'] }),
})

/** Shared contract for the handler, OpenAPI and the performance reference. */
export const publicApi = {
  summary: "One 演出's setlist, trimmed by show, song count, and shape",
  reference: 'performances',
  queryTemplate: 'id={performanceId}&show={index|key|all}&limit=40&format=tuple',
  query, response,
  example: {
    performanceId: 1584,
    itemFields: ['position', 'name', 'nameZh', 'notes'],
    showsTotal: 1,
    shows: [{
      key: '1584:2017-12-16', label: '2017-12-16', date: '2017-12-16',
      itemCount: 27, truncated: true, items: [[1, '千本桜', '千本樱', null]],
    }],
  },
  errors: {
    400: { cause: 'Invalid id, show, limit, format or include.', fix: 'Check performances.json and shows[].key, then verify the query options.' },
    404: { cause: 'No 演出 has that id.', fix: 'Resolve the id with performances.json.' },
    503: { cause: 'Setlist data unavailable.', fix: 'Retry later.' },
  },
} satisfies PublicContract

export type SetlistRequest = z.output<typeof query>
export type ApiSetlistResponse = z.output<typeof response>

/** Keep the original parameter-specific 400 messages. */
const invalid = (name: string, message: string): never => {
  throw createError({ statusCode: 400, statusMessage: 'Invalid ' + name, message })
}

/** Resolve the id before validating show options, preserving the original 404 precedence. */
export const setlistResponse = async (params: Record<string, unknown>): Promise<ApiSetlistResponse> => {
  const id = query.shape.id.safeParse(params.id)
  if (!id.success) return invalid('id', 'id 必须是演出 id')
  const { loadSetlistIndex } = await import('../../utils/api-setlists.ts')
  const performance = (await loadSetlistIndex()).find(row => row.id === id.data)
  if (!performance) throw createError({ statusCode: 404, statusMessage: 'Not found', message: '找不到该演出' })
  const show = showParameter(params.show, performance)
  const parsed = query.safeParse({
    ...params,
    notes: params.notes === undefined ? undefined : String(params.notes),
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    if (issue.path[0] === 'limit') return invalid('limit', 'limit 必须是正整数')
    if (issue.path[0] === 'format') return invalid('format', 'format 只能是 tuple 或 object')
    return invalid('include', issue.code === 'custom' ? issue.message : 'include 必须是逗号分隔的字段名')
  }
  const { limit, format, notes: includeNotes, include } = parsed.data
  return response.parse(trimSetlist(performance, { show, limit, format, includeNotes, include }))
}

export default defineEventHandler((event) => setlistResponse(getQuery(event)))
