import type { z } from 'zod'

/** Export publicApi on a GET route to opt in to publication. */
export interface PublicContract {
  summary: string
  query: z.ZodObject
  response: z.ZodObject
  example: unknown
  reference?: string
  queryTemplate?: string
  errors?: Record<string, { cause: string; fix: string }>
}
