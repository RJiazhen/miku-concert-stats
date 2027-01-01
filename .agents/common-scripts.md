# Common scripts

Index of reusable commands for this repository. Agents: **read before inventing**; **add an index entry** when the same sequence would otherwise be regenerated.

This file is a **pointer index only** — no inline bash bodies. Put the real logic in:

- a `package.json` `scripts` entry (preferred when the repo has `package.json`; run with `vp run <name>`), or
- a standalone script file (e.g. `.agents/scripts/<name>.sh`, or `.py` run with `uv run`).

## How to add an entry

1. Short title (what it does).
2. When to use (one line).
3. Pointer: the `package.json` script name or the script file path + invocation command (e.g. `vp run lint` / `uv run .agents/scripts/check-shipping.py`).

---

### Install dependencies

When: clean clone or lockfile change.

Run: `vp install`.

### Lint / test / build catalog

When: before landing work that touches logic, data, or CI-covered paths.

Run: `vp test`, `vp run build:catalog`, `vp run derive:setlists -- --check`.

### Regenerate the skill endpoint references

When: a public endpoint changed (path, parameter, default, response field) or the registry `shared/api-endpoints.ts` was edited. The endpoint reference files under `skills/query-concert-stats/endpoints/` are generated from that registry.

Run: `vp run build:skill-docs` to rewrite them, `vp run build:skill-docs -- --check` to fail when they are stale. `skills/query-concert-stats/SKILL.md` stays hand-written, but its endpoint table must list every path in the registry.

### Poster-wall debug server

When: tune assembly parameters or play the poster-wall assembly animation in isolation.

Run: `vp run dev:poster-wall`.

Serve the debug lab at `http://<lan-ip>:3940/`. Report the live Vite `LAN:` URL by default after checking the lab responds. The lab selects a private IPv4 address at startup (preferring en0). If offline, report the loopback fallback explicitly. Restart after switching networks.

### Poster-wall build cache

When: diagnosing a slow site build, or forcing the poster-wall animation plan/frames/portrait assets to regenerate after changing an input that bypasses the content fingerprint.

Run: `bash .agents/scripts/poster-wall-cache.sh [info|clear|warm]` (cache lives at `node_modules/.cache/nuxt/poster-wall/`; next build regenerates it in ~1 minute). Clear Cloudflare's server-side build cache via the dashboard: Settings > Build > Build cache > Clear Cache.

### Local Nuxt dev

When: **every** Develop-and-push feature worktree (required by the continue skill), not only UI polish. Start or reuse once the worktree exists; report `dev_url`.

Run: from the worktree `env NUXT_IGNORE_LOCK=1 vp run dev`, then `vp run task -- dev-url <branch> --wait`; confirm with `vp run task -- status --worktree <branch>`; stop with `vp run task -- dev-stop <branch>` only after Merge cleanup or user asks.

### LAN dev server (test on a phone)

When: testing the dev server from a phone on a trusted network.

Run: `vp run dev` or `vp run dev:poster-wall` on a trusted network, or `vp exec tsx scripts/dev.ts --host 127.0.0.1` for a local-only Nuxt session.

Both dev commands print a QR code and a `LAN:` URL using the actual listener port. Report that URL after checking it responds. The QR code prefers en0 and avoids VPN and bridge addresses. If no suitable LAN interface is available, report the loopback fallback.

### Verify UI on the dev server (no production build)

When: verifying or testing UI during development. **Never** run `vp run build` / `nuxt build` / `wrangler dev --cwd .output` for local verification. The worktree's `vp run dev` server (HMR) is the only verification target, so a rebuild can never invalidate or race the server the user is looking at.

Run: `vp run task -- dev-url <branch> --wait` prints the live `dev_url` (e.g. `127.0.0.1:3939`), then check the route in the browser tab (or probe `curl -s -o /dev/null -w '%{http_code}\n' "$DEV_URL/series/wall"`).

### Chat against the real Workers AI model

When: checking the assistant's real answers, tool calls, or navigation actions locally instead of the fixed preview reply.

Run: `pnpm exec wrangler login` once (needs the `ai` scope; check `pnpm exec wrangler whoami`), then from the worktree `env NUXT_IGNORE_LOCK=1 vp run dev:ai`. The dev terminal prints `[chat] round N …` and the tool result for each round.

### Audit Workers AI usage

When: judging whether the chat is blocked by the free neuron cap, or checking what a change cost.

Run: `vp run ai:usage -- --hours 48` (hourly requests / neurons / errorCode) or `vp run ai:usage -- --hours 168 --json`.

Reads the token wrangler already stored (`pnpm exec wrangler login` first). A blocked request is rejected before inference and records 0 neurons, so the dashboard can show `0/10k` while the account is still limited — this report keeps served hours and failed hours apart.

### Screen a chat model

When: considering a model switch, before changing `CHAT_MODEL`.

Run: `vp run model:screen` (default candidate list), `vp run model:screen -- @cf/openai/gpt-oss-20b` (one model), or `PROBE_TIMEOUT=60000 vp run model:screen` (slower models).

Two calls per model: it reports latency, whether a valid tool call comes back, the reported `neurons`, and `cached_tokens`. Costs neurons, so run it when the daily allowance is fresh.

Measured on 2026-12-02 (same tool payload, two calls each):

