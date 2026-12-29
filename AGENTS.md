# Agent guide

English only for agent-facing docs in this repository. Prefer this file, then `docs/CONTRIBUTING.md` / README, over invented process.

This repo was set up as a **personal / push-owned** project. The short continue skill is already installed; agents must not re-judge personal vs foreign at runtime.

## Project

Hatsune Miku concert setlist stats: SQL catalog, browser aggregation, Cloudflare Worker for SSR and a few APIs. Architecture: `docs/architecture.md`. Local commands: `docs/local-development.md`. Data pipeline: `docs/data-pipeline.md`. Visual design plan: `docs/visual-design-plan.md` (detail also in `docs/design.md`).

## Indexed rules

Read and follow these when relevant (plain Markdown under `.agents/rules/`):

| Rule | Path | When |
| --- | --- | --- |
| Project best practices | [.agents/rules/project-best-practices.md](.agents/rules/project-best-practices.md) | Creating/changing projects |
| Code principles | [.agents/rules/code-principles.md](.agents/rules/code-principles.md) | Writing code |
| Git checkout layout | [.agents/rules/git-checkout-layout.md](.agents/rules/git-checkout-layout.md) | Cloning / parallel tasks |
| Git worktree (this repo) | [.agents/rules/git-worktree.md](.agents/rules/git-worktree.md) | Feature worktrees / `vp run task` |
| No Chrome Dev for debugging | [.agents/rules/no-chrome-dev-for-debugging.md](.agents/rules/no-chrome-dev-for-debugging.md) | Browser automation |
| Frontend design | [.agents/rules/frontend-design.md](.agents/rules/frontend-design.md) | UI / landing design |
| Visual acceptance | [.agents/rules/visual-acceptance.md](.agents/rules/visual-acceptance.md) | UI work / visual checks |
| UI style review | [.agents/rules/ui-style-review.md](.agents/rules/ui-style-review.md) | Style handoff to user |
| Testing scope | [.agents/rules/testing.md](.agents/rules/testing.md) | Writing or editing tests |
| Data sources | [.agents/rules/data-sources.md](.agents/rules/data-sources.md) | Catalog / setlist curation |
| Public API docs | [.agents/rules/public-api-docs.md](.agents/rules/public-api-docs.md) | `/api/v1` contract changes |
| GitHub repos default private | [.agents/rules/github-repos-default-private.md](.agents/rules/github-repos-default-private.md) | Creating GitHub repos |

## Layout agents care about

| Path | Role |
| --- | --- |
| `AGENTS.md` | This file |
| `.agents/rules/` | Indexed standing rules |
| `.agents/skills/continue/` | Develop and push → Merge (personal) |
| `.agents/skills/update-concert-data/` | Wiki setlist curation |
| `.agents/skills/ingest-setlist-from-page/` | Ingest a setlist from a page URL |
| `.agents/common-scripts.md` | Recurring command index (pointers to runnable commands/scripts) |
| `scripts/task.ts` | Worktree / status / ship / clean CLI (`vp run task`) |
| `scripts/` | Catalog build, collect, derive, reports |
| `data/` | Schema, increments, curated JSON |
| `shared/` | Counting and setlist rules used by UI, API, tests |
| `skills/query-concert-stats/` | Public API skill for external agents |

## Local checkout layout

Follow [.agents/rules/git-checkout-layout.md](.agents/rules/git-checkout-layout.md) and [.agents/rules/git-worktree.md](.agents/rules/git-worktree.md). Checkouts live under `~/projects/full-stack/miku-concert-stats.worktrees/` with `main` plus branch-named worktrees and sibling `miku-concert-stats.code-workspace`.

**One task → one worktree.** Do not `git checkout -b` on the busy `main` checkout for a parallel task.

## Temp directory

`temp/` is gitignored. Use it for local drafts (scratch files). Never `git add` it.

## Continue workflow

Project skill: `.agents/skills/continue/SKILL.md` (personal short variant, chosen at repo setup).

Phases: **Develop and push → Merge**. Creating the feature worktree is part of Develop and push — begin implementation in the same invocation. **No PRs** — Merge squash-merges the feature branch into the default branch with git (via `vp run task -- ship`), verifies Cloudflare Workers Builds, then **always** cleans the development branch. Prefer this file over any global continue skill.

## Common scripts catalog

[`.agents/common-scripts.md`](.agents/common-scripts.md) is an **index only**: it lists each reusable command's title, when to use it, and the command or script path to run. Do not paste inline bash bodies there.

When you repeatedly need the same command sequence:

1. Make it runnable: add a `package.json` script (preferred when the repo has `package.json`, run via `vp run <name>`) or add a standalone script file (e.g. `.agents/scripts/<name>.sh` or `.py` run with `uv run`).
2. Add one index entry in `.agents/common-scripts.md` pointing at that script or command.
3. Reuse it from the catalog instead of regenerating commands in chat.

## Commands

