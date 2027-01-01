import { execFileSync } from 'node:child_process'
import { watch } from 'node:fs'
import { resolve } from 'node:path'
import { defineNuxtModule } from '@nuxt/kit'

/** Re-import route modules in a fresh process on setup and after route edits. */
export default defineNuxtModule({
  meta: { name: 'public-api' },
  /** Generate at startup and dispose the development watcher on shutdown. */
  setup: (_options, nuxt) => {
    const cwd = nuxt.options.rootDir
    /** Fail the build on invalid contracts or examples. */
    const generate = (rebuildAssets = false) => {
      if (rebuildAssets) {
        execFileSync(process.execPath, ['--import', 'tsx', 'scripts/build-api.ts'], { cwd, stdio: 'inherit' })
      }
      execFileSync(process.execPath, ['--import', 'tsx', 'scripts/build-skill-docs.ts'], { cwd, stdio: 'inherit' })
    }
    generate()
    if (!nuxt.options.dev) return
    let assetsChanged = false
    let timer: ReturnType<typeof setTimeout>
    /** Coalesce writes from editor saves and skip the generated manifest. */
    const schedule = (_event: string, file: string | null) => {
      if (file && !/\.(ts|md|md\.in)$/.test(file)) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        try {
          generate(assetsChanged)
          assetsChanged = false
        } catch (error) {
          console.error('Public API generation failed', error)
        }
      }, 150)
    }
    const watchers = ['server/api/v1', 'scripts/skill-templates'].map((dir) => watch(resolve(cwd, dir), schedule))
    watchers.push(
      watch(resolve(cwd, 'scripts/resources'), { recursive: true }, (event, file) => {
        assetsChanged = true
        schedule(event, file)
      }),
    )
    nuxt.hook('close', () => {
      clearTimeout(timer)
      for (const watcher of watchers) watcher.close()
    })
  },
})
