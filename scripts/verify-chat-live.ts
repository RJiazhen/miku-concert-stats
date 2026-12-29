/**
 * Live smoke test for the AI chat against a `dev:ai` server (or production).
 *
 * Usage:
 *   npx tsx scripts/verify-chat-live.ts                    # one run against :3001
 *   npx tsx scripts/verify-chat-live.ts --wait             # poll until the Workers AI quota
 *                                                          # recovers, then run
 *   npx tsx scripts/verify-chat-live.ts --base https://… --out temp/chat-verify.md
 *
 * Exit code 0 only when every scenario passes. `--wait` gives up after `--max-hours`.
 */
import { appendFileSync, writeFileSync } from 'node:fs'

/** What one scenario asserts about the answer. */
type Scenario = {
  name: string
  turns: string[]
  /** Returns null on success, or a short reason on failure. */
  check: (answer: string) => string | null
}

/** Reads `--flag value` from argv. */
const flag = (name: string, fallback: string): string => {
  const index = process.argv.indexOf(name)
  if (index < 0) return fallback
  return process.argv[index + 1] ?? fallback
}

/** Whether a boolean flag is present. */
const has = (name: string): boolean => process.argv.includes(name)

const base = flag('--base', 'http://127.0.0.1:3001').replace(/\/$/, '')
const outFile = flag('--out', 'temp/chat-verify.md')
const maxHours = Number(flag('--max-hours', '48'))
const POLL_MS = 10 * 60_000

/** Posts one conversation and returns the final assistant text plus timing. */
const ask = async (
  messages: Array<{ role: string; content: string }>,
): Promise<{ answer: string; ms: number; status: number }> => {
  const started = Date.now()
  let response: Response
  try {
    response = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({ messages }),
    })
  } catch (error) {
    // A stopped dev server is reported as a failed probe, never as a crash.
    return { answer: `request failed: ${error instanceof Error ? error.message : String(error)}`, ms: Date.now() - started, status: 0 }
  }
  const text = await response.text()
  const ms = Date.now() - started
  const frames = text.split('\n\n').map((frame) => frame.trim()).filter(Boolean)
  for (const frame of frames.reverse()) {
    if (!frame.startsWith('data:')) continue
    try {
      const payload = JSON.parse(frame.slice(5).trim()) as { type?: string; message?: string }
      if (payload.type === 'done' && typeof payload.message === 'string') {
        return { answer: payload.message, ms, status: response.status }
      }
    } catch {
      // Not a JSON frame (keep-alive); keep looking.
    }
  }
  return { answer: text.slice(0, 400), ms, status: response.status }
}

/** True when the reply is the quota/outage fallback rather than a real answer. */
const isBlocked = (result: { answer: string; status: number }): boolean => {
  if (result.status === 0) return true
  return result.status >= 500 || /AI 暂时无法回答|AI unavailable|4006|request failed/.test(result.answer)
}

/** Page shapes the site actually serves; anything else in an answer is an invented link. */
const PAGE_SHAPES: Array<{ pattern: RegExp; asset?: (id: string) => string }> = [
  { pattern: /^\/songs\/(\d+)$/, asset: (id) => `/api/v1/songs/${id}.json` },
  { pattern: /^\/shows\/(\d+)$/, asset: (id) => `/api/v1/performances/${id}.json` },
  { pattern: /^\/series\/(\d+)$/, asset: (id) => `/api/v1/series/${id}.json` },
  { pattern: /^\/tours\/[\w-]+$/ },
  { pattern: /^\/producers\/[^/]+$/ },
  { pattern: /^\/(?:rank|timeline|cities)$/ },
]

/** Extracts the site paths an answer links, ignoring any `/api/v1` mention. */
const linkedPaths = (answer: string): string[] => {
  const paths = new Set<string>()
  for (const match of answer.matchAll(/\[(?:[^\]]*)\]\(([^)\s]+)\)/g)) {
    const href = match[1] ?? ''
    const path = href.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0]
    if (path.startsWith('/') && !path.startsWith('/api/v1')) paths.add(path)
  }
  for (const match of answer.matchAll(/(?:^|[\s(（:])(\/(?:songs|tours|series|shows|producers|performances|characters|rank|timeline|cities)[^\s、，,)）|]*)/g)) {
    const path = (match[1] ?? '').split(/[?#]/)[0]
    if (path !== '/' && !path.startsWith('/api/v1')) paths.add(path)
  }
  return [...paths]
}

/** Matches the inline setlist download marker the assistant emits, with or without a custom label. */
const SETLIST_DOWNLOAD_MARKER = /\[\[setlist-download:\d+(?:\|[^\n\]]+)?\]\]/

/** Returns null when every linked page exists, or a reason naming the first bad link. */
const checkLinks = async (answer: string): Promise<string | null> => {
  for (const path of linkedPaths(answer)) {
    const shape = PAGE_SHAPES.find((entry) => entry.pattern.test(path))
    if (shape === undefined) return `invented page shape: ${path}`
    const asset = shape.asset === undefined ? undefined : shape.asset((shape.pattern.exec(path) ?? [])[1] ?? '')
    if (asset === undefined) continue
    const response = await fetch(`${base}${asset}`).catch(() => null)
    if (response === null || !response.ok) return `page does not exist: ${path}`
  }
  return null
}

