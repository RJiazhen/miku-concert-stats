import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import type { Plugin } from 'vite'

const compress = promisify(gzip)

/** Installed on the lab dev server only. Never deploy the planner as a Worker endpoint. */
export const labAnimationApi = (): Plugin => ({
  name: 'poster-wall-lab-animation',
  configureServer: (server) => {
    let active: Promise<Worker> | undefined
    let sequence = 0
    const pending = new Map<number, {
      resolve: (data?: Buffer) => void
      reject: (error: Error) => void
    }>()

    /** Load Vite-only data here, then isolate the planner and its cache in one bounded heap. */
    const start = async () => {
      const [{ posters }, { slots }, { meta }] = await Promise.all(
        ['virtual:posters', 'virtual:portrait-slots', 'virtual:portrait-meta'].map(id => server.ssrLoadModule(id)),
      )
      const worker = new Worker(resolve(server.config.root, 'scripts/lab-worker.mjs'), {
        workerData: { posters, slots, meta },
        resourceLimits: { maxOldGenerationSizeMb: 768 },
      })
      const current = active
      /** Reject outstanding requests once, allowing a fresh worker on the next request. */
      const fail = (error: Error) => {
        if (active !== current) return
        active = undefined
        for (const task of pending.values()) task.reject(error)
        pending.clear()
      }
      worker.on('error', fail)
      worker.on('exit', code => fail(new Error('Animation worker exited: ' + code)))
      worker.on('message', ({ id, data, error }) => {
        const task = pending.get(id)
        pending.delete(id)
        if (error) task?.reject(new Error(error))
        else task?.resolve(data && Buffer.from(data.buffer, data.byteOffset, data.byteLength))
      })
      return worker
    }

    /** Route each response back to the requesting preview. */
    const run = async (message: object) => {
      const worker = await (active ??= start().catch(error => { active = undefined; throw error }))
      return new Promise<Buffer | undefined>((resolve, reject) => {
        const id = ++sequence
        worker.postMessage({ id, ...message })
        pending.set(id, { resolve, reject })
      })
    }

    /** Reload planner code on edits and release its heap when Vite stops. */
    const stop = () => { void active?.then(worker => worker.terminate(), () => {}) }
    server.httpServer?.once('close', stop)
    server.watcher.on('change', file => {
      if (/\/(src|scripts)\/.*\.(ts|mjs)$/.test(file)) stop()
    })
    server.middlewares.use('/api/lab/animation', async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      try {
        const url = new URL(req.url ?? '/', 'http://localhost')
        let data: Buffer
        if (req.method === 'POST' && url.pathname === '/') {
          let body = ''
          for await (const part of req) {
            body += part
            if (body.length > 32768) { res.writeHead(413).end(); return }
          }
          const form = JSON.parse(body)
          if (!form || typeof form !== 'object' || Array.isArray(form)) { res.writeHead(400).end(); return }
          const result = await run({ form })
          if (!result) throw new Error('Empty animation plan')
          data = result
          res.setHeader('Content-Type', 'application/json')
        } else if (req.method === 'GET') {
          const match = /^\/([a-f0-9-]+)\/(\d+)$/.exec(url.pathname)
          const block = match && await run({ args: [match[1]!, Number(match[2]), url.searchParams.has('all'), url.searchParams.has('single')] })
          if (!block) { res.writeHead(410).end(); return }
          data = block
          res.setHeader('Content-Type', 'application/octet-stream')
        } else { res.writeHead(405).end(); return }
        if (req.headers['accept-encoding']?.includes('gzip')) {
          data = await compress(data, { level: 1 })
          res.setHeader('Content-Encoding', 'gzip')
        }
        res.end(data)
      } catch (error) {
        res.statusCode = error instanceof SyntaxError ? 400 : 500
        res.end(error instanceof Error ? error.message : String(error))
      }
    })
  },
})
