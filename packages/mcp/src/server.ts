import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { API_ENDPOINTS, type ApiPath } from '../../../shared/api-endpoints.ts'
import { searchPerformances } from '../../../shared/performance-search.ts'
import metadata from '../package.json' with { type: 'json' }

type Reader = (path: string, params: URLSearchParams) => Promise<unknown>

const lists = new Set(['songs', 'performances', 'tours', 'series', 'cities', 'producers'])

/** Use the same parameter names, defaults and descriptions as the Skill. */
const schemaFor = (endpoint: ApiPath) => {
  const shape: Record<string, z.ZodType> = {}
  if (endpoint.path.includes('{id}')) {
    shape.id = ['producer', 'tour'].includes(endpoint.key)
      ? z.string().regex(/^[a-z0-9_-]{1,150}$/)
      : z.int().positive()
  }
  for (const param of endpoint.params) {
    const value = param.type === 'number' ? z.int().nonnegative()
      : param.type === 'boolean' ? z.boolean() : z.string().trim().min(1).max(512)
    shape[param.name] = (param.default === 'required' ? value : value.optional())
      .describe(`${param.description} Default: ${param.default}. Example: ${param.example}`)
  }
  if (lists.has(endpoint.key)) {
    shape.offset = z.int().nonnegative().default(0)
    shape.limit = z.int().min(1).max(50).default(20)
  }
  if (endpoint.key === 'performances') {
    shape.q = z.string().trim().min(1).max(120).optional().describe('Match title, series, year, venue or city before paging.')
  }
  return z.strictObject(shape)
}

const tools = API_ENDPOINTS.flatMap(endpoint => endpoint.paths).map(endpoint => ({
  endpoint, inputSchema: schemaFor(endpoint),
}))

/** Only registry paths are callable. Keep list pagination out of static asset URLs. */
const query = async (read: Reader, endpoint: ApiPath, args: Record<string, unknown>) => {
  const path = endpoint.path.split('?')[0]!.replace('{id}', String(args.id))
  const params = new URLSearchParams()
  for (const { name } of endpoint.params) {
    if (args[name] !== undefined) params.set(name, String(args[name]))
  }
  const data = await read(path, params)
  const key = endpoint.key
  if (!lists.has(key)) return data
  const payload = data as Record<string, unknown[]>
  const rows = payload[key]!
  const matches = key === 'performances' && typeof args.q === 'string'
    ? searchPerformances(rows as Parameters<typeof searchPerformances>[0], args.q, rows.length)
    : rows
  const offset = Number(args.offset)
  return { ...payload, total: matches.length, offset, [key]: matches.slice(offset, offset + Number(args.limit)) }
}

/** Register identical tools for the Worker and standalone CLI. */
export const createConcertServer = (read: Reader) => {
  const server = new McpServer({ name: 'miku-concert-stats', version: metadata.version }, {
    instructions: 'Use localized names and source URLs. Distinguish shows (场次) from events (演出). Resolve IDs with search or performances before setlist. Ask about ambiguous matches. Use filters for canonical values.',
  })
  for (const { endpoint, inputSchema } of tools) {
    server.registerTool(endpoint.key, {
      description: endpoint.key === 'songs' ? 'Paged song summaries. Prefer search or rank for specific questions.'
        : endpoint.key === 'performances' ? 'Find candidate performances by title, year or city. Use the id for setlist.'
          : endpoint.summary,
      inputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (args) => {
      try {
        const result = await query(read, endpoint, args)
        return { content: [{ type: 'text', text: JSON.stringify(result) }] }
      } catch (error) {
        const status = Number((error as { statusCode?: number }).statusCode)
        const text = status === 404 ? '404: Unknown catalog ID. Check search or the corresponding list.'
          : status === 400 && error instanceof Error ? error.message : 'Catalog unavailable. Try again later.'
        return { isError: true, content: [{ type: 'text', text }] }
      }
    })
  }
  return server
}
