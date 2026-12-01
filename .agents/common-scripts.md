# Common scripts

Reusable command snippets for this repository. Agents: **read before inventing**; **append** when the same sequence would otherwise be regenerated.

## How to add an entry

1. Short title (what it does).
2. When to use (one line).
3. Snippet (bash / `uv run` / `vp` as appropriate).

---

### Install dependencies

When: clean clone or lockfile change.

```bash
vp install
```

### Lint / test / build catalog

When: before landing work that touches logic, data, or CI-covered paths.

```bash
vp test
vp run build:catalog
vp run derive:setlists -- --check
```

### Local Nuxt dev

When: **every** Develop-and-push feature worktree (required by the continue skill), not only UI polish. Start or reuse once the worktree exists; report `dev_url`.

```bash
cd "$WORKTREE" && env NUXT_IGNORE_LOCK=1 vp run dev
vp run task -- dev-url <branch> --wait
vp run task -- status --worktree <branch>   # confirm dev_url=
vp run task -- dev-stop <branch>            # only after Merge cleanup or user asks
```

### LAN dev server (test on a phone)

When: the user wants to open the worktree dev server on a phone or another device on the same network. `vp run dev -- --host 0.0.0.0` does **not** forward the flag (Nuxt still says "use --host to expose"); call the project dev script directly instead. Args after `scripts/dev.ts` reach `nuxt dev`, so the port stays 3939.

Start it **inside a `screen` session** named like the branch: a plain `… &` background start dies with the shell that launched it, while the screen session keeps the server alive after the call returns and lets `vp run task -- dev-stop <branch>` quit it (`screen_quit=true`).

```bash
vp run task -- dev-stop <branch>                                  # frees 3939
W="/Users/<you>/projects/.../<repo>.worktrees/<branch>"
screen -dmS "miku-<branch>" /bin/sh -c \
  "cd '$W' && env NUXT_IGNORE_LOCK=1 vp exec tsx scripts/dev.ts --host 0.0.0.0 > tmp/dev-server.log 2>&1"
for i in $(seq 1 60); do rg -q 'Network:' "$W/tmp/dev-server.log" && break; sleep 2; done
rg -n 'Local:|Network:' "$W/tmp/dev-server.log"                  # bound to *:3939
lsof -nP -iTCP:3939 -sTCP:LISTEN                                 # expect TCP *:3939
ipconfig getifaddr en0                                           # LAN IP for the phone
curl -s -o /dev/null -w '%{http_code}\n' http://<lan-ip>:3939/series/wall
```

Give the user `http://<lan-ip>:3939/`. `vp run task -- dev-url <branch>` only reports `127.0.0.1`, so it does not serve as the phone URL. The log lists several `Network:` addresses (utun / bridges); use the `en0` one.

`vp dev --host 0.0.0.0` also exposes the server, but goes through Vite's handoff and ends up on Vite's port (5173) instead of 3939.

### Verify UI on the dev server (no production build)

When: verifying or testing UI during development. **Never** run `vp run build` / `nuxt build` /
`wrangler dev --cwd .output` for local verification. The worktree's `vp run dev` server (HMR) is the
only verification target, so a rebuild can never invalidate or race the server the user is looking at.

```bash
vp run task -- dev-url <branch> --wait          # prints the live dev_url (e.g. 127.0.0.1:3939)
curl -s -o /dev/null -w '%{http_code}\n' "$DEV_URL/series/wall"
# Open $DEV_URL/<route> in the browser tab, check behaviour, then re-run the snippets above.
```

### Task status / worktree / ship / clean

When: continue skill phases; any worktree lifecycle op.

```bash
vp run task -- status
vp run task -- status --worktree <branch>
vp run task -- start <type-short-kebab> [--issue N]
vp run task -- ship <branch> --message "<imperative summary>"
vp run task -- clean <branch>
```

### Shipping check

When: personal **Merge** phase after landing on the default branch. This repo uses `vp run task -- ship`, which waits for Cloudflare Workers Builds and then cleans. A standalone `.agents/scripts/check-shipping` is only needed if Merge falls back to raw git.

```bash
vp run task -- ship <branch> --message "<imperative summary>"
```

### Collect / derive (data pipeline)

When: refreshing VocaDB-derived increments or validating setlists (see `.agents/rules/data-sources.md`).

```bash
vp run collect
vp run derive:setlists -- --check
```

### Tour poster audit

When: checking missing or wrong tour posters before/after editing `data/tour-posters.json`.

Source preference (highest first; full text in `poster-intake/README.md`): official vertical poster → official horizontal poster → official tour-site horizontal OG image → cleaned official site screenshot (may be processed twice) → homemade composite from official elements. Do not blindly regenerate `temp/tour-poster-audit.md` after hand edits.

```bash
vp run report:tour-posters
# writes temp/tour-poster-audit.md (gitignored; do not commit)
```

### Sync posters from audit + package

When: after reviewing `temp/tour-poster-audit.md` through a stop tour id; writes originals + `data/tour-posters.json` without editing the markdown, then compresses previews.

```bash
uv run scripts/sync-tour-posters-from-audit.py --through snow-miku-live-2018
vp run posters:package
```

### Sync posters from slim review md + package

When: after editing `temp/tour-poster-review-from-snow-miku-live-2019.md` (title / sourcePage / image embeds); updates those tours only.

```bash
uv run scripts/sync-tour-posters-from-review.py
vp run posters:package   # also rewrites data/poster-artworks.json
```

### Refresh the poster artwork index

When: posters were replaced or added without a full `posters:package`, a wall row shows the same artwork twice, or wall slots/skeletons look the wrong shape (the index also records pixel sizes).

```bash
vp run posters:artworks   # rewrite data/poster-artworks.json from file bytes + sizes
vp test -- --run tests/poster-artworks.test.ts
```

### Tune carousel poster Y percent

When: a homepage banner poster crops the wrong vertical region under the default top focal point.

```bash
# With the feature worktree's Nuxt dev server running:
open "$DEV_URL/dev/carousel-poster-y"
# Slider writes optional carouselYPercent into data/tour-posters.json (omit / 0 = top).
```
