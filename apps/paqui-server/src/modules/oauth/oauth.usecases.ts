import type { ApiKeysRepository } from '../api-keys/api-keys.repository';
import type { ConnectionAccess } from './oauth.models';
import type { OauthRepository } from './oauth.repository';
import { createApiKey } from '../api-keys/api-keys.usecases';
import { sha256 } from '../shared/crypto/hash';
import { generateRandomString } from '../shared/random/random.services';
import { AUTHORIZATION_CODE_TTL_MS } from './oauth.constants';
import { createOauthClientInvalidError, createOauthRequestInvalidError } from './oauth.errors';
import { buildAuthorizationRedirectUrl, getPermissionsForAccess, isCodeVerifierValid, isRegisteredRedirectUri, isResourceValid } from './oauth.models';

export type AuthorizationRequest = {
  clientId: string;
  redirectUri: string;
  responseType: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state?: string;
  resource?: string;
};

export async function getValidAuthorizationRequestClient({ request, serverBaseUrl, oauthRepository }: { request: AuthorizationRequest; serverBaseUrl: string; oauthRepository: OauthRepository }) {
  const { client } = await oauthRepository.getClient({ clientId: request.clientId });

  if (!client || !isRegisteredRedirectUri({ redirectUri: request.redirectUri, registeredRedirectUris: client.redirectUris })) {
    throw createOauthClientInvalidError();
  }

  if (request.responseType !== 'code' || request.codeChallengeMethod !== 'S256' || !isResourceValid({ resource: request.resource, serverBaseUrl })) {
    throw createOauthRequestInvalidError();
  }

  return { client };
}

export async function answerAuthorizationRequest({ request, userId, decision, serverBaseUrl, oauthRepository, now = new Date() }: {
  request: AuthorizationRequest;
  userId: string;
  decision: { approved: true; access: ConnectionAccess } | { approved: false };
  serverBaseUrl: string;
  oauthRepository: OauthRepository;
  now?: Date;
}) {
  const { client } = await getValidAuthorizationRequestClient({ request, serverBaseUrl, oauthRepository });
  const { redirectUri, state, codeChallenge } = request;

  if (!decision.approved) {
    return { redirectUrl: buildAuthorizationRedirectUrl({ redirectUri, serverBaseUrl, state, result: { error: 'access_denied' } }) };
  }

  const code = generateRandomString({ length: 64 });

  await oauthRepository.saveAuthorizationCode({
    codeHash: sha256(code),
    clientId: client.id,
    userId,
    redirectUri,
    codeChallenge,
    permissions: getPermissionsForAccess({ access: decision.access }),
    expiresAt: new Date(now.getTime() + AUTHORIZATION_CODE_TTL_MS),
    now,
  });

  return { redirectUrl: buildAuthorizationRedirectUrl({ redirectUri, serverBaseUrl, state, result: { code } }) };
}

/** The access token is a Paqui API key that belongs to the connection. Undefined when the code cannot be exchanged. */
export async function exchangeAuthorizationCode({ code, codeVerifier, clientId, redirectUri, oauthRepository, apiKeyRepository, now = new Date() }: {
  code: string;
  codeVerifier: string;
  clientId: string;
  redirectUri?: string;
  oauthRepository: OauthRepository;
  apiKeyRepository: ApiKeysRepository;
  now?: Date;
}) {
  const { authorizationCode } = await oauthRepository.consumeAuthorizationCode({ codeHash: sha256(code), now });

  if (
    !authorizationCode
    || authorizationCode.clientId !== clientId
    || (redirectUri !== undefined && authorizationCode.redirectUri !== redirectUri)
    || !isCodeVerifierValid({ codeVerifier, codeChallenge: authorizationCode.codeChallenge })
  ) {
    return { token: undefined };
  }

  const { userId, permissions } = authorizationCode;
  const { client } = await oauthRepository.getClient({ clientId });

  if (!client) {
    return { token: undefined };
  }

  const { apiKey, token } = await createApiKey({ name: client.name, userId, permissions, organizationIds: [], allOrganizations: true, apiKeyRepository });
  await oauthRepository.saveConnection({ apiKeyId: apiKey.id, clientId, userId, now });

  return { token };
}
