import type { z } from 'zod'
import type { ResourceContext } from './build-api.ts'
import type { PublicContract } from '../shared/public-contract.ts'

/** The file path supplies the public URL. Detail resources emit one body per id. */
export interface Resource extends Omit<PublicContract, 'query'> {
  key: string
  reference: string
  listed?: boolean
  id?: z.ZodString | z.ZodNumber
  build: (context: ResourceContext) => Iterable<{ id?: string | number; body: unknown }>
}