| Model | neurons/call | latency | notes |
| --- | --- | --- | --- |
| `llama-3.3-70b-instruct-fp8-fast` | 29.62 | 1.4–1.8s | current default; works |
| `mistral-small-3.1-24b-instruct` | 26.08 | 1.1s | −12% cost |
| `llama-4-scout-17b-16e-instruct` | 21.59 | 0.6–1.0s | −27%, but leaked English reasoning and answered an out-of-scope question instead of the sentinel |
| `gpt-oss-20b` | 17.7–18.4 | 1.3–2.2s | −38%, unverified end to end |
| `ibm-granite/granite-4.0-h-micro` | **1.93** | 2.3–2.9s | −93%, but mangles Chinese titles when retyping them |
| `zai-org/glm-4.7-flash` | 8.14 | 4.5s → timeout | rejected: unreliable (145s once, `3046` timeout, `8001` invalid input) |
| `qwen3.8-27b` | 68.38 | 2.4–2.8s | 2.3x more expensive |

`cached_tokens` was 0 for every model: prefix caching is only enabled for select models, and
`llama-3.3-70b` does not advertise it. The chat still sends `x-session-affinity` so a
caching-capable model would benefit without a code change.

### Verify the chat live

When: after changing the prompt, tools, or model, or when the Workers AI quota has reset.

Run: `vp run verify:chat -- --base http://127.0.0.1:3939` or `vp run verify:chat -- --base http://127.0.0.1:3939 --wait --max-hours 48`.

Runs five real conversations (counts, ambiguous city, single-場次 setlist with a proactive
download marker, follow-up context, out-of-scope sentinel), marks each `PASS` / `FAIL` / `BLOCKED`, exits `0` only when all pass,
and writes `temp/chat-verify.md`. Every linked page in an answer is also checked: a link outside the
site's real page shapes (`/songs/{id}`, `/tours/{id}`, `/shows/{id}`, `/series/{id}`,
`/producers/{name}`, `/rank`, `/timeline`, `/cities`) or one whose id does not resolve fails the
scenario, so an invented "相关页面" link cannot ship unnoticed. `--wait` polls every 10 minutes until the freeze lifts (measured ~24h from the hour
the cap was crossed, not 00:00 UTC) and then runs the suite by itself.

### Task status / worktree / ship / clean

When: continue skill phases; any worktree lifecycle op.

Run: `vp run task -- status`, `vp run task -- status --worktree <branch>`, `vp run task -- start <type-short-kebab> [--issue N]`, `vp run task -- ship <branch> --message "<imperative summary>"`, or `vp run task -- clean <branch>`.

### Shipping check

When: personal **Merge** phase after landing on the default branch. This repo uses `vp run task -- ship`, which waits for Cloudflare Workers Builds and then cleans. A standalone `.agents/scripts/check-shipping` is only needed if Merge falls back to raw git.

Run: `vp run task -- ship <branch> --message "<imperative summary>"`.

### Collect / derive (data pipeline)

When: refreshing VocaDB-derived increments or validating setlists (see `.agents/rules/data-sources.md`).

Run: `vp run collect`, `vp run derive:setlists -- --check`.

### Tour poster audit

When: checking missing or wrong tour posters before/after editing `data/tour-posters.json`.

Source preference (highest first; full text in `poster-intake/README.md`): official vertical poster → official horizontal poster → official tour-site horizontal OG image → cleaned official site screenshot (may be processed twice) → homemade composite from official elements. Do not blindly regenerate `temp/tour-poster-audit.md` after hand edits.

Run: `vp run report:tour-posters` (writes `temp/tour-poster-audit.md`; gitignored, do not commit).

### Sync posters from audit + package

When: after reviewing `temp/tour-poster-audit.md` through a stop tour id; writes originals + `data/tour-posters.json` without editing the markdown, then compresses previews.

Run: `uv run scripts/sync-tour-posters-from-audit.py --through snow-miku-live-2018`, then `vp run posters:package`.

### Sync posters from slim review md + package

When: after editing `temp/tour-poster-review-from-snow-miku-live-2019.md` (title / sourcePage / image embeds); updates those tours only.

Run: `uv run scripts/sync-tour-posters-from-review.py`, then `vp run posters:package` (also rewrites `data/poster-artworks.json`).

### Refresh the poster artwork index

When: posters were replaced or added without a full `posters:package`, a wall row shows the same artwork twice, or wall slots/skeletons look the wrong shape (the index also records pixel sizes).

Run: `vp run posters:artworks` (rewrite `data/poster-artworks.json` from file bytes + sizes), then `vp test -- --run tests/poster-artworks.test.ts`.

### Tune carousel poster Y percent

When: a homepage banner poster crops the wrong vertical region under the default top focal point.

Run: with the feature worktree's Nuxt dev server running, open `$DEV_URL/dev/carousel-poster-y` in the browser. The slider writes optional `carouselYPercent` into `data/tour-posters.json` (omit / 0 = top).

### Diagnose the chat against production

When: a chat question fails on the deployed Worker (`0` sentinel or a `522`) but works locally.

A Worker that `$fetch`es its own hostname reaches the same Worker again and intermittently fails with
Cloudflare `522`; the tool therefore reads assets through the `ASSETS` binding and calls route
functions in-process. Watch the real error instead of guessing.

Run: `bash .agents/scripts/diagnose-chat-prod.sh [base-url] [message]` (tails `wrangler tail miku-concert-stats`, sends one sample `POST /api/chat` request, writes `temp/chat-prod.txt`, and greps message lines).

A `0` reply means the final model round came back empty, and `[request error]` lines in the tail log
name the failing call.

### Compare the pinned MikuOnly release

After building the catalog, follow [the audit procedure](../docs/reports/mikuonly.md) and run `python3 .agents/scripts/audit-mikuonly.py /path/to/mikuonly-data/data > tmp/mikuonly.csv`.

## Verify the read-only MCP endpoint

With the worktree dev server running, use `vp run check:mcp -- http://localhost:<port>/mcp`.

## Build standalone MCP stdio CLI

Before connecting a local stdio client, run `vp run build:mcp`. See `docs/mcp.md`.
