# Local development

## Tooling: prefer Vite+

Use **[Vite+](https://viteplus.dev/) (`vp`)** for day-to-day work: `vp install`, `vp dev`, `vp test`, `vp lint`, and `vp build` / `vp run <script>`. pnpm remains the package manager (`packageManager` in `package.json`); Vite+ drives it. Reach for bare `pnpm <script>` only when you are not going through `vp`.

## Install and run

```bash
vp install
vp test
vp dev                 # rebuilds catalog + API assets, then nuxt dev with a streamed local chat reply
vp run dev:ai          # same dev server, answering with the real Workers AI model via wrangler
vp run dev:poster-wall # single-page poster-wall debug lab (assembly parameters) at http://<lan-ip>:3940/
```


All dev commands (`vp run dev`, `vp dev`, `vp run dev:ai`, `vp run dev:poster-wall`, and the lab package’s `dev` and `dev:lab`) print a `LAN:` URL and QR code for the actual port. Scan it from a phone on the same trusted network. When a private IPv4 interface is available the servers bind to all interfaces and prefer en0 for the QR code. Otherwise they stay on loopback. Restart after switching networks. Use `vp exec tsx scripts/dev.ts --host 127.0.0.1` or pass `--host 127.0.0.1` to Vite for local-only access. Development APIs include filesystem writes, so use local-only mode on untrusted networks.

`vp` comes from the `vite-plus` devDependency. The first bootstrap on a clean machine can use `pnpm install` once so `vp` is on `PATH` via `pnpm exec vp` / `node_modules/.bin`.

If the Nuxt lock file conflicts in parallel worktrees, `NUXT_IGNORE_LOCK=1 vp run dev` is fine for local use. Nuxt starts at port `3939` and takes the next free port when needed — read the printed `LAN:` URL (or `vp run task -- dev-url <branch>`).

Maintainer parallel-task helpers: `vp run task -- status|start|dev-url|dev-stop|ship|clean` (see `.agents/skills/continue/SKILL.md`). Prefer these over hand-written worktree/branch/workspace cleanup. If a helper fails, fix `scripts/task/` (and the skill/docs) instead of inventing a one-off shell workaround; after a successful deploy whose cleanup was interrupted, run `vp run task -- clean <branch>`.

## Poster wall mobile performance

Use only the physical OnePlus PKX110 in stable Chrome with Android USB debugging. Open the Nuxt LAN URL ending in `/series/wall` and keep it foregrounded at native viewport and pixel ratio. Observe the MIKU! button changing from disabled to enabled and start playback immediately on that change. Record both navigation-to-enabled and first-poster-to-enabled times. Do not insert a fixed delay.

Record OS, browser, viewport, pixel ratio and renderer. Report time to first poster and button readiness, transferred bytes, click to first frame, texture uploads during playback, frame intervals and the slowest frames against the configured playback rate. Keep CPU submission times separate from GPU timings. Separate page reloads from same-tab replays and exclude runs interrupted by backgrounding.

## Catalog build

```bash
vp run build:catalog   # public/data/catalog.sqlite (+ .gz) from schema + increments
vp run build:api       # static /api/v1 assets (also part of broader build paths)
```

You do not need `vp run collect` to browse the site; increments already in git are enough.

## Optional data scripts

```bash
vp run collect                 # refresh from VocaDB (rate-limited; caches in data/cache/)
vp run collect:albums
vp run collect:vocalists
vp run collect:producers
vp run derive:setlists -- --check
vp run locations
vp run report:setlist
vp run report:producers
```

Wiki curation helpers under `.agents/skills/` may need `uv` / Python; they are optional for app UI work.

## Expected local gaps (no Cloudflare)

| Endpoint / feature | Local behavior |
| --- | --- |
| `POST /api/feedback` | **503** (no KV binding in `nuxt dev`) |
| `POST /api/chat` | Streamed fixed preview reply in `vp dev`; the real Workers AI model in `vp run dev:ai` |

In the `vp dev` preview, the "试着这样问" chips (plus three dev-only chips) trigger each fixed reply type by exact prompt match — see `shared/chat-preview.ts`: ordinary Markdown, the setlist download marker (`[[setlist-download:7215]]`), the custom-label marker, navigation to the tour page, the unanswerable sentinel `0`, and a simulated `error` frame. Other prompts fall back to the plain demo Markdown. Production (`dev:ai`) never uses these triggers: the model proactively emits the marker whenever its answer presents a concrete performance's setlist.
| `POST /api/analytics/pageview` | **204** no-op |
| `/admin/*` | Shell renders; Access redirect skipped in `import.meta.dev`; no real KV data |

`dev:ai` sets `NUXT_CHAT_MODE=live`. The Cloudflare AI binding in `wrangler.toml` is marked `remote = true`, so Nitro's local Cloudflare runtime connects that binding to Workers AI while Nuxt keeps its normal dev server and hot reload. This needs an authenticated Wrangler session and uses the Cloudflare account's AI quota.

### Test the production chat locally (`dev:ai`)

For optional [Model Studio fallback](./cloudflare.md#chat-fallback), put `DASHSCOPE_API_KEY=your-beijing-key` in the gitignored root `.env` and restart `vp run dev:ai -- --host 127.0.0.1`. Ordinary `vp dev` still returns the fixed preview. Run `vp test tests/chat-providers.test.ts` to simulate quota exhaustion without spending tokens.

`vp run dev:ai` is the only extra step: it is `vp dev` with `NUXT_CHAT_MODE=live`, so the dock talks to the real Workers AI model, runs the real tool loop (`query_concert_api`, `find_performances`, `navigate_to`), and returns the same Markdown answers and navigation actions as production.

The default model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`; override it per run with `NUXT_CHAT_MODEL`:

```bash
NUXT_CHAT_MODEL=@cf/openai/gpt-oss-20b vp run dev:ai
```

Model choice is evidence-based, not price-based: `scripts/model-screen.ts` measures latency, tool-call validity, neurons, and `cached_tokens` per candidate. Cheaper models have already failed here — `glm-4.7-flash` timed out, `granite-4.0-h-micro` mangles Chinese titles, `llama-4-scout` ignored the refusal rule.

Prerequisites, all checked by the binding itself:

```bash
pnpm exec wrangler login     # once per machine; `wrangler whoami` must list the account
pnpm exec wrangler whoami    # shows the account + the `ai` scope
```

`[ai] binding = "AI"` with `remote = true` in `wrangler.toml` is what makes `getPlatformProxy` hand the Worker a live binding; the startup log prints `⎔ Establishing remote connection...` when it works.

The free Workers AI plan stops answering after **10,000 neurons/day**, but the freeze does not lift at 00:00 UTC. Measured over four days: 11-30 used 12,384 neurons (124%) and 12-01 was blocked; 12-02 used 10,397 (104%) and 12-03 was still blocked past 08:00 UTC with zero inference that day. The behaviour fits a ~24h freeze from the moment the cap is crossed, not a midnight reset. Blocked requests record 0 tokens and 0 neurons, so the dashboard can read `0/10k` while the account is still frozen. Keep each day under the cap, or upgrade to Workers Paid. When no fallback succeeds, the route maps inference failures to one `503 AI 暂时无法回答，请稍后再试。` so the quota text never reaches the visitor. Audit usage with `scripts/ai-usage.ts` (`AccountAiInferenceAdaptiveGroups`).

Reading the dev terminal while chatting:

| Terminal line | Meaning |
| --- | --- |
| `[chat] round N {"tools":true,"calls":[...]}` | the model asked for tools; the next line shows the tool result |
| `[chat] round N (final)` | last round, sent without `tools`, so the model must answer |
| `[chat] tool query_concert_api {...}` | one public `/api/v1` call; the result is the same JSON the skill documents |
| `[chat] tool find_performances {"mustClarify":true}` | several performances matched: the assistant must ask which one before answering |
| `[chat] tool find_performances {"matchedOn":"visitor wording"}` | the model's query was corrupted (retyped title, literal `\u2014`), so the tool re-ran on the visitor's own message |
| `[chat] tool find_performances {"songs":...}` | the performance has a single 場次, so its setlist came back inline and no extra round is needed |
| `[chat] tool find_performances {"setlistHref":"/api/v1/setlist?id=…"}` | several 場次: the assistant must ask which one, then fetch that trimmed path instead of the full detail file |
| `抱歉，我无法回答这个问题` 的显示 | the sentinel `0` rendered locally (`chat.unanswerable`): out of scope, no catalog record, or an empty generation |
| `✓ 200 /api/chat` | streamed answer finished; navigation actions included in the `done` frame |

Failure modes:

| Symptom | Cause / fix |
| --- | --- |
| `503 AI 服务暂不可用` | no binding in the request context: the Wrangler session expired or `NUXT_CHAT_MODE=live` was set without the remote binding. Run `pnpm exec wrangler login`, restart `vp run dev:ai` |
| `503 AI 数据不可用` | `server/assets/api/setlists.json` (or `tours.json`) is missing; run `vp run build:api` |
| Quota exhausted (`4006: you have used up your daily free allocation`) | the free plan allows 10,000 neurons/day, but the reset does not behave like the documented 00:00 UTC. Measured over four days with `AccountAiInferenceAdaptiveGroups`: 11-30 served 12,384 neurons (124%) and 12-01 was blocked until late in the day; 12-02 served 10,397 (104%) and 12-03 08:00 UTC was still blocked with zero inference that day. The pattern fits a ~24h freeze from the moment the cap is crossed (12-02 12:00 UTC → 12-03 12:00 UTC), not a midnight reset. Every blocked request records 0 input/output tokens and 0 neurons, so the dashboard can read `0/10k today` while the account is still frozen — today's usage really is zero because nothing reached a model. Switching models does not help (all catalog models share the account limit). Keep a day under 10,000 or move to Workers Paid ($5/mo keeps the same 10,000 free neurons and bills $0.011/1,000 after) |
| Probing models burns the same allowance | `scripts/model-screen.ts` and `scripts/verify-chat-live.ts` both call the live model. Two model screens plus one verification can exhaust a fresh 10,000-neuron day; check `scripts/ai-usage.ts` before a long sweep |
| Model keeps calling tools, then answers with the placeholder | the round budget (`MAX_TOOL_ROUNDS`) is exhausted; check the `[chat] round` lines for failed tool arguments |
| Local preview answer in `vp run dev:ai` | `NUXT_CHAT_MODE` did not reach the Nitro dev process; restart the command in a shell that keeps the env var |

### Verify the chat end to end

`scripts/verify-chat-live.ts` drives real conversations through `/api/chat` and asserts the
answers: counts (102 / 67), the ambiguous-city clarification (with no download marker), a
single-場次 setlist with a proactive download marker, a follow-up that keeps the tour context,
and the `0` sentinel for out-of-scope questions.
Each scenario fails on the quota fallback, so a `4006` is never mistaken for a pass.

```bash
npx tsx scripts/verify-chat-live.ts                        # one run against :3001
npx tsx scripts/verify-chat-live.ts --base … --out temp/chat-verify.md
npx tsx scripts/verify-chat-live.ts --wait --max-hours 48   # poll every 10 min until quota returns
```

It exits `0` only when every scenario passes and writes a markdown report (default
`temp/chat-verify.md`). With `--wait` it logs one line per poll to that file.

## Production build (needs your Cloudflare project)

```bash
vp run build           # or: pnpm build — runs catalog prebuild + nuxt build
pnpm exec wrangler --cwd .output deploy
```

Details: [cloudflare.md](cloudflare.md).
