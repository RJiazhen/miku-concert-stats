import { existsSync, mkdirSync, unlinkSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { API_ENDPOINTS, apiEndpointPaths, openApi } from './public-api.ts'
import { objects, schemaType } from './skill-schema.ts'
import type { ApiEndpoint, ApiPath } from './public-api.ts'

/** Directory, relative to the repository root, that holds the endpoint reference files. */
const ENDPOINTS_DIRECTORY = path.join('skills', 'query-concert-stats', 'endpoints')

const TEMPLATES = 'scripts/skill-templates'
const SLOT = '{{content}}'

/** Repository root, whether this file is run from tsx or compiled output. */
const repoRoot = (): string => path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Escapes the pipe characters of a table cell so the Markdown table stays intact. */
const cell = (value: string): string => value.replaceAll('|', '\\|').replaceAll('\n', ' ')

/** Renders a Markdown table from a header row and its body rows. */
const table = (header: string[], rows: string[][]): string[] => {
  if (rows.length === 0) return []
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ]
}

/** Keep nested properties compact by grouping siblings under their JSON path. */
const nestedFields = (route: ApiPath): string[] => {
  const rows: string[] = []
  for (const { path, fields, required } of objects(route.schema)) {
    if (!path) continue
    const entries = Object.entries(fields).map(([name, schema]) => {
      const label = name + (required.has(name) ? '' : '?')
      const meaning = schema.description ? ' — ' + schema.description.replace(/\.$/, '') : ''
      return '`' + label + '` (' + schemaType(schema) + ')' + meaning
    })
    rows.push(rows.length + 1 + '. `' + path + '` — ' + entries.join(', '))
  }
  return rows
}

/** Discover translated fields only when their base and localized keys share an object. */
const localizedFields = (routes: ApiPath[]): string => {
  const groups = new Map<string, Set<string>>()
  for (const route of routes) {
    for (const { fields } of objects(route.schema)) {
      const names = Object.keys(fields)
      for (const base of names) {
        const translated = names.filter(
          (name) => /^(?:Ja|En|Zh|Ko)$/.test(name.slice(base.length)) && name.startsWith(base),
        )
        if (!translated.length) continue
        const label = [base, ...translated.sort()].map((key) => '`' + cell(key) + '`').join(', ')
        const matches = groups.get(label) ?? new Set<string>()
        matches.add('`' + cell(route.key) + '`')
        groups.set(label, matches)
      }
    }
  }
  return table(
    ['Fields on the same object', 'Operations containing them'],
    [...groups].map(([fields, names]) => [fields, [...names].join(', ')]),
  )
    .map((line) => '  ' + line)
    .join('\n')
}

/** Derive response-size controls from each operation, including any new routes. */
const controls = (routes: ApiPath[]): string => {
  const rows = routes.flatMap((route) => {
    const params = route.params.filter((param) => ['include', 'offset', 'limit'].includes(param.name))
    if (!params.length) return []
    return [
      [
        '`' + cell(route.key) + '`',
        params
          .map(
            (param) =>
              '`' + param.name + '`' + (param.default === 'omitted' ? '' : ' (default ' + cell(param.default) + ')'),
          )
          .join(', '),
      ],
    ]
  })
  return table(['Operation', 'Response controls'], rows).join('\n')
}

/** Renders the request section of one path: its parameters, its fields, and its errors. */
const renderPath = (apiPath: ApiPath): string[] => {
  const lines: string[] = [`### \`GET ${apiPath.path}\``, '']
  lines.push('```http', 'GET ' + openApi.servers[0].url + apiPath.request, '```', '')
  if (apiPath.params.length > 0) {
    lines.push(
      ...table(
        ['Parameter', 'Type', 'Default', 'Meaning', 'Example'],
        apiPath.params.map((param) => [
          `\`${param.name}\``,
          cell(param.type),
          cell(param.default),
          cell(param.description),
          `\`${cell(param.example)}\``,
        ]),
      ),
      '',
    )
  }
  if (apiPath.fields.length > 0) {
    lines.push('**Response fields**', '')
    lines.push(
      ...table(
        ['Field', 'Type', 'Presence', 'Meaning'],
        apiPath.fields.map((field) => [
          `\`${field.name}\``,
          cell(field.type),
          field.required ? 'required' : 'optional',
          cell(field.meaning),
        ]),
      ),
      '',
    )
  }
  const nested = nestedFields(apiPath)
  if (nested.length)
    lines.push('**Nested fields** (`?` marks an optional field. Repeated paths show alternatives.)', '', ...nested, '')
  if (apiPath.errors.length > 0) {
    lines.push('**Errors**', '')
    lines.push(
      ...table(
        ['Status', 'Cause', 'What to do'],
        apiPath.errors.map((error) => [
          error.status === '' ? '—' : `\`${error.status}\``,
          cell(error.cause),
          cell(error.fix),
        ]),
      ),
      '',
    )
  }
  if (apiPath.example !== undefined) {
    lines.push(
      '**Example response** (illustrative, fields change as data updates)',
      '',
      '```json',
      JSON.stringify(apiPath.example, null, 2),
      '```',
      '',
    )
  }
  return lines
}

