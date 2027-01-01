# miku-concert-stats-mcp

A read-only MCP server for Hatsune Miku concert statistics. Requires Node.js 22.14+
and network access to the [public catalog](https://mcs.rjiazhen.top/api/v1/index.json).
It uses HTTPS GET requests to the public JSON API. No MCP endpoint, API key,
local database or Nuxt process is required. Queries are sent to the catalog.

After publication, configure a client that supports stdio:

```json
{
  "mcpServers": {
    "miku": {
      "command": "pnpm",
      "args": ["dlx", "miku-concert-stats-mcp@0.1.0"]
    }
  }
}
```

Alternatively install with `pnpm add -g miku-concert-stats-mcp` and use
`miku-concert-stats-mcp` as the command with no arguments. It waits for MCP
messages on stdin. Set `MCS_API_ORIGIN` to a trusted alternative site origin
such as `http://localhost:3003` to use its public API. Omit paths like /mcp.

Try asking for the most performed songs in 2024, or search for a performance
by title and city before requesting a setlist. Use filters for available IDs.
[Tool reference and HTTP setup](https://github.com/RJiazhen/miku-concert-stats/blob/main/docs/mcp.md).
