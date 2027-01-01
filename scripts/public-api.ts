import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { require as load } from 'tsx/cjs/api'
import type { Resource } from './resource.ts'
import { z } from 'zod'
import type { PublicContract } from '../shared/public-contract.ts'

import { SITE_URL } from '../shared/site.ts'
import { constraints, schemaType, type Property } from './skill-schema.ts'

type ObjectSchema = { properties: Record<string, Property>; required?: string[] }

/** Export the wire format, before query transforms and after response validation. */
const schemaFor = (object: PublicContract['query'], direction: 'input' | 'output') =>
  object['~standard'].jsonSchema[direction]({ target: 'draft-2020-12' }) as ObjectSchema

/** Convert one route into a GET operation with a checked example. */
const operation = (name: string, contract: PublicContract, resource?: Resource) => {
  const query = schemaFor(contract.query, 'input')
  const schema = schemaFor(contract.response, 'output')
  const example = contract.response.parse(contract.example)
  const parameters = Object.entries(query.properties).map(([key, property]) => {
    // Input transforms can discard examples during JSON Schema export.
    const examples = property.examples ?? contract.query.shape[key].meta()?.examples
    return {
      name: key,
      in: 'query',
      required: query.required?.includes(key) ?? false,
      description: property.description,
      schema: property,
      example: examples?.[0],
    }
  })
  if (resource?.id) {
    const property = schemaFor(z.object({ id: resource.id }), 'input').properties.id
    parameters.push({
      name: 'id',
      in: 'path',
      required: true,
      description: property.description,
      schema: property,
      example: property.examples?.[0],
    })
  }
  const errors = Object.fromEntries(
    Object.entries(contract.errors ?? {}).map(([code, error]) => [
      code,
      { description: error.cause, 'x-fix': error.fix },
    ]),
  )
  return {
    operationId: name,
    summary: contract.summary,
    parameters,
    'x-listed': resource?.listed ?? true,
    'x-reference': contract.reference ?? name,
    'x-query-template': contract.queryTemplate,
    responses: { ...errors, '200': { description: 'Success', content: { 'application/json': { schema, example } } } },
  }
}

type Operation = ReturnType<typeof operation>

/**
 * The resource directory mirrors the public URL tree. Only *.json.ts modules can publish assets.
 */
export const discoverResources = (directory: string): Map<string, Resource> => {
  const result = new Map<string, Resource>()
  for (const file of readdirSync(directory, { recursive: true, encoding: 'utf8' }).sort()) {
    if (!file.endsWith('.json.ts')) continue
    const resource: Resource = load(join(directory, file), import.meta.url).default
    const route = file.replaceAll('\\', '/').slice(0, -3)
    if (
      !/^(?:[a-z-]+\/)*(?:[a-z-]+|\[id\])\.json$/.test(route) ||
      route === 'openapi.json' ||
      route.includes('[id]') !== Boolean(resource.id) ||
      !/^[a-z-]+$/.test(resource.reference)
    ) {
      throw new Error('Invalid resource: ' + file)
    }
    result.set('/api/v1/' + route.replace('[id]', '{id}'), resource)
  }
  return result
}

/** Only import explicitly opted-in flat GET files under the public v1 directory. */
export const discover = (directory: string, assets = new Map<string, Resource>()) => {
  const paths: Record<string, { get: Operation }> = {}
  for (const [url, asset] of assets) {
    paths[url] = { get: operation(asset.key, { ...asset, query: z.object({}) }, asset) }
  }
  for (const file of readdirSync(directory).sort()) {
    if (!file.endsWith('.get.ts')) continue
    const source = join(directory, file)
    if (!/^\s*export\s+const\s+publicApi\b/m.test(readFileSync(source, 'utf8'))) continue
    const route = load(source, import.meta.url)
    if (!route.publicApi || typeof route.default !== 'function') continue
    const name = file.slice(0, -'.get.ts'.length)
    if (!/^[a-z-]+$/.test(name) || !/^[a-z-]+$/.test(route.publicApi.reference ?? name))
      throw new Error('Invalid public route or reference: ' + file)
    paths['/api/v1/' + name] = { get: operation(name, route.publicApi) }
  }
  const ids = Object.values(paths).map(({ get }) => get.operationId)
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate public operation id')
  return {
    openapi: '3.1.0',
    servers: [{ url: SITE_URL }],
    info: { title: 'Concert stats — schema-backed routes', version: '1' },
    paths,
  }
}

