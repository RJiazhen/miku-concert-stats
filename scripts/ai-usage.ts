/**
 * Audit Workers AI neuron usage for the wrangler account.
 *
 * Why: the free plan blocks inference after 10,000 neurons/day, but a blocked request is
 * rejected *before* inference and records 0 neurons, so a simple "today's total" can read
 * 0 while the account is still limited. This prints per-hour neurons plus error codes, so
 * exhaustion, the first 4006, and any successful request stay distinguishable.
 *
 * Usage:
 *   npx tsx scripts/ai-usage.ts                  # last 48 hours
 *   npx tsx scripts/ai-usage.ts --hours 96
 *   npx tsx scripts/ai-usage.ts --account <id>   # skip the /accounts lookup
 *   npx tsx scripts/ai-usage.ts --json           # machine-readable rows
 *
 * Reads the OAuth token wrangler already stores, so `pnpm exec wrangler login` must have
 * run. Nothing is written; this is a read-only report.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Where wrangler keeps the OAuth credentials on macOS and Linux. */
const WRANGLER_CONFIG = join(homedir(), 'Library', 'Preferences', '.wrangler', 'config', 'default.toml')

/** One aggregated row returned by the GraphQL analytics dataset. */
type UsageRow = {
  count: number
  sum: { totalNeurons: number; totalInputTokens: number; totalOutputTokens: number }
  dimensions: { datetimeHour: string; errorCode: string | null; modelId: string | null }
}

/** Reads `--flag value` from argv. */
const flag = (name: string, fallback: string): string => {
  const index = process.argv.indexOf(name)
  if (index < 0) return fallback
  return process.argv[index + 1] ?? fallback
}

/** True when a boolean flag is present. */
const has = (name: string): boolean => process.argv.includes(name)

/** Reads the OAuth token wrangler stored, failing with an actionable message. */
const readToken = (): string => {
  let raw: string
  try {
    raw = readFileSync(WRANGLER_CONFIG, 'utf8')
  } catch {
    throw new Error(`no wrangler credentials at ${WRANGLER_CONFIG}; run: pnpm exec wrangler login`)
  }
  const match = /^oauth_token\s*=\s*"([^"]+)"/m.exec(raw)
  if (match?.[1] === undefined) throw new Error('wrangler credentials have no oauth_token; re-run: pnpm exec wrangler login')
  return match[1]
}

/** Calls the Cloudflare API with the wrangler token and returns the parsed body. */
const cf = async (path: string, token: string): Promise<unknown> => {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  })
  return response.json()
}

/** Resolves the account id: the explicit flag, else the only account the token can read. */
const resolveAccount = async (token: string): Promise<string> => {
  const explicit = flag('--account', '')
  if (explicit !== '') return explicit
  const payload = (await cf('/accounts', token)) as { result?: Array<{ id: string; name: string }> }
  const accounts = payload.result ?? []
  if (accounts.length === 0) throw new Error('the token cannot read any account')
  if (accounts.length > 1) {
    throw new Error(`token sees ${accounts.length} accounts; pass --account <id>: ${accounts.map((a) => a.id).join(', ')}`)
  }
  return (accounts[0] as { id: string }).id
}

/** Pulls hourly inference rows for one window. */
const fetchUsage = async (token: string, account: string, start: string, end: string): Promise<UsageRow[]> => {
  const query = `query($acc:String!,$s:Time!,$e:Time!){
    viewer{accounts(filter:{accountTag:$acc}){
      aiInferenceAdaptiveGroups(limit:1000,orderBy:[datetimeHour_ASC],
        filter:{datetime_geq:$s,datetime_leq:$e}){
        count
        sum{totalNeurons totalInputTokens totalOutputTokens}
        dimensions{datetimeHour errorCode modelId}
      }
    }}
  }`
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      query,
      variables: { acc: account, s: start, e: end },
    }),
  })
  const payload = (await response.json()) as {
    data?: { viewer?: { accounts?: Array<{ aiInferenceAdaptiveGroups?: UsageRow[] }> } }
    errors?: Array<{ message: string }> | null
  }
  if (payload.errors !== undefined && payload.errors !== null && payload.errors.length > 0) {
    throw new Error(payload.errors.map((error) => error.message).join('; '))
  }
  return payload.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups ?? []
}

/** Entry: print hourly usage, the daily totals, and the first failure. */
const main = async (): Promise<void> => {
  const token = readToken()
  const account = await resolveAccount(token)
  const hours = Number(flag('--hours', '48'))
  const end = new Date()
  const start = new Date(end.getTime() - hours * 3_600_000)
  const rows = await fetchUsage(token, account, start.toISOString(), end.toISOString())

  if (has('--json')) {
    console.log(JSON.stringify({ account, hours, rows }, null, 2))
    return
  }

  console.log(`account ${account} · last ${hours}h · ${rows.length} hourly row(s)\n`)
  console.log('hour (UTC)                 requests  neurons  inputTokens  outputTokens  errorCode')
  const dayTotals = new Map<string, { requests: number; neurons: number }>()
  let firstError: string | null = null
  for (const row of rows) {
    const hour = row.dimensions.datetimeHour
    const code = row.dimensions.errorCode ?? '0'
    const neurons = Math.round(row.sum.totalNeurons ?? 0)
    console.log(
      `${hour.padEnd(26)} ${String(row.count).padStart(8)} ${String(neurons).padStart(8)} ` +
        `${String(row.sum.totalInputTokens).padStart(12)} ${String(row.sum.totalOutputTokens).padStart(13)}  ${code}`,
    )
    // A blocked request records no tokens, so only count rows that actually inferred.
    if (neurons > 0) {
      const day = hour.slice(0, 10)
      const total = dayTotals.get(day) ?? { requests: 0, neurons: 0 }
      total.requests += row.count
      total.neurons += neurons
      dayTotals.set(day, total)
    }
    if (code !== '0' && firstError === null) firstError = `${hour} → ${code}`
  }

  console.log('\nserved inference per UTC day')
  for (const [day, total] of [...dayTotals.entries()].sort()) {
    const percent = ((total.neurons / 10_000) * 100).toFixed(0)
    console.log(`  ${day}: ${total.requests} requests, ${total.neurons} neurons (${percent}% of the 10,000 free cap)`)
  }

  // The freeze is measured to last ~24h from the hour the cap was crossed, not from midnight.
  const overCap = [...dayTotals.entries()]
    .filter(([, total]) => total.neurons > 10_000)
    .sort(([a], [b]) => a.localeCompare(b))
  if (overCap.length > 0) {
    const lastDay = overCap[overCap.length - 1]?.[0] ?? ''
    const lastHour = rows
      .filter((row) => row.dimensions.datetimeHour.startsWith(lastDay) && (row.sum.totalNeurons ?? 0) > 0)
      .map((row) => row.dimensions.datetimeHour)
      .at(-1)
    if (lastHour !== undefined) {
      const resumeAt = new Date(new Date(lastHour).getTime() + 24 * 3_600_000)
      console.log(
        `\ncap crossed ${lastHour.slice(0, 13)}:00Z → expect the freeze to lift around ` +
          `${resumeAt.toISOString().slice(0, 16).replace('T', ' ')}Z`,
      )
    }
  }
  console.log(`\nfirst non-zero errorCode: ${firstError ?? 'none in this window'}`)
  console.log('4006 = free allocation exhausted; measured to freeze ~24h from the hour the cap was crossed, not from 00:00 UTC. 5006/5026 = provider capacity.')
}

await main()
