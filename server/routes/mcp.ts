import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { defineEventHandler, toWebRequest } from 'h3'
import { SITE_HOSTS } from '../../shared/site.ts'
import { fetchConcertApi } from '../lib/concert-api.ts'
import { createConcertServer } from '../../packages/mcp/src/server.ts'

/** Give each POST its own server and transport so Worker requests share no session state. */
export default defineEventHandler(async (event) => {
  const request = toWebRequest(event)
  const url = new URL(request.url)
  const local = import.meta.dev && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const origin = request.headers.get('origin')
  if ((!local && !SITE_HOSTS.includes(url.hostname)) || (origin && origin !== url.origin)) {
    return new Response(null, { status: 403 })
  }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })

  const server = createConcertServer((path, params) => fetchConcertApi(event, path, params))
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true,
  })
  await server.connect(transport)
  try {
    return await transport.handleRequest(request)
  } finally {
    await server.close()
  }
})
