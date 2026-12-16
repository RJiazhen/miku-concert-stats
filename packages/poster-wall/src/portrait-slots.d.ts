/**
 * Types for the `virtual:portrait-slots` module.
 *
 * Hand-written and committed for the same reason as the other two virtual modules: the module only
 * exists while Vite runs, so a fresh clone still type-checks.
 */
declare module 'virtual:portrait-slots' {
  import type { SlotPlan } from '../scripts/mosaic'

  /** The finished picture divided into slots, with the level each one belongs to. */
  export const slots: SlotPlan
}

declare module 'virtual:wall-frames' {
  export const url: string
  export const bytes: number
}
