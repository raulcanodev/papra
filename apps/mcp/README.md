# Paqui remote MCP

Stateless Streamable HTTP transport for `@paqui/mcp-server`.

## Configuration

- `PORT` and `HOST`: listener settings; defaults to `3100` and `0.0.0.0`.
- `PAPRA_API_URL`: Paqui API base URL.
- `PAPRA_API_TIMEOUT_MS`: upstream timeout, default `30000`.
- `MCP_SERVER_NAME`: public MCP server name, default `paqui`.
- `MCP_ALLOWED_HOSTS`: optional comma-separated host allowlist.
- `MCP_ALLOWED_ORIGINS`: optional comma-separated browser-origin allowlist.

Clients send their Paqui API key as `Authorization: Bearer ...`. Every MCP request gets its own authenticated API client and stateless transport. `/health` is public; `/` and `/mcp` are MCP endpoints.

This service only takes API keys and publishes no OAuth discovery metadata. To connect ChatGPT or Claude without a key, use the `/mcp` endpoint of the app server (see `docs/mcp-architecture.md`).