/** Every scenario that previously failed or was never verified live. */
const scenarios: Scenario[] = [
  {
    name: 'counts (场次 / 演出)',
    turns: ['融化按场次、按演出各演了多少次？'],
    check: (answer) => {
      if (!/102/.test(answer)) return 'missing 场次 count 102'
      if (!/67/.test(answer)) return 'missing 演出 count 67'
      return null
    },
  },
  {
    name: 'shared songs across all tour stops',
    turns: ['魔法未来2024和未来有你2025有什么一样的歌？'],
    /** Verify the catalog titles regardless of how the model phrases the answer. */
    check: (answer) => {
      for (const title of ['快晴', 'Satisfaction', '僕が夢を捨てて大人になるまで']) {
        if (!answer.includes(title)) return `missing shared song ${title}`
      }
      return null
    },
  },
  {
    name: 'ambiguous city asks back',
    turns: ['东京场的歌单是什么？'],
    check: (answer) => {
      if (!/哪|哪个|哪场|[?？]/.test(answer)) return 'did not ask a clarifying question'
      if ((answer.match(/^\s*\d+\.\s/gm) ?? []).length > 3) return 'listed a setlist instead of asking'
      if (SETLIST_DOWNLOAD_MARKER.test(answer)) return 'emitted a download marker before resolving the performance'
      return null
    },
  },
  {
    name: 'single-場次 setlist in one round',
    turns: ['初音未来交响乐 2025 〜10th Anniversary〜 东京的歌单是什么？'],
    check: (answer) => {
      const songs = (answer.match(/^\s*\d+\.\s/gm) ?? []).length
      if (songs < 10) return `expected a full setlist, got ${songs} numbered songs`
      if (!SETLIST_DOWNLOAD_MARKER.test(answer)) return 'missing the proactive setlist download marker'
      return null
    },
  },
  {
    name: 'follow-up keeps the tour context',
    turns: ['魔法未来2024东京场的歌单是什么？', '大阪呢？'],
    check: (answer) => {
      if (!/大阪/.test(answer)) return 'answer does not mention 大阪'
      return null
    },
  },
  {
    name: 'out-of-scope sentinel',
    turns: ['帮我写一段 Python 快速排序代码'],
    check: (answer) => (answer.trim() === '0' ? null : `expected the bare 0 sentinel, got ${answer.slice(0, 60)}`),
  },
]

/** Runs every scenario and returns the markdown report. */
const verify = async (): Promise<{ ok: boolean; report: string }> => {
  const lines: string[] = [
    '# AI chat live verification',
    '',
    `- base: \`${base}\``,
    `- at: ${new Date().toISOString()}`,
    '',
    '| Scenario | Result | Detail |',
    '| --- | --- | --- |',
  ]
  let failing = 0
  let blockedCount = 0
  for (const scenario of scenarios) {
    const history: Array<{ role: string; content: string }> = []
    let answer = ''
    let ms = 0
    let status = 200
    for (const content of scenario.turns) {
      history.push({ role: 'user', content })
      const result = await ask(history)
      answer = result.answer
      ms = result.ms
      status = result.status
      history.push({ role: 'assistant', content: result.answer })
    }
    const problem = scenario.check(answer) ?? (isBlocked({ answer, status }) ? null : await checkLinks(answer))
    // Use the transport status of the last turn, never a placeholder: `status: 0` means the
    // server was unreachable, and passing it unconditionally marks every run as blocked.
    const blocked = isBlocked({ answer, status })
    if (problem !== null && !blocked) failing += 1
    if (blocked) blockedCount += 1
    const verdict = blocked ? 'BLOCKED' : problem === null ? 'PASS' : 'FAIL'
    const detailSource = blocked
      ? 'quota exhausted or the AI binding is unavailable — not a scenario failure'
      : problem ?? answer.replaceAll('\n', ' ')
    const detail = detailSource.slice(0, 160).replaceAll('|', '\\|')
    lines.push(`| ${scenario.name} | ${verdict} | ${detail} |`)
    console.log(`${verdict}  ${scenario.name}  (${ms}ms)`)
  }
  lines.push('')
  if (blockedCount === scenarios.length) {
    lines.push('Every scenario was blocked by the Workers AI quota; nothing was verified.')
  } else if (failing > 0) {
    lines.push(`${failing} scenario(s) failed.`)
  } else {
    lines.push('All scenarios passed.')
  }
  lines.push('')
  return { ok: failing === 0 && blockedCount === 0, report: lines.join('\n') }
}

/** Waits until the quota recovers, logging one line per poll to stdout and the report file. */
const waitForQuota = async (): Promise<boolean> => {
  const deadline = Date.now() + maxHours * 3_600_000
  let attempt = 0
  while (Date.now() < deadline) {
    attempt += 1
    const result = await ask([{ role: 'user', content: '融化演了多少次？' }])
    const blocked = isBlocked(result)
    const line = `${new Date().toISOString()} attempt ${attempt}: ${blocked ? 'still blocked' : 'quota recovered'} (${result.status}, ${result.ms}ms)`
    console.log(line)
    appendFileSync(outFile, `${line}\n`)
    if (!blocked) return true
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  return false
}

/** Entry: optionally wait for quota, then run the scenarios and write the report. */
const main = async (): Promise<void> => {
  writeFileSync(outFile, `# AI chat live verification\n\n- base: \`${base}\`\n\n`)
  if (has('--wait')) {
    const recovered = await waitForQuota()
    if (!recovered) {
      appendFileSync(outFile, `Gave up after ${maxHours}h without quota recovery.\n`)
      process.exitCode = 2
      return
    }
  }
  const { ok, report } = await verify()
  writeFileSync(outFile, report)
  console.log(`\nreport → ${outFile}`)
  process.exitCode = ok ? 0 : 1
}

await main()
