import type { RouteDefinitionContext, ServerInstance } from '../app/server.types';
import type { Config } from '../config/config.types';
import type { AuthorizationRequest } from './oauth.usecases';
import { z } from 'zod';
import { createApiKeysRepository } from '../api-keys/api-keys.repository';
import { forbidDuringImpersonation, requireAuthentication } from '../app/auth/auth.middleware';
import { getUser } from '../app/auth/auth.models';
import { getClientBaseUrl, getServerBaseUrl } from '../config/config.models';
import { legacyValidateJsonBody, legacyValidateParams, legacyValidateQuery } from '../shared/validation/validation.legacy';
import { MAX_REDIRECT_URIS, OAUTH_CONNECTION_ACCESSES, OAUTH_SCOPE, UNUSED_CLIENT_TTL_MS } from './oauth.constants';
import { buildAuthorizationServerMetadata, buildProtectedResourceMetadata, getConnectionAccess, getRedirectHost, isRedirectUriAllowed, isResourceValid } from './oauth.models';
import { createOauthRepository } from './oauth.repository';
import { answerAuthorizationRequest, exchangeAuthorizationCode, getValidAuthorizationRequestClient } from './oauth.usecases';

// The names the OAuth standard gives them: the consent page passes on what it got in its address
const authorizationRequestSchema = z.object({
  client_id: z.string().min(1).max(200),
  redirect_uri: z.string().min(1).max(2_000),
  response_type: z.string().max(50),
  code_challenge: z.string().regex(/^[\w-]{43}$/),
  code_challenge_method: z.string().max(20),
  state: z.string().max(4_000).optional(),
  scope: z.string().max(1_000).optional(),
  resource: z.string().max(2_000).optional(),
});

const registrationSchema = z.object({
  client_name: z.string().trim().min(1).max(200).default('MCP'),
  redirect_uris: z.array(z.string().max(2_000).refine(isRedirectUriAllowed)).min(1).max(MAX_REDIRECT_URIS),
});

const tokenRequestSchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: z.string().min(1).max(200),
  code_verifier: z.string().min(43).max(128),
  client_id: z.string().min(1).max(200),
  redirect_uri: z.string().max(2_000).optional(),
  resource: z.string().max(2_000).optional(),
});

function toAuthorizationRequest(query: z.infer<typeof authorizationRequestSchema>): AuthorizationRequest {
  return {
    clientId: query.client_id,
    redirectUri: query.redirect_uri,
    responseType: query.response_type,
    codeChallenge: query.code_challenge,
    codeChallengeMethod: query.code_challenge_method,
    state: query.state,
    resource: query.resource,
  };
}

// Outside /api because the standard fixes their address: registered before the static files, which answer anything else with the web app
export function registerOauthMetadataRoutes({ app, config }: { app: ServerInstance; config: Config }) {
  const { serverBaseUrl } = getServerBaseUrl({ config });
  const { clientBaseUrl } = getClientBaseUrl({ config });

  for (const suffix of ['', '/mcp']) {
    app.get(`/.well-known/oauth-protected-resource${suffix}`, context => context.json(buildProtectedResourceMetadata({ serverBaseUrl })));
    app.get(`/.well-known/oauth-authorization-server${suffix}`, context => context.json(buildAuthorizationServerMetadata({ serverBaseUrl, clientBaseUrl })));
  }
}

export function registerOauthRoutes(context: RouteDefinitionContext) {
  setupRegisterClientRoute(context);
  setupGetAuthorizationRequestRoute(context);
  setupAnswerAuthorizationRequestRoute(context);
  setupTokenRoute(context);
  setupListConnectionsRoute(context);
  setupDeleteConnectionRoute(context);
}

function setupRegisterClientRoute({ app, db }: RouteDefinitionContext) {
  app.post('/api/oauth/register', async (context) => {
    const parsed = registrationSchema.safeParse(await context.req.json().catch(() => undefined));

    if (!parsed.success) {
      const isRedirectUriIssue = parsed.error.issues.some(({ path }) => path[0] === 'redirect_uris');
      return context.json({ error: isRedirectUriIssue ? 'invalid_redirect_uri' : 'invalid_client_metadata', error_description: 'Send a client_name and at least one https redirect URI' }, 400);
    }

    const oauthRepository = createOauthRepository({ db });
    await oauthRepository.deleteUnusedClients({ createdBefore: new Date(Date.now() - UNUSED_CLIENT_TTL_MS) });

    const { client } = await oauthRepository.createClient({ name: parsed.data.client_name, redirectUris: parsed.data.redirect_uris });

    return context.json({
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1_000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: OAUTH_SCOPE,
    }, 201);
  });
}