```bash
vp install
vp test
vp run dev                 # rebuilds catalog, then nuxt dev
vp run build:catalog       # public/data/catalog.sqlite from schema + increments
vp run build:api           # static /api/v1 assets
vp run collect             # refresh from VocaDB (optional; rate-limited)
vp run derive:setlists -- --check
vp run task -- status|start|dev-url|dev-stop|ship|clean
```

**Verify on the dev server, never a production build.** During development, check UI and behaviour
against the worktree's `vp run dev` server (`vp run task -- dev-url <branch>`). Do not run
`vp run build` / `nuxt build` / `wrangler dev --cwd .output` just to verify something — those belong to
deployment. See [`.agents/common-scripts.md`](.agents/common-scripts.md) → “Verify UI on the dev server”.

Wiki curation helpers under `.agents/skills/update-concert-data/` may need `uv` / Python.

## Process capture

Agents must regularly summarize the development process into this repo so the next session reuses it instead of reinventing it.

- When the same shell steps, one-off scripts, or ops recipes appear more than once, write them into the repo: prefer `scripts/` (or `package.json` scripts) for runnable commands, add one index entry in `.agents/common-scripts.md` pointing at it (no inline bash bodies), and use `.agents/skills/<name>/SKILL.md` for workflows that call them.
- When a helper fails, fix the script and update the skill/docs in the same change — do not keep a parallel prose cookbook.
- Prefer extending `vp run task` / existing skill scripts over inventing a new one-shot shell recipe in chat.

## Tests

Optimize toward a small, meaningful suite — see [.agents/rules/testing.md](.agents/rules/testing.md).

- Cover behavior that can regress; skip duplicates of the same assertion path.
- When editing tests, remove obsolete or unnecessary cases in the same change when safe.
- Do not add tests that only mirror implementation details with no failure signal.
- Omit passing test, typecheck, or lint results from replies; report checks only on failure or unresolved issues.

## Visual design plan (GUI)

Maintain [`docs/visual-design-plan.md`](docs/visual-design-plan.md). Deeper product/scope notes live in [`docs/design.md`](docs/design.md).

- Treat the plan as the living visible design summary (layout, type, color, motion, key screens).
- After meaningful UI work, update the plan in the same effort so it stays accurate.
- Refine weak or outdated sections when you notice them.

## Verifying UI: dev server only

**Verify on the worktree's dev server (`vp run dev`), never a production build.** Do not run
`vp run build` / `nuxt build` / `wrangler dev --cwd .output` just to check something; a rebuild can
invalidate or race the server the user is looking at. Get the live URL with
`vp run task -- dev-url <branch>`.

**No screenshots.** Do not take screenshots, run screenshot comparisons, or drive a browser just to
eyeball layout. The user does all visual judgment. After a UI change, report the change (file,
element/class/CSS variable, the concrete values) and hand it off; see
[.agents/rules/ui-style-review.md](.agents/rules/ui-style-review.md).

Automated checks stay welcome for non-visual correctness: `vp test`, `vp exec tsc --noEmit`,
`vp lint`, and DOM/console probes against the dev server's URL when a behaviour needs confirming
(e.g. a click opens the right element). Assert behaviour, not appearance.

## AI chat setlist download marker

Assistant answers proactively offer a browser-side setlist image download with an inline marker whenever the answer presents a concrete performance's setlist:

- `[[setlist-download:performanceId]]` renders the download icon and localized export label.
- `[[setlist-download:performanceId|Custom label]]` renders a custom label.

`shared/chat-markdown.ts` converts the marker into `<button type="button" class="chat-setlist-download-btn" data-setlist-download="...">`, and `app/components/AiChatWidget.vue` handles its click by loading the catalog and calling `exportSetlistForPerformance` in `app/utils/setlist-image.ts` (the existing browser canvas render and download path). The system prompt in `server/utils/chat.ts` (section 9) tells the model to append the marker by default for a resolved setlist, not only when the visitor asks for an image or export, and to omit it for ambiguous or no-setlist cases. The marker is only valid in assistant Markdown outside code spans; malformed markers stay plain text. Document any prompt or tool change that emits this marker in the same change.

## Conventions

- Drive day-to-day work with vite-plus (`vp`); pnpm only when `vp` does not cover it.
- TypeScript; match existing naming; comment every function/method (`///` or `/** */`).
- Data: VocaDB is a peer source, not authority — see [.agents/rules/data-sources.md](.agents/rules/data-sources.md).
- Keep `docs/architecture.md` in step with module/data-flow/build changes.
- Short imperative English commits; no vendor co-author trailers.

## GitHub Actions

Do **not** run workflows on development / feature branches by default. Limit `push` / `pull_request` triggers (or job `if:` gates) to the default branch (`main`) unless the user explicitly asks for broader CI.

## Auto-iterate this guide

Agents may update this file and the linked agent docs when process gaps appear (missing script entries, stale design notes, wrong CI filters). Keep changes concise and English-only. Do not commit unless the user asks. Do not replace the continue skill with the foreign variant unless the user asks to re-run new-repo-setup.
