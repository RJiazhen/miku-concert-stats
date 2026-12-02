import vue from '@vitejs/plugin-vue'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [vue() as never],
  resolve: {
    alias: {
      '~': path.join(root, 'app'),
      '~~': root,
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // The catalog-backed tests (homepage, timeline, song-titles, catalog) each rebuild the whole
    // committed catalog, so they take seconds on their own and much longer while every test file
    // runs in parallel. Vitest's 5 s default turned that normal contention into timeouts; these
    // bounds still fail a genuine hang.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // 77 files spawn workers faster than the catalog builds can use them. Capping the pool keeps
    // one heavy suite from starving the others, which is what produced the timeouts.
    maxWorkers: 4,
  },
})
