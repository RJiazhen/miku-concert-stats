/**
 * Holds background CPU + memory pressure for constrained benches.
 *
 * ```
 * pnpm exec tsx scripts/bench-host-pressure.ts --cpus 4 --mem-mb 2048 --seconds 0
 * ```
 * `--seconds 0` keeps pressure until SIGINT/SIGTERM (used by the browser bench wrapper).
 */

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

type PressureOptions = {
  cpus: number
  memMb: number
  seconds: number
}

/**
 * Parses CLI flags.
 *
 * @param argv Process args
 */
const parseOptions = (argv: readonly string[]): PressureOptions => {
  const numberFlag = (key: string, fallback: number): number => {
    const index = argv.indexOf(`--${key}`)
    if (index < 0) return fallback
    const raw = Number(argv[index + 1])
    return Number.isFinite(raw) ? raw : fallback
  }
  return {
    cpus: Math.max(0, Math.floor(numberFlag('cpus', 4))),
    memMb: Math.max(0, Math.floor(numberFlag('mem-mb', 2048))),
    seconds: Math.max(0, numberFlag('seconds', 0)),
  }
}

/**
 * Busy-loop worker body (runs inside Worker).
 */
const runCpuWorker = (): void => {
  const endAt = typeof workerData?.endAt === 'number' ? workerData.endAt : 0
  let sink = 0
  for (;;) {
    for (let step = 0; step < 50_000; step += 1) sink += Math.sqrt(step + sink * 0.0001)
    if (endAt > 0 && Date.now() >= endAt) break
  }
  void sink
  parentPort?.postMessage('done')
}

if (!isMainThread) {
  runCpuWorker()
} else {
  /**
   * Entry: allocate memory + spawn CPU workers.
   */
  const main = async (): Promise<void> => {
    const options = parseOptions(process.argv.slice(2))
    const endAt = options.seconds > 0 ? Date.now() + options.seconds * 1000 : 0
    const slabs: ArrayBuffer[] = []
    const slabBytes = 16 * 1024 * 1024
    const targetBytes = options.memMb * 1024 * 1024
    while (slabs.reduce((sum, slab) => sum + slab.byteLength, 0) + slabBytes <= targetBytes) {
      slabs.push(new ArrayBuffer(slabBytes))
    }
    console.log(
      `host-pressure: cpus=${options.cpus} memMb≈${(slabs.length * slabBytes) / (1024 * 1024)} `
      + `seconds=${options.seconds || 'until-signal'}`,
    )
    const workers: Worker[] = []
    for (let index = 0; index < options.cpus; index += 1) {
      workers.push(
        new Worker(new URL(import.meta.url), {
          workerData: { endAt },
        }),
      )
    }
    /**
     * Stops workers and drops slabs.
     */
    const shutdown = async (): Promise<void> => {
      await Promise.all(workers.map(async (worker) => {
        await worker.terminate()
      }))
      slabs.length = 0
    }
    process.on('SIGINT', () => {
      void shutdown().finally(() => process.exit(0))
    })
    process.on('SIGTERM', () => {
      void shutdown().finally(() => process.exit(0))
    })
    if (options.seconds > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, options.seconds * 1000 + 250)
      })
      await shutdown()
      return
    }
    await new Promise<void>(() => {
      /* hold until signal */
    })
  }

  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
