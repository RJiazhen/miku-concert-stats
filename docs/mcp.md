# Concert statistics over MCP

## Local HTTP

From the checkout root after `vp install`, run
`env NUXT_IGNORE_LOCK=1 vp run dev -- --port 3003`.
If already running, reuse it. In Inspector select Streamable HTTP, enter
`http://localhost:3003/mcp`, then Connect → Tools → List Tools.
From another terminal, without opening a browser:

```sh
pnpm dlx @modelcontextprotocol/inspector --cli http://localhost:3003/mcp --transport http --method tools/list
pnpm dlx @modelcontextprotocol/inspector --cli http://localhost:3003/mcp --transport http --method tools/call --tool-name search --tool-arg q=Melt
```

Use its local port in the examples below. The SDK speaks stateless Streamable
HTTP with JSON responses. No API key, extra process or database is needed.

For clients accepting an HTTP URL under `mcpServers`:

```json
{
  "mcpServers": {
    "miku-concert-stats": { "url": "http://localhost:3003/mcp" }
  }
}
```

For Codex:

```toml
[mcp_servers.miku-concert-stats]
url = "http://localhost:3003/mcp"
```

Clients must reach the server directly. Local development accepts loopback hosts.
After deployment use the configured HTTPS site origin plus `/mcp`.
POST only. A supplied Origin must match the request origin. No cross-origin
browser support, legacy SSE endpoint or persistent sessions on this route.

## Local stdio

Run `vp run build:mcp`, then point your client at the compiled script.
Use absolute paths. Start the binary directly so build logs never reach stdout.

```json
{
  "mcpServers": {
    "miku": {
      "command": "node",
      "args": ["/absolute/path/to/checkout/packages/mcp/dist/packages/mcp/src/cli.js"]
    }
  }
}
```

To inspect the CLI from the repo root:

```sh
pnpm dlx @modelcontextprotocol/inspector --cli node packages/mcp/dist/packages/mcp/src/cli.js --method tools/list
```

The CLI reads https://mcs.rjiazhen.top/api/v1/ directly, even before the
HTTP MCP route is deployed. To read local data, set the client environment
variable `MCS_API_ORIGIN=http://localhost:3003`. Queries go to that server.
See [installed usage](../packages/mcp/README.md) after npm publication.

## Mapping from query-concert-stats

| Skill task | MCP tools | Example arguments |
| --- | --- | --- |
| Counts, modes and filter values | index, filters | `{}` |
| Resolve titles, aliases, producers and series | search | `{"q":"メルト","type":"songs"}` |
| Find shows, then read one setlist | performances, setlist | `{"q":"Magical Mirai 2024 Tokyo"}` then `{"id":7215,"show":"1"}` |
| Top songs by show or event | rank | `{"series":"81","mode":"event","limit":10}` |
| First appearances | debuts | `{"year":2024,"series":81}` |
| Annual statistics | timeline | `{"yearFrom":2020,"yearTo":2024,"includePerformances":false}` |
| Browse indexes | songs, series, tours, producers, cities | `{"offset":20,"limit":10}` |
| Read details and attribution | song, performance, seriesDetail, producer, tour | Numeric id for the first three, string id for producer and tour |
| Inspect data and compare editions | qualityReport, setlistDifferences | `{}` |

The six indexes including performances return total and offset, with 20 rows
by default and at most 50. Performance matching is fuzzy. Confirm ambiguous
candidates before using an ID. Omit show to inspect show labels first.
Use tools/list for query-specific defaults and types. Results are JSON text.
Detail files and reports can be large. Prefer setlist, narrow year ranges
or use include where supported. Tool failures carry isError.

The tools supply catalog data. The client handles language, citations,
clarifying questions and any external research described by the Skill.
There is no arbitrary URL, write operation or model call.

Run `vp run check:mcp -- http://localhost:3003/mcp` against the running
server to exercise initialization, discovery, queries and error handling.

## Maintainer release checklist

1. The root stays private. Check ownership and availability of
   `miku-concert-stats-mcp` before the initial release. If package settings
   are unavailable until first publication, an authorized maintainer must
   bootstrap the package manually with 2FA using a reviewed tarball
   (`pnpm --dir packages/mcp pack`). Never add an npm token to CI.
2. Protect the GitHub environment `npm` with main-only deployment rules
   and required reviewers where available. In npm package settings add a
   GitHub Actions trusted publisher with owner `RJiazhen`, repository
   `miku-concert-stats`, workflow filename `publish-mcp.yml`, environment
   `npm`, and publish permission. Configure this shortly before release.
   npm requires the first successful trusted publish within two days.
3. Update the stable version in `packages/mcp/package.json` and the example
   in its README. Use a new version after bootstrap. Once reviewed on main,
   manually dispatch **Publish MCP to npm** on main with that exact version
   (no v prefix). Pushes, tags and PRs cannot initiate a release.
4. Verification installs from the frozen lockfile and exercises the installed
   tarball against a local API fixture. The separate GitHub-hosted publish job
   requests OIDC and publishes only that tarball to the public registry.
   A full rerun regenerates the artifact. Published versions cannot be reused.
   Verify the package on npm and disable token publishing after OIDC works.

The workflow uses Node 24 with bundled npm (minimum npm 11.5.1).
[Trusted publishing and provenance](https://docs.npmjs.com/trusted-publishers/)
and [GitHub OIDC permissions](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-cloud-providers).
