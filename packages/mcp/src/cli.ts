#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createConcertServer } from './server.ts'

const origin = new URL(process.env.MCS_API_ORIGIN ?? 'https://mcs.rjiazhen.top')
if (!['http:', 'https:'].includes(origin.protocol) || origin.href !== origin.origin + '/') {
  throw new Error('MCS_API_ORIGIN must be a site origin without a path or credentials')
}

/** Fetch only registry-defined public API paths. Never follow off-site redirects. */
const read = async (path: string, params: URLSearchParams) => {
  const url = new URL(path, origin)
  url.search = params.toString()
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!response.ok) {
    const message = response.status === 400 ? (await response.json().catch(() => null))?.message : undefined
    throw Object.assign(new Error(message || 'Check the query parameters.'), { statusCode: response.status })
  }
  return response.json()
}

await createConcertServer(read).connect(new StdioServerTransport())
