import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { API_ENDPOINTS, type ApiEndpoint, type ApiPath } from '../shared/api-endpoints.ts'

/** Directory, relative to the repository root, that holds the endpoint reference files. */
const ENDPOINTS_DIRECTORY = path.join('skills', 'query-concert-stats', 'endpoints')

/** Base URL every endpoint reference states. */
const BASE_URL = 'https://mcs.rjiazhen.top'

/** Repository root, whether this file is run from tsx or compiled output. */
const repoRoot = (): string => path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Names of the generated regions a reference file owns. */
const REGIONS = ['requests', 'notes', 'answer', 'mistakes'] as const

/** One generated region of a reference file. */
type RegionName = (typeof REGIONS)[number]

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

/** Renders the request section of one path: its parameters, its fields, and its errors. */
const renderPath = (apiPath: ApiPath): string[] => {
  const lines: string[] = [`### \`GET ${apiPath.path}\``, '']
  if (apiPath.params.length > 0) {
    lines.push(
      ...table(
        ['Parameter', 'Type', 'Default', 'Meaning', 'Example'],
        apiPath.params.map((param) => [
          `\`${param.name}\``,
          param.type,
          param.default,
          cell(param.description),
          `\`${param.example}\``,
        ]),
      ),
      '',
    )
  }
  if (apiPath.fields.length > 0) {
    lines.push('**Response fields**', '')
    lines.push(
      ...table(
        ['Field', 'Meaning'],
        apiPath.fields.map((field) => [`\`${field.name}\``, cell(field.meaning)]),
      ),
      '',
    )
  }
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
  return lines
}

/** Renders the generated regions of one reference file. */
const renderRegions = (endpoint: ApiEndpoint): Record<RegionName, string> => {
  const requests: string[] = ['## Request', '']
  for (const apiPath of endpoint.paths) requests.push(...renderPath(apiPath))

  const notes = endpoint.notes.map((note) => `- ${note}`).join('\n')
  const answer = ['## How to answer with it', '', ...endpoint.answer].join('\n')
  const mistakes = ['## Common mistakes', '', ...endpoint.mistakes.map((note) => `- ${note}`)].join('\n')
  return { requests: requests.join('\n'), notes, answer, mistakes }
}

/** Replaces the text between one region's markers, leaving the markers themselves in place. */
const replaceRegion = (text: string, name: RegionName | 'endpoints', body: string): string => {
  const pattern = new RegExp(`(<!-- generated:${name}:start -->)[\\s\\S]*?(<!-- generated:${name}:end -->)`)
  if (!pattern.test(text)) {
    throw new Error(`missing region "generated:${name}"`)
  }
  return text.replace(pattern, (_match, start: string, end: string) => `${start}\n${body}\n${end}`)
}

/** Replaces the frontmatter block with the registry's skill name and description. */
const replaceFrontmatter = (text: string, endpoint: ApiEndpoint): string => {
  const frontmatter = ['---', `name: ${endpoint.skillName}`, `description: ${endpoint.description}`, '---'].join('\n')
  const pattern = /^---\n[\s\S]*?\n---\n/
  if (!pattern.test(text)) {
    throw new Error(`missing frontmatter in ${endpoint.reference}`)
  }
  return text.replace(pattern, `${frontmatter}\n`)
}

/** Replaces the first level-one heading with the registry's title. */
const replaceTitle = (text: string, endpoint: ApiEndpoint): string => {
  const pattern = /^# .*$/m
  if (!pattern.test(text)) {
    throw new Error(`missing title in ${endpoint.reference}`)
  }
  return text.replace(pattern, `# ${endpoint.title}`)
}

/** The skeleton of a reference file that does not exist yet. */
const skeleton = (endpoint: ApiEndpoint): string => {
  const regions = REGIONS.map((name) => `<!-- generated:${name}:start -->\n<!-- generated:${name}:end -->`).join('\n\n')
  return [
    '---',
    `name: ${endpoint.skillName}`,
    `description: ${endpoint.description}`,
    '---',
    '',
    `# ${endpoint.title}`,
    '',
    `Base URL: \`${BASE_URL}\``,
    '',
    regions,
    '',
  ].join('\n')
}

/** Renders one reference file from the registry and the hand-written parts of the committed file. */
export const renderEndpointFile = (endpoint: ApiEndpoint, existing: string | null): string => {
  let text = existing ?? skeleton(endpoint)
  text = replaceFrontmatter(text, endpoint)
  text = replaceTitle(text, endpoint)
  const regions = renderRegions(endpoint)
  for (const name of REGIONS) text = replaceRegion(text, name, regions[name])
  return text.endsWith('\n') ? text : `${text}\n`
}

/**
 * Render all documented paths, including the index itself, without changing the skill's guidance.
 */
export const renderSkillFile = (existing: string): string => {
  const rows = API_ENDPOINTS.flatMap(({ paths, reference }) =>
    paths.map((route) => [`\`GET ${cell(route.path)}\``, `\`endpoints/${reference}\``, cell(route.summary)]),
  )
  return replaceRegion(existing, 'endpoints', table(['Request', 'Reference', 'What it returns'], rows).join('\n'))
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
  const facade = readFileSync(path.join(root, skill), 'utf8')
  update(skill, facade, renderSkillFile(facade))
  for (const endpoint of API_ENDPOINTS) {
    const relative = path.join(ENDPOINTS_DIRECTORY, endpoint.reference)
    const file = path.join(root, relative)
    const existing = existsSync(file) ? readFileSync(file, 'utf8') : null
    update(relative, existing, renderEndpointFile(endpoint, existing))
  }
  return stale
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  const stale = buildSkillDocs(repoRoot(), process.argv.includes('--check'))
  if (stale > 0) process.exit(stale)
  if (process.argv.includes('--check')) console.log('Skill docs are up to date.')
}
