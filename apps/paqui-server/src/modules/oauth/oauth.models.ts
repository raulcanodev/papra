import type { ApiKeyPermissions } from '../api-keys/api-keys.types';
import type { OAUTH_CONNECTION_ACCESSES } from './oauth.constants';
import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { API_KEY_PERMISSIONS_VALUES } from '../api-keys/api-keys.constants';
import { sha256 } from '../shared/crypto/hash';
import { NATIVE_APP_REDIRECT_PROTOCOLS, OAUTH_SCOPE } from './oauth.constants';

export type ConnectionAccess = (typeof OAUTH_CONNECTION_ACCESSES)[number];

const LOOPBACK_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

function parseUrl(value: string) {
  return URL.canParse(value) ? new URL(value) : undefined;
}

function isLoopbackUrl(url: URL) {
  return url.protocol === 'http:' && LOOPBACK_HOSTNAMES.includes(url.hostname);
}

export function isRedirectUriAllowed(redirectUri: string) {
  const url = parseUrl(redirectUri);

  if (!url || url.hash !== '' || url.username !== '' || url.password !== '') {
    return false;
  }

  return url.protocol === 'https:' || isLoopbackUrl(url) || NATIVE_APP_REDIRECT_PROTOCOLS.includes(url.protocol);
}

/**
 * The address must be exactly one of the registered ones. Apps on the user's computer listen on a free port,
 * so for those the port may be different (RFC 8252, section 7.3).
 */
export function isRegisteredRedirectUri({ redirectUri, registeredRedirectUris }: { redirectUri: string; registeredRedirectUris: string[] }) {
  if (registeredRedirectUris.includes(redirectUri)) {
    return true;
  }

  const url = parseUrl(redirectUri);

  if (!url || !isLoopbackUrl(url) || !isRedirectUriAllowed(redirectUri)) {
    return false;
  }

  return registeredRedirectUris.some((registered) => {
    const registeredUrl = parseUrl(registered);

    return registeredUrl !== undefined
      && isLoopbackUrl(registeredUrl)
      && registeredUrl.hostname === url.hostname
      && registeredUrl.pathname === url.pathname
      && registeredUrl.search === url.search;
  });
}

export function isCodeVerifierValid({ codeVerifier, codeChallenge }: { codeVerifier: string; codeChallenge: string }) {
  const expected = Buffer.from(codeChallenge);
  const actual = Buffer.from(sha256(codeVerifier, { digest: 'base64url' }));

  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function getPermissionsForAccess({ access }: { access: ConnectionAccess }): ApiKeyPermissions[] {
  return access === 'full' ? [...API_KEY_PERMISSIONS_VALUES] : API_KEY_PERMISSIONS_VALUES.filter(permission => permission.endsWith(':read'));
}

export function getConnectionAccess({ permissions }: { permissions: ApiKeyPermissions[] }): ConnectionAccess {
  return permissions.every(permission => permission.endsWith(':read')) ? 'read' : 'full';
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '');
}

export function getMcpUrl({ serverBaseUrl }: { serverBaseUrl: string }) {
  return `${trimTrailingSlash(serverBaseUrl)}/mcp`;
}

export function getProtectedResourceMetadataUrl({ serverBaseUrl }: { serverBaseUrl: string }) {
  return `${trimTrailingSlash(serverBaseUrl)}/.well-known/oauth-protected-resource`;
}

// Some apps send the address of the MCP and others the one of the server: both are this Paqui
export function isResourceValid({ resource, serverBaseUrl }: { resource: string | undefined; serverBaseUrl: string }) {
  return resource === undefined || [getMcpUrl({ serverBaseUrl }), trimTrailingSlash(serverBaseUrl)].includes(trimTrailingSlash(resource));
}

export function buildProtectedResourceMetadata({ serverBaseUrl }: { serverBaseUrl: string }) {
  return {
    resource: getMcpUrl({ serverBaseUrl }),
    resource_name: 'Paqui',
    authorization_servers: [trimTrailingSlash(serverBaseUrl)],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ['header'],
  };
}

export function buildAuthorizationServerMetadata({ serverBaseUrl, clientBaseUrl }: { serverBaseUrl: string; clientBaseUrl: string }) {
  const issuer = trimTrailingSlash(serverBaseUrl);

  return {
    issuer,
    authorization_endpoint: `${trimTrailingSlash(clientBaseUrl)}/connect/authorize`,
    token_endpoint: `${issuer}/api/oauth/token`,
    registration_endpoint: `${issuer}/api/oauth/register`,
    scopes_supported: [OAUTH_SCOPE],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  };
}

export function buildAuthorizationRedirectUrl({ redirectUri, serverBaseUrl, state, result }: {
  redirectUri: string;
  serverBaseUrl: string;
  state?: string;
  result: { code: string } | { error: string };
}) {
  const url = new URL(redirectUri);

  for (const [key, value] of Object.entries({ ...result, state, iss: trimTrailingSlash(serverBaseUrl) })) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
}

export function getRedirectHost({ redirectUri }: { redirectUri: string }) {
  const url = new URL(redirectUri);

  return url.host === '' ? url.protocol : url.host;
}
