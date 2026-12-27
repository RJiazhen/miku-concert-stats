# Cloudflare deploy and maintainer ops

This project hosts production on Cloudflare Workers. **Forks and local UI work do not need Access / analytics vars.** Prefer the Cloudflare dashboard for account-specific settings so git stays free of them.

## What lives where

| Binding / var | Purpose | In git `wrangler.toml`? |
| --- | --- | --- |
| `FEEDBACK` KV `id` | Feedback storage | **Yes** — resource id required for `wrangler deploy` (not a secret; forks replace with their own namespace) |
| `PAGEVIEWS` Analytics Engine | First-party pageviews | **Yes** — dataset name only |
| `ANOMALIES` Analytics Engine | First-party anomaly counts (`/admin/anomalies`) | **Yes** — dataset name only; created on the first write |
| `AI` Workers AI binding | AI chat (`POST /api/chat`); `remote = true` also powers local `dev:ai` | **Yes** — `[ai] binding = "AI"` |
| Secret `DASHSCOPE_API_KEY` | Optional Beijing Model Studio fallback for chat | **No** — dashboard Secret only |
| `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` | Cloudflare Access for `/admin` and admin APIs | **No** — dashboard Variables only |
| `CF_ACCOUNT_TAG` / `CF_ANALYTICS_HOST` | First-party Analytics Engine query scope | **No** — dashboard Variables |
| Secret `CF_ANALYTICS_API_TOKEN` | Account Analytics Read | **No** — dashboard Secrets / `wrangler secret put` |

`wrangler.toml` sets top-level `keep_vars = true` (above any `[[...]]` tables, or TOML attaches it to the previous array entry) so the Cloudflare dashboard stays the source of truth for those omitted non-secret Variables (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `CF_ACCOUNT_TAG`, `CF_ANALYTICS_HOST`). Without it, a deploy can delete dashboard Variables that are missing from git. Trade-off: removing a var from wrangler config no longer removes it from the Worker — delete it in the dashboard instead. The secret `CF_ANALYTICS_API_TOKEN` is already preserved across deploys regardless of `keep_vars`.

`keep_vars` only **preserves** Variables that already exist on the previously deployed version; it never **restores** ones a deploy already deleted. A deploy built from a commit that predates the flag (or a local deploy from an old worktree) therefore leaves them gone for good: every later deploy faithfully keeps the now-empty set, so the Variables look deleted "again". After such a wipe, re-add them once in the dashboard (or with `wrangler deploy --var NAME:value`). The old values are still readable from the last Worker version that had them (Dashboard → Deployments → that version, `wrangler versions view`, or the versions API), so they rarely need retyping.

Missing Access on the Worker → all admin APIs **401** (fail closed). Missing KV binding → public feedback **503**. Missing `ANOMALIES` binding → anomaly writes are skipped (local dev and previews), so `/admin/anomalies` stays empty instead of failing.

## Chat fallback