/**
 * Expand examples only for declared parameters. Optional filters can conflict,
 * so only use them when the operation includes them in its query template.
 */
const examplePath = (url: string, get: Operation): string => {
  const template = new URLSearchParams(get['x-query-template'])
  const query = new URLSearchParams()
  for (const param of get.parameters) {
    const literal = template.get(param.name)
    if (!param.required && literal === null) continue
    const value = literal !== null && !literal.includes('{') ? literal : (param.example ?? param.schema.default)
    if (value === undefined) continue
    if (param.in === 'path') url = url.replace('{' + param.name + '}', encodeURIComponent(String(value)))
    else query.set(param.name, String(value))
  }
  return url + (query.size ? '?' + query : '')
}

/** Render wire parameters and response fields from the published operation. */
const project = (url: string, get: Operation) => {
  const { schema, example } = get.responses['200'].content['application/json']
  return {
    key: get.operationId,
    summary: get.summary,
    published: get['x-listed'],
    example,
    schema,
    request: examplePath(url, get),
    path: url + (get['x-query-template'] ? '?' + get['x-query-template'] : ''),
    params: get.parameters.map((param) => ({
      name: param.in === 'path' ? param.name + ' (path)' : param.name,
      type: schemaType(param.schema),
      default: param.required ? 'required' : String(param.schema.default ?? 'omitted'),
      description: [param.description, constraints(param.schema)].filter(Boolean).join(' '),
      example: String(param.example ?? param.schema.default ?? ''),
    })),
    fields: Object.entries(schema.properties).map(([name, field]) => ({
      name,
      type: schemaType(field),
      required: schema.required?.includes(name) ?? false,
      meaning: field.description ?? '',
    })),
    errors: Object.entries(get.responses).flatMap(([status, value]) =>
      'x-fix' in value ? [{ status, cause: value.description, fix: String(value['x-fix']) }] : [],
    ),
  }
}

export type ApiPath = ReturnType<typeof project>
export type ApiEndpoint = {
  reference: string
  skillName: string
  title: string
  description: string
  paths: ApiPath[]
}

/** Group related operations without a second list of endpoint paths. */
export const endpointsFor = (document: ReturnType<typeof discover>): ApiEndpoint[] => {
  const groups = new Map<string, ApiEndpoint>()
  for (const [url, { get }] of Object.entries(document.paths)) {
    const name = get['x-reference']
    const group: ApiEndpoint = groups.get(name) ?? {
      reference: name + '.md',
      skillName: 'query-concert-stats-' + name,
      title: name[0].toUpperCase() + name.slice(1),
      description: '',
      paths: [],
    }
    group.paths.push(project(url, get))
    group.description = JSON.stringify(group.paths.map((path) => path.summary).join('. '))
    groups.set(name, group)
  }
  return [...groups.values()]
}

export const resources = discoverResources(fileURLToPath(new URL('./resources/', import.meta.url)))
export const openApi = discover(fileURLToPath(new URL('../server/api/v1/', import.meta.url)), resources)
export const API_ENDPOINTS = endpointsFor(openApi)

/** Keep the historical index keys and omit the index itself. */
export const apiEndpointPaths = (): Record<string, string> =>
  Object.fromEntries(
    API_ENDPOINTS.flatMap((group) =>
      group.paths.filter((route) => route.published).map((route) => [route.key, route.path]),
    ),
  )
