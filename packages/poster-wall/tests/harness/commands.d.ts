/**
 * Types for the custom browser commands defined in `vitest.config.ts`.
 *
 * Vitest resolves `commands.xxx()` at runtime from the config, so without this augmentation the
 * calls are untyped and a typo would only fail inside the browser. This file is a module (not a
 * global script) on purpose: only then does `declare module` *augment* `vitest/browser` instead of
 * shadowing it with a brand-new module that has no exports.
 */
import type { PerfSample, ResolutionTrial, SeenRequest } from './sessions'
import type { SystemLoadSnapshot } from '../../scripts/system-load-snapshot'
import type {} from 'vitest/browser'

export {}

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Starts recording this page's requests; safe to call from every test. */
    trackRequests(): Promise<void>
    /** Returns and clears the requests recorded since the last call. */
    drainRequests(): Promise<SeenRequest[]>
    /** Clears storage a previous test in the same file may have left behind. */
    clearStorage(): Promise<void>
    /** Opens a context at the requested screen density and reports the wall's backing ratio. */
    measureAtDensity(deviceScaleFactor: number): Promise<{
      density: number
      backing: number
      posters: number
    }>
    /** Records the frame rate across the camera states the performance report covers. */
    measurePerformance(): Promise<{
      samples: PerfSample[]
      report: string
      deviceScaleFactor: number
      minFps: number
    }>
    /** Compares the wall against 72 px artwork under an identical camera. */
    measureResolutionImpact(): Promise<{
      low: ResolutionTrial[]
      full: ResolutionTrial[]
      report: string
    }>
    /** Samples OS load / memory / top CPU on the host. */
    captureHostLoad(label: string): Promise<SystemLoadSnapshot>
    /** Writes Chrome lookahead bench JSON under `temp/`. */
    writeLookaheadReport(report: unknown): Promise<string>
    /** Host env for fill length / fps sweep / constrained mode. */
    getBenchFlags(): Promise<{
      fillSeconds: number
      fpsSweep: number[]
      constrained: boolean
      skipLive: boolean
    }>
  }
}
