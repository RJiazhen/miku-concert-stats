import { Ajv2020 } from 'ajv/dist/2020.js'
import { globSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  API_ENDPOINTS,
  apiEndpointPaths,
  discover,
  discoverResources,
  endpointsFor,
  openApi,
  resources,
} from '../scripts/public-api.ts'
import { buildSkillDocs, renderEndpointFile, renderSkillFile } from '../scripts/build-skill-docs.ts'

/** Repository root, so the test reads the committed files and not a build output. */
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

const templates = path.join(root, 'scripts', 'skill-templates')
const internal = /generated:|<!--|\{\{[\w:-]+\}\}/

/** The skill facade that lists every endpoint. */
const skillFile = path.join(root, 'skills', 'query-concert-stats', 'SKILL.md')

/** Directory holding the endpoint reference files. */
const endpointsDirectory = path.join(root, 'skills', 'query-concert-stats', 'endpoints')

/** One row of the skill's endpoint table: the request path and the reference file it points at. */
const skillRows = (): { path: string; reference: string }[] => {
  const rows: { path: string; reference: string }[] = []
  for (const line of readFileSync(skillFile, 'utf8').split('\n')) {
    // Split on unescaped pipes only: a path may contain an escaped `\|`.
    const cells = line
      .split(/(?<!\\)\|/)
      .slice(1, -1)
      .map((cell) => cell.trim())
    if (cells.length !== 3) continue
    const request = cells[0].replaceAll('`', '')
    if (!request.startsWith('GET ')) continue
    rows.push({ path: request.slice('GET '.length).replaceAll('\\|', '|'), reference: cells[1].replaceAll('`', '') })
  }
  return rows
}

