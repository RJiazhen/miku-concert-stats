/**
 * Captures host load around a bench so reports reflect real-user-like contention.
 *
 * Samples OS load average, memory pressure, and a short `ps` top-CPU peek (macOS/Linux).
 */

import { cpus, freemem, loadavg, platform, arch, totalmem } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** One moment’s machine + process pressure. */
export type SystemLoadSnapshot = {
  at: string
  label: string
  platform: string
  arch: string
  cpuCount: number
  cpuModel: string
  /** 1 / 5 / 15 minute load averages. */
  loadAvg: [number, number, number]
  /** loadAvg[0] / cpuCount — >~0.7 means busy for interactive use. */
  loadPerCpu: number
  totalMemMb: number
  freeMemMb: number
  usedMemPct: number
  /** Top CPU processes (best-effort). */
  topCpu: Array<{ pid: string; cpu: string; command: string }>
  note: string
}

/**
 * Best-effort top CPU rows via `ps`.
 */
const sampleTopCpu = async (): Promise<SystemLoadSnapshot['topCpu']> => {
  try {
    const { stdout } = await execFileAsync('ps', ['-Ao', 'pid,%cpu,comm', '-r'], {
      timeout: 2000,
      maxBuffer: 256_000,
    })
    return stdout
      .split('\n')
      .slice(1, 9)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^(\d+)\s+([\d.]+)\s+(.+)$/)
        if (match === null) return { pid: '?', cpu: '?', command: line }
        return { pid: match[1]!, cpu: match[2]!, command: match[3]!.slice(0, 80) }
      })
  } catch {
    return []
  }
}

/**
 * Takes one load snapshot.
 *
 * @param label Phase name (before / after / mid)
 */
export const captureSystemLoad = async (label: string): Promise<SystemLoadSnapshot> => {
  const list = cpus()
  const avg = loadavg() as [number, number, number]
  const total = totalmem()
  const free = freemem()
  const topCpu = await sampleTopCpu()
  const loadPerCpu = avg[0] / Math.max(1, list.length)
  return {
    at: new Date().toISOString(),
    label,
    platform: platform(),
    arch: arch(),
    cpuCount: list.length,
    cpuModel: list[0]?.model?.trim() || 'unknown',
    loadAvg: avg,
    loadPerCpu,
    totalMemMb: Math.round(total / (1024 * 1024)),
    freeMemMb: Math.round(free / (1024 * 1024)),
    usedMemPct: Math.round(((total - free) / total) * 1000) / 10,
    topCpu,
    note:
      loadPerCpu > 0.85
        ? 'Host is busy (load/cpu > 0.85); numbers may be worse than a quiet machine, closer to a multitasking user.'
        : loadPerCpu < 0.2
          ? 'Host is unusually idle; real users often have higher background load.'
          : 'Host load looks moderate.',
  }
}
