# Public API: keep contract docs and skill in sync

`/api/v1` is the public contract for external AI agents. When adding, renaming, changing parameters, or removing an endpoint, update the interface docs and the skill in the **same** commit — never ship route code alone.

## One registry, four places that must stay aligned

`shared/api-endpoints.ts` is the registry: every public endpoint with its request path, query parameters and their defaults, response fields, errors, and the prose of its reference file.

1. `shared/api-endpoints.ts` → the registry itself. Change it first; everything else follows.
2. `skills/query-concert-stats/endpoints/<name>.md`: **one file per endpoint (or closely related family)**, with frontmatter `name` / `description`, covering request, params and defaults, response fields, how to answer from them, and common errors. New endpoint → new file; do not dump details back into `SKILL.md`. The request, parameter, field, and error sections are **generated** — edit the registry and run `vp run build:skill-docs`; everything outside the `<!-- generated:… -->` markers is hand-written and must survive a regeneration unchanged.
3. `skills/query-concert-stats/SKILL.md`: facade only — when to use the skill, wording rules, counting semantics, endpoint table (links to sub-docs), workflows index, answer checklist. The generator owns only the marked endpoint table in `SKILL.md`. Keep workflows, counting rules and answer guidance outside the markers.
4. `docs/architecture.md` sections on the public read-only JSON API and the skill: endpoint roles, build artifacts, data sources, sub-doc layout.

`vp run build:catalog` regenerates `public/api` and `server/assets/api` only; it does not refresh prose. `vp run build:skill-docs` regenerates the skill endpoint table and reference files from the registry, and `vp run build:skill-docs -- --check` fails when they are stale. `scripts/build-api.ts` publishes the `index.json` path list from the same registry, so `index.json` cannot drift from the skill.

`tests/skill-docs.test.ts` asserts that the registry, the `SKILL.md` endpoint table, the reference files, and the built `index.json` stay in sync, and that running the generator changes nothing.

## Sub-doc style

- Only what this endpoint needs beyond the facade: params, defaults, field meaning, counting differences, common errors. Do not copy wording rules or 场次/演出 definitions.
- Keep each file readable in one pass; lists for fields; `json` examples marked as “fields change as data updates.”
- Served as `/skill/endpoints/<name>.md`; path must match `^endpoints/[a-z-]+\.md$`; lowercase hyphenated names.
- Spell out defaults and counting differences. If the same param defaults differently per endpoint, name it (`includeBroadcast`: off by default on `rank`, on by default on `timeline`; `include`: every cut on `timeline`, every row section on `rank`).
- External agents cannot read source; never write “see the code.”
- Prefer reusing aggregations in `shared/`; do not reimplement stats inside the Worker.
- Lock “page and API same numbers” with tests (see `tests/timeline-api.test.ts`); when counting rules change, fail the test first, then fix.
- Preprocessed endpoint data belongs under `server/assets/` and is produced by `scripts/build-api.ts` — do not ship SQLite as a Worker asset.
