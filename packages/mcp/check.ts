import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { API_ENDPOINTS } from '../../shared/api-endpoints.ts'
import metadata from './package.json' with { type: 'json' }

// Exercise the installed binary without relying on production availability.
const fixture = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  if (req.method === 'GET' && req.url === '/api/v1/search?q=%E3%83%A1%E3%83%AB%E3%83%88') {
    res.end(JSON.stringify({ songs: [{ id: 1322, name: 'メルト' }] }))
    return
  }
  res.writeHead(404).end('{}')
})
fixture.listen(0, '127.0.0.1')
await once(fixture, 'listening')
const address = fixture.address()
assert.ok(address && typeof address === 'object')
const client = new Client({ name: 'installed-package-test', version: '1' })
try {
  await client.connect(new StdioClientTransport({
    command: process.argv[2]!,
    env: { MCS_API_ORIGIN: `http://127.0.0.1:${address.port}` },
  }))
  assert.equal(client.getServerVersion()?.version, metadata.version)
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(t => t.name).sort(), API_ENDPOINTS.flatMap(e => e.paths.map(p => p.key)).sort())
  assert.ok(tools.every(tool => tool.annotations?.readOnlyHint))
  const result = await client.callTool({ name: 'search', arguments: { q: 'メルト' } })
  const [block] = result.content as Array<{ text: string }>
  assert.equal(JSON.parse(block!.text).songs[0].id, 1322)
  for (const [name, args] of Object.entries({ song: { id: 999999 }, tour: { id: '../x' }, search: {} })) {
    assert.equal((await client.callTool({ name, arguments: args })).isError, true)
  }
  console.log(`Verified installed CLI v${metadata.version} with ${tools.length} tools`)
} finally {
  await client.close()
  fixture.close()
}
