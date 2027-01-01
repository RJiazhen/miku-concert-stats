import { execFileSync } from 'node:child_process'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const skill = 'skills/query-concert-stats/SKILL.md'
const patterns = ['README.md', 'docs/README.*.md', 'skills/query-concert-stats/**/*.md',
  'scripts/skill-templates/*.md', 'scripts/skill-templates/*.md.in',
  'packages/poster-wall/src/data/tour-metadata.json']

/** Read the previously published origin from each copy of the skill, even if aliases changed. */
const previousOrigin = (source: string): string => {
  const origin = /^Base URL: `(https:\/\/[a-z0-9.-]+)`/m.exec(source)?.[1]
  if (!origin) throw new Error('Missing Base URL in ' + skill)
  return origin
}

/** Replace only absolute links to the old site, leaving external origins intact. */
const render = (source: string, previous: string, host: string): string =>
  source.replace(new RegExp(previous.replaceAll('.', '\\.') + '(?![a-zA-Z0-9.-])', 'g'), `https://${host}`)

/** Validate the hostname before writing any generated files. */
const readHost = (config: string): string => {
  const { host } = JSON.parse(config)
  if (typeof host !== 'string' || host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) {
    throw new Error('Expected a lowercase hostname in shared/site.json')
  }
  return host
}

/** Refresh the working tree on development saves and API builds, without requiring Git. */
export const syncSiteLinks = (root: string): void => {
  const host = readHost(readFileSync(resolve(root, 'shared/site.json'), 'utf8'))
  const previous = previousOrigin(readFileSync(resolve(root, skill), 'utf8'))
  if (previous === `https://${host}`) return
  // Write the origin marker last so interrupted updates can be retried.
  const files = globSync(patterns, { cwd: root }).filter(file => file !== skill)
  for (const file of [...files, skill]) {
    const path = resolve(root, file)
    const source = readFileSync(path, 'utf8')
    const result = render(source, previous, host)
    if (result !== source) writeFileSync(path, result)
  }
}

/** Update only generated links in staged blobs, preserving unrelated unstaged edits. */
export const syncStagedLinks = (): void => {
  /** Read Git output with the hook's index, including temporary commit indexes. */
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' })
  const host = readHost(git('show', ':shared/site.json'))
  // Some generated files may already be staged while others still use the committed host.
  const previous = previousOrigin(git('show', 'HEAD:' + skill))
  if (previous === `https://${host}`) return
  const entries = git('ls-files', '--stage', '-z', '--', ...patterns, skill).split('\0').filter(Boolean)
  const updates = []
  for (const entry of entries) {
    const [meta, file] = entry.split('\t')
    if (!meta || !file) continue
    const source = git('show', ':' + file)
    const result = render(source, previous, host)
    if (result === source) continue
    const hash = execFileSync('git', ['hash-object', '-w', '--stdin'], { input: result, encoding: 'utf8' }).trim()
    updates.push(`${meta.split(' ')[0]} ${hash}\t${file}\n`)
  }
  execFileSync('git', ['update-index', '--index-info'], { input: updates.join('') })
}
