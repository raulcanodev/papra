import { describe, expect, test } from 'vitest';
import { sha256 } from '../shared/crypto/hash';
import { buildAuthorizationRedirectUrl, getConnectionAccess, getPermissionsForAccess, isCodeVerifierValid, isRedirectUriAllowed, isRegisteredRedirectUri, isResourceValid } from './oauth.models';

describe('oauth models', () => {
  test('an app can only come back to a secure address, the own computer or a known desktop app', () => {
    for (const allowed of ['https://chatgpt.com/connector_platform_oauth_redirect', 'http://localhost:3334/callback', 'http://127.0.0.1/cb', 'cursor://anysphere.cursor-mcp/oauth/callback']) {
      expect(isRedirectUriAllowed(allowed), allowed).to.eql(true);
    }

    for (const forbidden of ['http://evil.com/cb', 'javascript:alert(1)', 'data:text/html,hi', 'https://a.com/#token', 'https://user:pass@a.com/', 'nonsense', '']) {
      expect(isRedirectUriAllowed(forbidden), forbidden).to.eql(false);
    }
  });

  test('the return address must be a registered one; only on the own computer may the port change', () => {
    const registeredRedirectUris = ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3000/callback'];

    expect(isRegisteredRedirectUri({ redirectUri: 'https://claude.ai/api/mcp/auth_callback', registeredRedirectUris })).to.eql(true);
    expect(isRegisteredRedirectUri({ redirectUri: 'http://localhost:51234/callback', registeredRedirectUris })).to.eql(true);
    expect(isRegisteredRedirectUri({ redirectUri: 'http://localhost:51234/other', registeredRedirectUris })).to.eql(false);
    expect(isRegisteredRedirectUri({ redirectUri: 'https://claude.ai:444/api/mcp/auth_callback', registeredRedirectUris })).to.eql(false);
    expect(isRegisteredRedirectUri({ redirectUri: 'https://claude.ai/api/mcp/auth_callback/../x', registeredRedirectUris })).to.eql(false);
  });

  test('the verifier must be the one the challenge was made from', () => {
    const codeVerifier = 'a'.repeat(43);
    const codeChallenge = sha256(codeVerifier, { digest: 'base64url' });

    expect(isCodeVerifierValid({ codeVerifier, codeChallenge })).to.eql(true);
    expect(isCodeVerifierValid({ codeVerifier: 'b'.repeat(43), codeChallenge })).to.eql(false);
    expect(isCodeVerifierValid({ codeVerifier, codeChallenge: 'short' })).to.eql(false);
  });

  test('read access has no permission to change anything', () => {
    const permissions = getPermissionsForAccess({ access: 'read' });

    expect(permissions).to.include('invoices:read');
    expect(permissions.some(permission => /:(?:create|update|delete)$/.test(permission))).to.eql(false);
    expect(getConnectionAccess({ permissions })).to.eql('read');
    expect(getConnectionAccess({ permissions: getPermissionsForAccess({ access: 'full' }) })).to.eql('full');
  });

  test('the resource is this Paqui or nothing', () => {
    const serverBaseUrl = 'https://app.test';

    expect(isResourceValid({ resource: undefined, serverBaseUrl })).to.eql(true);
    expect(isResourceValid({ resource: 'https://app.test/mcp', serverBaseUrl })).to.eql(true);
    expect(isResourceValid({ resource: 'https://app.test/', serverBaseUrl })).to.eql(true);
    expect(isResourceValid({ resource: 'https://other.test/mcp', serverBaseUrl })).to.eql(false);
  });

  test('the answer keeps the parameters the app had in its address', () => {
    expect(buildAuthorizationRedirectUrl({ redirectUri: 'https://a.com/cb?x=1', serverBaseUrl: 'https://app.test/', state: 's&1', result: { error: 'access_denied' } }))
      .to
      .eql('https://a.com/cb?x=1&error=access_denied&state=s%261&iss=https%3A%2F%2Fapp.test');
  });
});
