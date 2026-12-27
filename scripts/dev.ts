import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { watch } from 'node:fs'
import path from 'node:path'
import { buildCatalog, repoRoot } from './build-catalog.ts'
import { packageAllPosters } from './package-posters.ts'

/**
 * Forwards termination signals to the child, so stopping this wrapper (Ctrl+C
 * or an IDE stop button) also stops `nuxt dev` instead of orphaning it.
 */
const forwardSignals = (child: ChildProcess): void => {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => child.kill(signal))
}

/** Runs a child process with inherited stdio and resolves its exit code. */
const run = (file: string, args: string[]): Promise<number> =>
  new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: 'inherit', env: process.env })
    forwardSignals(child)
    child.on('error', reject)
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
  })

/** Packages poster previews, rebuilds the catalog and the API assets, then runs `nuxt dev`. */
await packageAllPosters()
// buildCatalog also writes the static API assets.
buildCatalog()

// Watch source directories only. Generated WebP and artwork writes trigger Vite
// reloads, but must never schedule another packaging pass.
let pending = new Set<string>()
let packaging = Promise.resolve()
let timer: ReturnType<typeof setTimeout> | undefined
/** Coalesces editor saves and serializes writes to the shared artwork index. */
const schedulePosters = (file: string): void => {
  pending.add(file)
  clearTimeout(timer)
  timer = setTimeout(() => {
    const batch = pending
    pending = new Set()
    packaging = packaging.then(async () => {
      await packageAllPosters(batch)
    }).catch((error) => console.error('Poster packaging failed', error))
  }, 200)
}
const originals = path.join(repoRoot(), 'public/posters/originals')
watch(originals, { persistent: false }, (_, name) => {
  if (name) schedulePosters(path.join(originals, name))
})
watch(path.join(repoRoot(), 'data'), { persistent: false }, (_, name) => {
  if (name === 'tour-posters.json') schedulePosters(path.join(repoRoot(), 'data', name))
})

// Use a fresh process so the API generator reads the saved JSON instead of the module cache.
let siteTimer: ReturnType<typeof setTimeout> | undefined
watch(path.join(repoRoot(), 'shared'), { persistent: false }, (_, name) => {
  if (name !== 'site.json') return
  clearTimeout(siteTimer)
  siteTimer = setTimeout(() => {
    try {
      execFileSync(process.execPath, ['--import', 'tsx', 'scripts/build-api.ts'], { stdio: 'inherit' })
    } catch (error) {
      console.error('Site link refresh failed', error)
    }
  }, 250)
})

const nuxt = path.join(repoRoot(), 'node_modules', 'nuxt', 'bin', 'nuxt.mjs')
// Keep the LAN code from the listen hook visible, without Nuxt's duplicate terminal overlay.
const args = process.argv.slice(2).filter(arg => arg !== '--')
process.exitCode = await run(process.execPath, [nuxt, 'dev', '--no-tui', '--no-qr', ...args])