function setupGetAuthorizationRequestRoute({ app, db, config }: RouteDefinitionContext) {
  app.get(
    '/api/oauth/authorization',
    requireAuthentication(),
    legacyValidateQuery(authorizationRequestSchema),
    async (context) => {
      const request = toAuthorizationRequest(context.req.valid('query'));
      const { serverBaseUrl } = getServerBaseUrl({ config });
      const { client } = await getValidAuthorizationRequestClient({ request, serverBaseUrl, oauthRepository: createOauthRepository({ db }) });

      return context.json({ client: { name: client.name, redirectHost: getRedirectHost({ redirectUri: request.redirectUri }) } });
    },
  );
}

function setupAnswerAuthorizationRequestRoute({ app, db, config }: RouteDefinitionContext) {
  app.post(
    '/api/oauth/authorization',
    requireAuthentication(),
    // An app connected while impersonating would keep the access once the impersonation is over
    forbidDuringImpersonation(),
    legacyValidateJsonBody(z.object({
      request: authorizationRequestSchema,
      decision: z.discriminatedUnion('approved', [
        z.object({ approved: z.literal(true), access: z.enum(OAUTH_CONNECTION_ACCESSES) }),
        z.object({ approved: z.literal(false) }),
      ]),
    })),
    async (context) => {
      const { userId } = getUser({ context });
      const { request, decision } = context.req.valid('json');
      const { serverBaseUrl } = getServerBaseUrl({ config });

      const { redirectUrl } = await answerAuthorizationRequest({
        request: toAuthorizationRequest(request),
        decision,
        userId,
        serverBaseUrl,
        oauthRepository: createOauthRepository({ db }),
      });

      return context.json({ redirectUrl });
    },
  );
}

function setupTokenRoute({ app, db, config }: RouteDefinitionContext) {
  app.post('/api/oauth/token', async (context) => {
    context.header('Cache-Control', 'no-store');

    const body = await context.req.parseBody().catch(() => ({}));
    const parsed = tokenRequestSchema.safeParse(body);

    if (!parsed.success) {
      const isGrantIssue = parsed.error.issues.some(({ path }) => path[0] === 'grant_type');
      return context.json({ error: isGrantIssue ? 'unsupported_grant_type' : 'invalid_request' }, 400);
    }

    const { code, code_verifier: codeVerifier, client_id: clientId, redirect_uri: redirectUri, resource } = parsed.data;
    const { serverBaseUrl } = getServerBaseUrl({ config });

    if (!isResourceValid({ resource, serverBaseUrl })) {
      return context.json({ error: 'invalid_target' }, 400);
    }

    const { token } = await exchangeAuthorizationCode({
      code,
      codeVerifier,
      clientId,
      redirectUri,
      oauthRepository: createOauthRepository({ db }),
      apiKeyRepository: createApiKeysRepository({ db }),
    });

    if (token === undefined) {
      return context.json({ error: 'invalid_grant' }, 400);
    }

    return context.json({ access_token: token, token_type: 'Bearer', scope: OAUTH_SCOPE });
  });
}

function setupListConnectionsRoute({ app, db }: RouteDefinitionContext) {
  app.get('/api/oauth/connections', requireAuthentication(), async (context) => {
    const { userId } = getUser({ context });
    const { connections } = await createOauthRepository({ db }).listUserConnections({ userId });

    return context.json({ connections: connections.map(({ permissions, ...connection }) => ({ ...connection, access: getConnectionAccess({ permissions }) })) });
  });
}

function setupDeleteConnectionRoute({ app, db }: RouteDefinitionContext) {
  app.delete('/api/oauth/connections/:connectionId', requireAuthentication(), legacyValidateParams(z.object({ connectionId: z.string() })), async (context) => {
    const { userId } = getUser({ context });
    const { connectionId } = context.req.valid('param');
    await createOauthRepository({ db }).deleteUserConnection({ connectionId, userId });

    return context.body(null, 204);
  });
}
