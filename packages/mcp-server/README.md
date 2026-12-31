# Paqui MCP server

Transport-independent MCP core plus a local stdio entrypoint for Paqui.

## Local usage

Build the package, then configure your MCP client to run `paqui-mcp` with:

- `PAPRA_API_KEY`: a Paqui API key.
- `PAPRA_API_URL`: optional API base URL; defaults to `https://api.heypaqui.com`.
- `MCP_SERVER_NAME`: optional public MCP server name, so a future product rename does not require changing the tool architecture.

The local transport includes `upload_document`, because it is allowed to read a local path. The remote HTTP transport intentionally omits local-file tools.

## What programs see

ChatGPT, Claude and the like read the list of tools when they connect and keep it. So the list is five names that never change, and what can be done in Paqui (the actions) stays in the server, where a new one is found at once, without connecting again:

| Name | What it does | Approval |
| --- | --- | --- |
| `paqui_find` | Finds actions by words or by name, with what they take and what runs them | No |
| `paqui_read` | Runs an action that only reads | No |
| `paqui_write` | Creates or changes something that can be changed back | What the program decides: ChatGPT asks by default |
| `paqui_send` | Something final or that reaches other people: issuing, emailing, inviting | Yes (`destructiveHint`) |
| `paqui_delete` | Removes something | Yes (`destructiveHint`) |

There is one for each risk so that people can always allow `paqui_read` and still approve the rest. An action only runs with its own. The program is who asks, with the annotations of the tool; the last three also take a `summary`, the sentence that the person reads there instead of an id.

Do not rename these five, add others or change what they take: everybody would have to connect again. `server.test.ts` fails if you do. Until December 2026 every action was a tool; who connected then can still call them by their name, although they are not listed.

## Actions

They come from the shared catalog (`@paqui/tool-catalog`, see its README for the complete list with risk level and API key permission): organizations, workspace search, documents, tags, contacts (customers, suppliers, sales representatives), products and tax rates, issued invoices, delivery notes, price lists, due dates, received invoices, business figures, the set-up of the account and its invoicing, team, fiscal profile, quarterly taxes, fiscal calendar and a Spanish tax reference. Each one needs the matching API key permission, so a key can be limited to read-only.

## Adding actions

Add the definition to the catalog (`packages/tool-catalog/src/domains`) and register it in `src/catalog.ts`: this server and the in-app assistant both pick it up. Only actions that cannot go through the REST API (like `upload_document`, which reads a local path) live here, in `src/tools`. Keep transport, credentials, and HTTP lifecycle concerns outside tool modules.
