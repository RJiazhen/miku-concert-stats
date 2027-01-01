/** JSON Schema vocabulary used by the public route and resource contracts. */
export type Property = {
  type?: string | string[]
  description?: string
  examples?: unknown[]
  default?: unknown
  enum?: unknown[]
  properties?: Record<string, Property>
  required?: string[]
  items?: Property | boolean
  prefixItems?: Property[]
  anyOf?: Property[]
  oneOf?: Property[]
  additionalProperties?: Property | boolean
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  pattern?: string
}

/** Distinguish nullable values, alternate row shapes and positional tuples. */
export const schemaType = (schema: Property): string => {
  if (schema.enum) return schema.enum.join(' / ')
  const alternatives = schema.anyOf ?? schema.oneOf
  if (alternatives) return [...new Set(alternatives.map(schemaType))].join(' or ')
  if (schema.prefixItems) return '[' + schema.prefixItems.map(schemaType).join(', ') + ']'
  if (schema.type === 'array' && typeof schema.items === 'object') return 'array of ' + schemaType(schema.items)
  if (typeof schema.additionalProperties === 'object') return 'map of ' + schemaType(schema.additionalProperties)
  return Array.isArray(schema.type) ? schema.type.join(' or ') : (schema.type ?? 'any')
}

/** Include exported input constraints without repeating defaults or examples. */
export const constraints = (schema: Property): string => {
  const rules = []
  if (schema.minLength !== undefined) rules.push('min length ' + schema.minLength)
  if (schema.maxLength !== undefined) rules.push('max length ' + schema.maxLength)
  if (schema.minimum !== undefined) rules.push('min ' + schema.minimum)
  if (schema.maximum !== undefined) rules.push('max ' + schema.maximum)
  if (schema.pattern) rules.push('`' + schema.pattern + '`')
  return rules.join(', ')
}

/** Walk all object positions, including array items and separate union branches. */
export function* objects(
  schema: Property,
  prefix = '',
): Generator<{ path: string; fields: Record<string, Property>; required: Set<string> }> {
  if (schema.properties) {
    yield { path: prefix, fields: schema.properties, required: new Set(schema.required) }
    for (const [name, field] of Object.entries(schema.properties)) {
      yield* objects(field, prefix ? prefix + '.' + name : name)
    }
  }
  if (typeof schema.items === 'object') yield* objects(schema.items, prefix + '[]')
  for (const branch of schema.anyOf ?? schema.oneOf ?? []) yield* objects(branch, prefix)
}