1. Create a Beijing API key in [Model Studio](https://bailian.console.aliyun.com/). Verify the [free quota stop switch](https://help.aliyun.com/zh/model-studio/new-free-quota) for **each** model in `server/lib/llm/providers.ts`. Do this before adding the key. The API can bill after the free grant if this switch is off. Cloudflare Workers Paid also bills overages instead of signaling free quota exhaustion.
2. In Cloudflare, open Workers & Pages → miku-concert-stats → Settings → Variables and Secrets → Add. Choose Secret, name it `DASHSCOPE_API_KEY`, paste the value and deploy. Never put the key in the client, git, build variables, or logs. Remove this secret to disable fallback.
3. With the key installed, fallback requests send conversation history and any tool results to Alibaba Cloud's Beijing endpoint. Check Worker logs for `[llm] usage round` (model and token counts) and `[llm] fallback unavailable` (model and failure class). An invalid key stops retries. A free quota stop advances to the next eligible grant. Keep the grant list and Beijing expiry dates aligned with the console.

## Access destinations

Self-hosted Access app destinations must include:

- `/admin`, `/admin/*`
- `/api/admin/*`
- `/api/feedback/*` (admin list/status/detail only)

Do **not** use `/api/feedback*` — that would also gate the public `POST /api/feedback`.

## Admin surface

- `/admin` → redirects to `/admin/feedback` when Access is configured
- `/admin/feedback`, `/admin/data`, `/admin/system`, `/admin/analytics`, `/admin/anomalies`
- Pages are not linked from the public chrome; open the URL directly after Access login

`/admin/analytics` reads `PAGEVIEWS`; `/admin/anomalies` reads `ANOMALIES`. Both use the same
`CF_ANALYTICS_API_TOKEN` / `CF_ACCOUNT_TAG` / `CF_ANALYTICS_HOST` settings through the Analytics
Engine SQL API, so a token with Account Analytics read access covers both.

## Deploy (production)

```bash
pnpm build
pnpm exec wrangler --cwd .output deploy
```

Workers Builds on `main` typically runs `pnpm build` then `npx wrangler deploy` with `NODE_VERSION=22`. Enable Analytics Engine in the account console before relying on `PAGEVIEWS` (upload may fail with `code 10089` if disabled). Do **not** change the production branch or production deploy command when enabling Previews.

## Branch Previews (Worker Previews)

Non-`main` branches use **Worker Previews**, not `npx wrangler versions upload`. Project wrangler must be `>= 4.135.0` (this repo pins `^4.149.0`).

### Config in git

`wrangler.toml` includes a required `previews` block. It may be empty. Prefer a `[previews]` table header (not an inline `previews = { }` placed after `[[kv_namespaces]]` / `[[analytics_engine_datasets]]`), or TOML attaches the key to the previous array entry and Nitro’s generated `.output/server/wrangler.json` never gets a top-level `previews` — then `wrangler preview` fails. Previews **do not inherit** production bindings or vars.

This repo keeps `previews` empty on purpose: do **not** point preview `FEEDBACK` KV or `PAGEVIEWS` at production resources unless maintainers explicitly choose to share them. Without preview-safe bindings, public pages still SSR; feedback returns **503** and admin/analytics stay unavailable (same as missing bindings in production).

To add isolated preview resources later, put them under the `previews` block (for example `[[previews.kv_namespaces]]`, `[[previews.analytics_engine_datasets]]`) and keep production ids only at the top level. See [Configuration](https://developers.cloudflare.com/workers/previews/configuration/).

### Owner-manual CLI (supported today)

Manual non-production previews work **without** the dashboard **Set up Worker Previews** / **Enable Preview Builds** switch:

```bash
pnpm build
pnpm exec wrangler preview
```

Optional flags such as `--name`, `--tag`, and `--message` pin a stable preview name and a unique deploy tag. `nuxt build` writes `.wrangler/deploy/config.json` so root `wrangler` resolves to `.output` (same as Workers Builds). Do **not** pass `--cwd .output` for Builds or `wrangler preview` when that redirect exists. A successful run prints a stable **Preview URL** (latest for the branch name) and a **Unique Deployment URL** (one deploy). Review of this PR can use that manual URL; the irreversible dashboard migration is **not** required for a working owner preview.

### Workers Builds automatic PR previews (optional; not enabled)

Keep the GitHub app **cloudflare-workers-and-pages** / check name **Workers Builds: miku-concert-stats**. Do not replace it with a new CI deploy path unless that integration is proven broken.

Recommended Builds settings (do not alter production deploy):

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `pnpm build` |
| Deploy command (production) | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |
| `NODE_VERSION` | `22` (production and preview configs are separate) |

Automatic Workers Builds PR preview comments still need dashboard **Preview Builds**. That path is separate from owner-manual `wrangler preview` above.

**Enable Preview Builds** (only when maintainers approve automatic PR previews): Worker → **Settings → Build → Branch control** → enable **Enable Preview Builds**.

**Existing Workers connected before Worker Previews** keep the old `versions upload` model for Builds until a **one-time, irreversible** dashboard switch (do **not** flip this unless maintainers explicitly approve it):

1. Worker → **Settings → Builds**
2. In the **Set up Worker Previews** banner, select **Set up**
3. Configure Preview vars/bindings if needed (or leave unset to match empty `previews`)
4. Confirm Preview command is `npx wrangler preview`
5. Select **Switch to Worker Previews**

Until that switch is done, automatic PR preview checks may still run the old preview path (or fail immediately with empty logs). After the switch, non-`main` pushes create/update Previews; find URLs under the Worker **Previews** section and in the GitHub check / PR comment when the provider posts them. Owner-manual `pnpm exec wrangler preview` continues to work either way.

Official overview: [Worker Previews](https://developers.cloudflare.com/workers/previews/). Builds branch control: [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/).

## Local expectation

`nuxt dev` does not attach the FEEDBACK KV binding. Admin shell skips Access redirect in development. See [local-development.md](local-development.md).

## Change the public domain

Edit only `host` in `shared/site.json`. The running development server watches saves and
refreshes static API files, multilingual READMEs, public skill references and poster links.
API generation also synchronizes links on startup and deployment. With local Git hooks
enabled, committing the JSON alone updates the staged links even without a running server.
Reinstall existing external skill copies to pick up the new links.

Keep the previous hostname in `aliases` for historical analytics and internal referrals.
Remove aliases when you no longer control them. A single `CF_ANALYTICS_HOST` matching
the primary host or an alias includes the entire configured group. A comma-separated
list selects those exact hosts instead. An unrelated single host stays isolated.
Visitor IDs are origin-local, so one person may have multiple historical IDs.

Cloudflare configuration is separate. Attach the new Worker custom domain and cover
the admin pages and APIs with Access before redirecting traffic. Keep the old hostname
proxied. Under Rules → Redirect Rules, create a Single Redirect matching only the old
hostname. Set the dynamic target to `concat("https://example.com", http.request.uri.path)`,
preserve the query string and use 308 to preserve HTTP methods. Test with 307 first.
Replace example.com with the configured host and remove any reverse redirect.
