/**
 * Types for the `virtual:assembly-cache-key` module.
 *
 * Build-time fingerprint of posters + mosaic target for stream prebake IDB.
 */
declare module 'virtual:assembly-cache-key' {
  /** IDB blob layout / bake contract version. */
  export const assemblyCacheSchema: number
  /** Hex content fingerprint (sha1) from Vite plugin — not computed in the browser. */
  export const assemblyContentFingerprint: string
}
