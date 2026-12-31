import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { API_ENDPOINTS, apiEndpointPaths } from '../shared/api-endpoints.ts'
import { renderEndpointFile, renderSkillFile } from '../scripts/build-skill-docs.ts'

/** Repository root, so the test reads the committed files and not a build output. */
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

/** The skill facade that lists every endpoint. */
const skillFile = path.join(root, 'skills', 'query-concert-stats', 'SKILL.md')

/** Directory holding the endpoint reference files. */
const endpointsDirectory = path.join(root, 'skills', 'query-concert-stats', 'endpoints')

/** The endpoint paths `index.json` publishes, as the build writes them. */
const publishedPaths = {
  filters: '/api/v1/filters.json',
  search: '/api/v1/search?q={title}',
  rank: '/api/v1/rank?mode=show&limit=20',
  debuts: '/api/v1/debuts?year=2024',
  songs: '/api/v1/songs.json',
  song: '/api/v1/songs/{id}.json',
  series: '/api/v1/series.json',
  seriesDetail: '/api/v1/series/{id}.json',
  tours: '/api/v1/tours.json',
  tour: '/api/v1/tours/{id}.json',
  performances: '/api/v1/performances.json',
  performance: '/api/v1/performances/{id}.json',
  setlist: '/api/v1/setlist?id={performanceId}&show={index|key|all}&limit=40&format=tuple',
  producers: '/api/v1/producers.json',
  producer: '/api/v1/producers/{id}.json',
  cities: '/api/v1/cities.json',
  timeline: '/api/v1/timeline?mode=show&yearFrom=2015&yearTo=2025',
  qualityReport: '/api/v1/reports/quality.json',
  setlistDifferences: '/api/v1/reports/setlist-differences.json',
}

/** One row of the skill's endpoint table: the request path and the reference file it points at. */
const skillRows = (): { path: string; reference: string }[] => {
  const rows: { path: string; reference: string }[] = []
  for (const line of readFileSync(skillFile, 'utf8').split('\n')) {
    // Split on unescaped pipes only: a path may contain an escaped `\|`.
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim())
    if (cells.length !== 3) continue
    const request = cells[0].replaceAll('`', '')
    if (!request.startsWith('GET ')) continue
    rows.push({ path: request.slice('GET '.length).replaceAll('\\|', '|'), reference: cells[1].replaceAll('`', '') })
  }
  return rows
}

describe('public API registry', () => {
  it('publishes the endpoint paths the API build writes', () => {
    expect(apiEndpointPaths()).toEqual(publishedPaths)
  })

  it('keeps the skill endpoint table, the registry, and the reference files in sync', () => {
    const registryPaths = API_ENDPOINTS.flatMap((endpoint) =>
      endpoint.paths.map((apiPath) => ({ path: apiPath.path, reference: `endpoints/${endpoint.reference}` })),
    )
    const committed = readFileSync(skillFile, 'utf8')
    const stale = committed.replace(/(<!-- generated:endpoints:start -->)[\s\S]*?(<!-- generated:endpoints:end -->)/, '$1stale$2')
    expect(renderSkillFile(stale)).toBe(committed)
    expect(skillRows()).toEqual(registryPaths)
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
      expect(renderEndpointFile(endpoint, committed), endpoint.reference).toBe(committed)
    }
  })

  it('publishes the same endpoint paths in the built index', () => {
    const built = path.join(root, 'public', 'api', 'v1', 'index.json')
    if (!existsSync(built)) return
    const index = JSON.parse(readFileSync(built, 'utf8')) as { endpoints: Record<string, string> }
    expect(index.endpoints).toEqual(publishedPaths)
  })
})
