# Paqui MCP architecture

Paqui's MCP integration follows the same layered shape as Dopost's MCP server:

1. `packages/mcp-server` owns the transport-independent server factory, REST API client, and tools.
2. Its `src/index.ts` provides a local stdio entrypoint and enables local-file tools.
3. The app server serves the same core at `/mcp` (`apps/paqui-server/src/modules/mcp`), on the address of the app: this is the one people connect from ChatGPT or Claude. It accepts OAuth access tokens and API keys.
4. `apps/mcp` exposes the core as a separate service through stateless Streamable HTTP, with API keys only.
5. The remote transports disable local-file tools and contain HTTP-only concerns such as CORS, allowed hosts, request IDs, health checks, and structured logs.

## Tool catalog

Tools are defined once in `packages/tool-catalog` (see its README for the full list) and consumed by two transports:

- the MCP server finds and runs every definition over HTTP with the API key (`packages/mcp-server/src/tools`). Programs only see `paqui_find`, `paqui_read`, `paqui_write`, `paqui_send` and `paqui_delete`, which never change, so a new tool of the catalog reaches everyone who is connected as soon as it is deployed. See the README of the package;
- the in-app assistant runs the same definitions in-process with the user's session; reads run right away, the rest become approval cards (`apps/paqui-server/src/modules/ai-assistant/tools/catalog-tools.ts`).

A definition holds the name, the description written for the model, the zod input, a risk level (`read`, `write`, `send`, `delete`), the API key permission it needs and a `run` function that only talks to Paqui's public REST API. Adding a tool is one definition in `src/domains` plus an entry in `src/catalog.ts`; both transports pick it up. Tools take and return human units (euros, percentages) and convert to the API's cents and basis points at the edge.

Handlers never import server repositories or database code, so MCP, assistant and web app enforce the same API-key permissions and organization membership rules. The only tool outside the catalog is `upload_document`, which reads a local path and exists for the stdio transport only.

The permissions an API key can carry are declared in the catalog too (`API_KEY_PERMISSIONS`), and the API routes that tools use open themselves to API keys with `requireAuthentication({ apiKeyPermissions })`.

## Authentication

The stdio server reads `PAPRA_API_KEY` from its process environment. The remote service accepts that same credential in the Bearer header, validates it against `/api/api-keys/current`, and creates a fresh REST client per MCP request. Credentials are never stored globally.

The app server is also an OAuth 2.1 authorization server (`apps/paqui-server/src/modules/oauth`), so a person connects their agent by pasting a URL, without creating a key:

1. The agent calls `/mcp` without a token and gets a 401 that points to `/.well-known/oauth-protected-resource`, which leads to `/.well-known/oauth-authorization-server`.
2. It registers itself (`POST /api/oauth/register`, dynamic client registration) and opens `/connect/authorize` in the browser, with PKCE (`S256` only).
3. The person signs in if needed and chooses between full access and read only.
4. The agent exchanges the code at `POST /api/oauth/token`. The access token is an API key tied to that connection, so permissions and membership rules are the ones of any API key.

Connections are listed and revoked in Settings, Connections (`/connections`).

## Setting up an account

A new user chooses in the onboarding between the step by step wizard and their own agent. The agent starts with `get_account_setup`, creates the organization, fills the fiscal data, numbering, design and payment details, and ends with `complete_setup`; the onboarding page follows its progress. The instructions the agent gets are in `packages/mcp-server/src/setup-guide.ts` and `prompts.ts`.

The public MCP server name is configured through `MCP_SERVER_NAME`; deployment URLs are environment-driven. A future SaaS rename therefore does not require changing tool modules or the transport layout.

## Compatibility

New tool inputs should be additive and optional. A breaking schema or behavior change should use a new tool name, while the old tool remains available during migration. The five names that programs see, and what they take, do not change.
