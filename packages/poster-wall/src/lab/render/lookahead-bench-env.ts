/**
 * Browser environment snapshot for lookahead benches (no Node imports).
 */

/** In-page hints about device + tab visibility. */
export type BrowserEnvSnapshot = {
  userAgent: string
  hardwareConcurrency: number
  deviceMemoryGb: number | null
  devicePixelRatio: number
  jsHeapUsedMb: number | null
  jsHeapTotalMb: number | null
  visibilityState: string
  headedHint: string
}

/**
 * Reads browser environment from `globalThis` (call inside the page / browser test).
 */
export const readBrowserEnvSnapshot = (): BrowserEnvSnapshot => {
  const nav = globalThis.navigator as Navigator & { deviceMemory?: number }
  const perf = globalThis.performance as Performance & {
    memory?: { usedJSHeapSize: number; totalJSHeapSize: number }
  }
  const memory = perf.memory
  return {
    userAgent: nav.userAgent ?? '',
    hardwareConcurrency: nav.hardwareConcurrency || 0,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    devicePixelRatio: globalThis.devicePixelRatio || 1,
    jsHeapUsedMb: memory ? Math.round(memory.usedJSHeapSize / (1024 * 1024)) : null,
    jsHeapTotalMb: memory ? Math.round(memory.totalJSHeapSize / (1024 * 1024)) : null,
    visibilityState: globalThis.document?.visibilityState ?? 'unknown',
    headedHint:
      globalThis.document?.visibilityState === 'visible'
        ? 'Document visible — closer to a foreground tab user.'
        : 'Document not visible — background tab throttling may apply.',
  }
}
