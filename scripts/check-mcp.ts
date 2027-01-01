import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { API_ENDPOINTS } from '../shared/api-endpoints.ts'

const url = new URL(process.argv.at(-1)!)
const client = new Client({ name: 'concert-smoke', version: '1.0.0' })

/** Run through the real transport and reject unexpected tool failures. */
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args })
  assert.ok(!result.isError, JSON.stringify(result.content))
  const [block] = result.content as Array<{ type: string, text: string }>
  assert.equal(block.type, 'text')
  return JSON.parse(block.text)
}

try {
  await client.connect(new StreamableHTTPClientTransport(url))
  assert.equal(client.getServerVersion()?.name, 'miku-concert-stats')
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(tool => tool.name).sort(), API_ENDPOINTS.flatMap(e => e.paths.map(p => p.key)).sort())
  assert.ok(tools.every(tool => tool.annotations?.readOnlyHint))

  const { songs } = await call('search', { q: 'メルト' })
  assert.equal((await call('song', { id: songs[0].id })).song.nameEn, 'Melt')
  const { performances } = await call('performances', { q: 'Magical Mirai 2024 Tokyo', limit: 1 })
  assert.equal(performances.length, 1)
  const id = performances[0].id
  assert.equal((await call('setlist', { id, show: '1' })).performanceId, id)
  const examples = {
    rank: { mode: 'event', limit: 2, series: '81' }, debuts: { year: 2024 },
    timeline: { yearFrom: 2024, yearTo: 2024, includePerformances: false },
    performance: { id }, producer: { id: 'a45' }, tour: { id: 'magical-mirai-2024' }, seriesDetail: { id: 81 },
    filters: {}, index: {}, series: {}, songs: {}, cities: {}, tours: {}, producers: {}, qualityReport: {}, setlistDifferences: {},
  }
  for (const [name, args] of Object.entries(examples)) assert.ok(await call(name, args))
  for (const [name, args] of Object.entries({
    search: {}, rank: { mode: 'bad' }, song: { id: 99999999 }, tour: { id: '../x' }, unknown: {},
  })) {
    assert.equal((await client.callTool({ name, arguments: args })).isError, true, name)
  }
  assert.equal((await fetch(url, { method: 'POST', headers: { Origin: 'https://invalid.example' } })).status, 403)
  console.log(`Verified ${tools.length} read-only tools at ${url}`)
} finally {
  await client.close()
}