describe('public API contracts', () => {
  it('publishes the endpoint paths the API build writes', () => {
    const paths = apiEndpointPaths()
    const files = globSync('server/api/v1/*.get.ts', { cwd: root })
    const publicRoutes = files.filter((file) =>
      /^export const publicApi\b/m.test(readFileSync(path.join(root, file), 'utf8')),
    )
    const dynamic = publicRoutes.map((file) => '/api/v1/' + path.basename(file, '.get.ts'))
    expect(Object.keys(openApi.paths).sort()).toEqual([...resources.keys(), ...dynamic].sort())
    expect(paths).not.toHaveProperty('index')
    expect(paths.setlist).toBe('/api/v1/setlist?id={performanceId}&show={index|key|all}&limit=40&format=tuple')
    for (const [url, { get }] of Object.entries(openApi.paths)) {
      if (!get['x-listed']) continue
      expect(paths[get.operationId].split('?')[0]).toBe(url)
    }
  })

  it('validates examples and every built JSON resource against its published response schema', () => {
    const ajv = new Ajv2020({ strict: false })
    const files = new Set(globSync('public/api/v1/**/*.json', { cwd: root }))
    files.delete('public/api/v1/openapi.json')
    const built = files.size > 0
    for (const [url, { get }] of Object.entries(openApi.paths)) {
      const { schema, example } = get.responses['200'].content['application/json']
      const validate = ajv.compile(schema)
      expect(validate(example), url).toBe(true)
      if (!built || !resources.has(url)) continue
      const emitted = globSync('public' + url.replace('{id}', '*'), { cwd: root })
      expect(emitted.length, url).toBeGreaterThan(0)
      for (const file of emitted) {
        const body = JSON.parse(readFileSync(path.join(root, file), 'utf8'))
        if (!validate(body)) throw new Error(file + ': ' + ajv.errorsText(validate.errors))
        files.delete(file)
      }
    }
    expect([...files]).toEqual([])
  })

  it('discovers only opted-in GET routes and drops a removed route on the next scan', () => {
    const directory = mkdtempSync(path.join(root, '.test-api-'))
    const route = path.join(directory, 'sample.get.ts')
    try {
      writeFileSync(path.join(directory, 'private.get.ts'), 'throw Error("must not import")')
      writeFileSync(
        route,
        `
        import { z } from 'zod'
        export const publicApi = {
          summary: 'Sample',
          query: z.object({
            mode: z.string().default('short').meta({ examples: ['long'] }),
            q: z.string().min(1).meta({ examples: ['初音 & Co'] }),
            limit: z.string().default('7'),
          }),
          response: z.object({
            result: z.string().describe('Selected mode'),
            rows: z.array(z.object({ label: z.string(), labelZh: z.string().nullable().optional() })).optional(),
          }),
          example: { result: 'long' },
        }
        export default () => ({ result: 'short' })
      `,
      )
      const spec = discover(directory)
      expect(Object.keys(spec.paths)).toEqual(['/api/v1/sample'])
      const group = endpointsFor(spec).find((entry) => entry.reference === 'sample.md')!
      const text = renderEndpointFile(group, readFileSync(path.join(templates, 'default.md.in'), 'utf8'))
      expect(text).not.toMatch(internal)
      expect(text).toContain('| `mode` | string | short |  | `long` |')
      expect(text).toContain('/api/v1/sample?q=%E5%88%9D%E9%9F%B3+%26+Co')
      expect(text).toContain('min length 1')
      expect(text).toContain('1. `rows[]`')
      expect(text).toContain('`labelZh?` (string or null)')
      const guide = renderSkillFile('{{localized-fields}}\n{{controls}}\n{{content}}', [group])
      expect(guide).toContain('| `label`, `labelZh` | `sample` |')
      expect(guide).toContain('| `sample` | `limit` (default 7) |')
      expect(text).toContain('Selected mode')
      expect(text).toContain('"result": "long"')
      const asset = path.join(directory, 'example.json.ts')
      writeFileSync(
        asset,
        `
        import { z } from 'zod'
        export default {
          key: 'example', reference: 'sample', summary: 'Static sample',
          response: z.object({ count: z.number() }), example: { count: 1 },
          build: () => [{ body: { count: 1 } }],
        }
      `,
      )
      const combined = discover(directory, discoverResources(directory))
      expect(combined.paths['/api/v1/example.json'].get.operationId).toBe('example')
      expect(endpointsFor(combined)[0].paths).toHaveLength(2)
      rmSync(asset)
      expect(discoverResources(directory).size).toBe(0)
      rmSync(route)
      expect(discover(directory).paths).toEqual({})
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('keeps the skill endpoint table, OpenAPI, and the reference files in sync', () => {
    const documentedPaths = API_ENDPOINTS.flatMap((endpoint) =>
      endpoint.paths.map((apiPath) => ({ path: apiPath.path, reference: `endpoints/${endpoint.reference}` })),
    )
    const committed = readFileSync(skillFile, 'utf8')
    expect(committed).not.toMatch(internal)
    expect(committed.split('---')[1]).not.toMatch(/^description:/m)
    expect(renderSkillFile(readFileSync(path.join(templates, 'SKILL.md.in'), 'utf8'))).toBe(committed)
    expect(skillRows()).toEqual(documentedPaths)
  })

  it('documents every endpoint in a reference file the skill route may serve', () => {
    for (const endpoint of API_ENDPOINTS) {
      expect(endpoint.reference, endpoint.reference).toMatch(/^[a-z-]+\.md$/)
      const file = path.join(endpointsDirectory, endpoint.reference)
      expect(existsSync(file), endpoint.reference).toBe(true)
      const text = readFileSync(file, 'utf8')
      expect(text, endpoint.reference).toContain(`name: ${endpoint.skillName}`)
      expect(text, endpoint.reference).toContain(`description: ${endpoint.description}`)
    }
  })

  it('leaves the committed reference files unchanged when the generator runs', () => {
    for (const endpoint of API_ENDPOINTS) {
      const file = path.join(endpointsDirectory, endpoint.reference)
      const committed = readFileSync(file, 'utf8')
      const template = path.join(templates, endpoint.reference)
      const source = readFileSync(existsSync(template) ? template : path.join(templates, 'default.md.in'), 'utf8')
      expect(committed, endpoint.reference).not.toMatch(internal)
      expect(renderEndpointFile(endpoint, source), endpoint.reference).toBe(committed)
    }
  })

  it('checks stale output without writing and removes only previously generated references', () => {
    const directory = mkdtempSync(path.join(root, '.test-skill-'))
    try {
      const sources = path.join(directory, 'scripts', 'skill-templates')
      cpSync(templates, sources, { recursive: true })
      buildSkillDocs(directory)
      const output = path.join(directory, 'skills', 'query-concert-stats')
      const facade = path.join(output, 'SKILL.md')
      const obsolete = path.join(output, 'endpoints', 'obsolete.md')
      const other = path.join(output, 'endpoints', 'other.md')
      const manifest = path.join(sources, 'references.json')
      writeFileSync(manifest, JSON.stringify([...JSON.parse(readFileSync(manifest, 'utf8')), 'obsolete.md']))
      writeFileSync(obsolete, 'obsolete')
      writeFileSync(other, 'unmanaged')
      writeFileSync(facade, 'stale')
      expect(buildSkillDocs(directory, true)).toBeGreaterThan(0)
      expect(readFileSync(facade, 'utf8')).toBe('stale')
      expect(existsSync(obsolete)).toBe(true)
      buildSkillDocs(directory)
      expect(existsSync(obsolete)).toBe(false)
      expect(readFileSync(other, 'utf8')).toBe('unmanaged')
      expect(readFileSync(facade, 'utf8')).toBe(readFileSync(skillFile, 'utf8'))
      expect(buildSkillDocs(directory, true)).toBe(0)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('publishes the same endpoint paths in the built index', () => {
    const built = path.join(root, 'public', 'api', 'v1', 'index.json')
    if (!existsSync(built)) return
    const index = JSON.parse(readFileSync(built, 'utf8')) as { endpoints: Record<string, string> }
    expect(index.endpoints).toEqual(apiEndpointPaths())
  })
})
