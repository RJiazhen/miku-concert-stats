# Public API: keep contract docs and skill in sync

`/api/v1` is the public contract for external AI agents. When adding, renaming, changing parameters, or removing an endpoint, update the interface docs and the skill in the **same** commit — never ship route code alone.

## Contract sources

For a new flat GET endpoint, follow `server/api/v1/setlist.get.ts`. Export `const publicApi` with Zod query and response objects, a summary and a valid response example. Use the schemas in the handler. Keep runtime-only imports lazy. The route filename supplies the URL and index key. Use lowercase letters and hyphens. Set `reference` only to join an existing family. Keep internal routes free of the opt-in export.

For a static endpoint add a `*.json.ts` module in `scripts/resources/`. Its path determines the URL. Export a resource with the index key, reference family, summary, executable response schema, example and builder. For a detail path use `[id]` and supply an id schema. Reuse summary schemas for detail records. The generator discovers both kinds of operations automatically.

Edit workflows and counting semantics in `scripts/skill-templates/SKILL.md.in` and the family templates. Preserve the single content slot. Keep the generated `references.json` manifest in the same commit. The generator removes obsolete files listed there.

Run `vp run build:catalog` for the catalog and full API index. Run `vp run build:skill-docs` for the OpenAPI document, Skill table, references and existing index. Verify with `vp run build:skill-docs -- --check` and `vp test tests/skill-docs.test.ts`. Commit generated Markdown with the route.

## Sub-doc style

- Only what this endpoint needs beyond the facade: params, defaults, field meaning, counting differences, common errors. Do not copy wording rules or 场次/演出 definitions.
- Keep each file readable in one pass; lists for fields; `json` examples marked as “fields change as data updates.”
- Served as `/skill/endpoints/<name>.md`; path must match `^endpoints/[a-z-]+\.md$`; lowercase hyphenated names.
- Spell out defaults and counting differences. If the same param defaults differently per endpoint, name it (`includeBroadcast`: off by default on `rank`, on by default on `timeline`; `include`: every cut on `timeline`, every row section on `rank`).
- External agents cannot read source; never write “see the code.”
- Prefer reusing aggregations in `shared/`; do not reimplement stats inside the Worker.
- Lock “page and API same numbers” with tests (see `tests/timeline-api.test.ts`); when counting rules change, fail the test first, then fix.
- Preprocessed endpoint data belongs under `server/assets/` and is produced by `scripts/build-api.ts` — do not ship SQLite as a Worker asset.