/** Renders the generated regions of one reference file. */
const renderSections = (endpoint: ApiEndpoint): string => {
  const requests: string[] = ['## Request', '']
  for (const apiPath of endpoint.paths) requests.push(...renderPath(apiPath))

  return requests.join('\n').trimEnd()
}

/** Insert derived Markdown into a private template without publishing the slot. */
const fill = (template: string, content: string): string => {
  const parts = template.split(SLOT)
  if (parts.length !== 2) throw new Error('Expected exactly one content slot in the Skill template')
  return parts.join(content)
}

/** Generate the heading and metadata even for a new route without custom prose. */
export const renderEndpointFile = (endpoint: ApiEndpoint, template: string): string => {
  return [
    '---',
    `name: ${endpoint.skillName}`,
    `description: ${endpoint.description}`,
    '---',
    '',
    `# ${endpoint.title}`,
    '',
    fill(
      resolveLinks(
        template,
        API_ENDPOINTS.flatMap((group) => group.paths),
      ),
      renderSections(endpoint),
    ),
  ].join('\n')
}

/**
 * Resolve API paths and working examples from operation ids in hand-written workflows.
 * Only the template is expanded. Response examples pass through verbatim.
 */
const resolveLinks = (template: string, routes: ApiPath[]): string => {
  const byKey = new Map(routes.map((route) => [route.key, route]))
  const origin = openApi.servers[0].url
  return template.replaceAll('{{origin}}', origin).replace(/\{\{(request|path):([\w-]+)\}\}/g, (_, kind, key) => {
    const route = byKey.get(key)
    if (!route) throw new Error('Unknown operation in Skill workflow: ' + key)
    return kind === 'request' ? 'GET ' + origin + route.request : route.path.split('?')[0]
  })
}

/** Render all documented paths into the hand-written guidance. */
export const renderSkillFile = (template: string, endpoints = API_ENDPOINTS): string => {
  const routes = endpoints.flatMap((group) => group.paths)
  const guide = resolveLinks(template, routes)
    .replace('{{localized-fields}}', () => localizedFields(routes))
    .replace('{{controls}}', () => controls(routes))
  const rows = endpoints.flatMap(({ paths, reference }) =>
    paths.map((route) => [`\`GET ${cell(route.path)}\``, `\`endpoints/${reference}\``, cell(route.summary)]),
  )
  return fill(guide, table(['Request', 'Reference', 'What it returns'], rows).join('\n'))
}

/** Update generated sections or count stale files without writing in check mode. */
export const buildSkillDocs = (root = repoRoot(), check = false): number => {
  let stale = 0
  /** Skip unchanged files and report each mismatch when checking. */
  const update = (relative: string, existing: string | null, rendered: string): void => {
    if (existing === rendered) return
    if (check) {
      console.error(`${relative} is out of date. Run vp run build:skill-docs.`)
      stale += 1
      return
    }
    const file = path.join(root, relative)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, rendered)
    console.log(`Wrote ${relative}`)
  }

  const skill = path.join(path.dirname(ENDPOINTS_DIRECTORY), 'SKILL.md')
  /** Read a previous artifact when present, including on the first run after checkout. */
  const read = (relative: string) => {
    const file = path.join(root, relative)
    return existsSync(file) ? readFileSync(file, 'utf8') : null
  }
  const template = readFileSync(path.join(root, TEMPLATES, 'SKILL.md.in'), 'utf8')
  update(skill, read(skill), renderSkillFile(template))
  const fallback = readFileSync(path.join(root, TEMPLATES, 'default.md.in'), 'utf8')
  const references = API_ENDPOINTS.map((endpoint) => endpoint.reference).sort()
  for (const endpoint of API_ENDPOINTS) {
    const relative = path.join(ENDPOINTS_DIRECTORY, endpoint.reference)
    const prose = read(path.join(TEMPLATES, endpoint.reference))
    update(relative, read(relative), renderEndpointFile(endpoint, prose ?? fallback))
  }

  // Only remove files owned by the previous generation. Never infer ownership from public prose.
  const manifest = path.join(TEMPLATES, 'references.json')
  const previous = read(manifest)
  for (const file of JSON.parse(previous ?? '[]')) {
    if (typeof file !== 'string' || !/^[a-z-]+\.md$/.test(file)) throw new Error('Invalid reference filename')
    if (references.includes(file)) continue
    const full = path.join(root, ENDPOINTS_DIRECTORY, file)
    if (!existsSync(full)) continue
    if (check) {
      console.error('Obsolete generated reference: ' + file)
      stale++
    } else unlinkSync(full)
  }
  update(manifest, previous, JSON.stringify(references, null, 2) + '\n')
  const spec = 'public/api/v1/openapi.json'
  const index = 'public/api/v1/index.json'
  const specFile = path.join(root, spec)
  update(spec, existsSync(specFile) ? readFileSync(specFile, 'utf8') : null, JSON.stringify(openApi) + '\n')
  if (existsSync(path.join(root, index))) {
    const text = readFileSync(path.join(root, index), 'utf8')
    update(index, text, JSON.stringify({ ...JSON.parse(text), endpoints: apiEndpointPaths() }) + '\n')
  }
  return stale
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  const stale = buildSkillDocs(repoRoot(), process.argv.includes('--check'))
  if (stale > 0) process.exit(stale)
  if (process.argv.includes('--check')) console.log('Skill docs are up to date.')
}
