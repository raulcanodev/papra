import type { Database } from '../app/database/database.types';
import type { Context, ServerInstance } from '../app/server.types';
import type { Config } from '../config/config.types';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createPaquiMcpServer } from '@paqui/mcp-server';
import { RestPaquiApiClient } from '@paqui/mcp-server/api';
import { looksLikeAnApiKey } from '../api-keys/api-keys.models';
import { createApiKeysRepository } from '../api-keys/api-keys.repository';
import { getApiKey } from '../api-keys/api-keys.usecases';
import { getServerBaseUrl } from '../config/config.models';
import { OAUTH_SCOPE } from '../oauth/oauth.constants';
import { getProtectedResourceMetadataUrl } from '../oauth/oauth.models';
import { addLogContext } from '../shared/logger/logger';

function jsonRpcError(message: string) {
  return { jsonrpc: '2.0' as const, error: { code: -32_000, message }, id: null };
}

/**
 * The MCP server, in the same address as the app so there is nothing else to deploy: agents connect to <paqui>/mcp.
 * Each tool calls the REST API in process with the token of the agent: same permissions and validations as anyone else.
 *
 * Registered before the static files (which answer any other path with the web app) and before the API key middleware
 * (which rejects unknown tokens without telling the agent where to sign in).
 */
export function registerMcpRoutes({ app, db, config }: { app: ServerInstance; db: Database; config: Config }) {
  const apiKeyRepository = createApiKeysRepository({ db });
  const { serverBaseUrl } = getServerBaseUrl({ config });

  const requestSignIn = (context: Context, { isTokenInvalid }: { isTokenInvalid: boolean }) => {
    // This header is what makes ChatGPT and Claude open the sign in page of Paqui
    context.header('WWW-Authenticate', [
      `Bearer resource_metadata="${getProtectedResourceMetadataUrl({ serverBaseUrl })}"`,
      `scope="${OAUTH_SCOPE}"`,
      ...(isTokenInvalid ? ['error="invalid_token"'] : []),
    ].join(', '));

    return context.json(jsonRpcError(isTokenInvalid ? 'The access to Paqui was removed or is not valid' : 'Sign in to Paqui to continue'), 401);
  };

  app.all('/mcp', async (context) => {
    const token = /^Bearer\s+(\S+)$/i.exec(context.req.header('authorization') ?? '')?.[1];

    if (token === undefined) {
      return requestSignIn(context, { isTokenInvalid: false });
    }

    const { apiKey } = looksLikeAnApiKey(token) ? await getApiKey({ token, apiKeyRepository }) : { apiKey: undefined };

    if (!apiKey) {
      return requestSignIn(context, { isTokenInvalid: true });
    }

    addLogContext({ userId: apiKey.userId, authType: 'mcp', apiKeyId: apiKey.id });

    // Stateless: there is no stream to resume nor session to close
    if (context.req.method !== 'POST') {
      context.header('Allow', 'POST');
      return context.json(jsonRpcError('Method not allowed'), 405);
    }

    await apiKeyRepository.markApiKeyAsUsed({ apiKeyId: apiKey.id });

    const client = new RestPaquiApiClient({
      apiUrl: 'http://localhost',
      apiKey: token,
      fetchFn: async (input, init) => app.request(input as string, init),
    });
    const server = createPaquiMcpServer(client, { enableLocalFileTools: false });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });

    try {
      await server.connect(transport);
      return await transport.handleRequest(context.req.raw);
    } finally {
      await server.close();
    }
  });
}
