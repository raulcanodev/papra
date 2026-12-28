import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../app/database/database.test-utils';
import { createServer } from '../app/server';
import { createTestServerDependencies } from '../app/server.test-utils';
import { overrideConfig } from '../config/config.test-utils';
import { ORGANIZATION_ROLES } from '../organizations/organizations.constants';
import { sha256 } from '../shared/crypto/hash';

const REDIRECT_URI = 'https://chatgpt.com/connector_platform_oauth_redirect';
const CODE_VERIFIER = 'v'.repeat(64);

async function setup() {
  const { db } = await createInMemoryDatabase({
    users: [{ id: 'usr_1', email: 'user@test.com' }, { id: 'usr_2', email: 'other@test.com' }],
    organizations: [{ id: 'org_222222222222222222222222', name: 'Other' }],
    organizationMembers: [{ organizationId: 'org_222222222222222222222222', userId: 'usr_2', role: ORGANIZATION_ROLES.OWNER }],
  });
  const { app } = createServer(createTestServerDependencies({ db, config: overrideConfig({ env: 'test', appBaseUrl: 'https://app.test' }) }));

  const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  const register = async () => {
    const response = await app.request('/api/oauth/register', json({ client_name: 'ChatGPT', redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: 'none' }));
    expect(response.status).to.eql(201);
    return (await response.json() as { client_id: string }).client_id;
  };

  const getRequest = (clientId: string, overrides: Record<string, string> = {}) => ({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    code_challenge: sha256(CODE_VERIFIER, { digest: 'base64url' }),
    code_challenge_method: 'S256',
    state: 'abc',
    resource: 'https://app.test/mcp',
    ...overrides,
  });

  const approve = async ({ clientId, access = 'full' }: { clientId: string; access?: string }) => {
    const response = await app.request('/api/oauth/authorization', json({ request: getRequest(clientId), decision: { approved: true, access } }), { loggedInUserId: 'usr_1' });
    expect(response.status).to.eql(200);
    return new URL((await response.json() as { redirectUrl: string }).redirectUrl);
  };

  const exchange = async (params: Record<string, string>) => app.request('/api/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER, ...params }).toString(),
  });

  const connect = async ({ access }: { access?: string } = {}) => {
    const clientId = await register();
    const url = await approve({ clientId, access });
    const response = await exchange({ client_id: clientId, code: url.searchParams.get('code')! });
    return { clientId, token: (await response.json() as { access_token: string }).access_token };
  };

  const callMcp = async ({ token, method, params }: { token?: string; method: string; params?: unknown }) => app.request('/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'accept': 'application/json, text/event-stream',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });

  const callTool = async <T = Record<string, unknown>>(token: string, name: string, args: Record<string, unknown> = {}) => {
    const response = await callMcp({ token, method: 'tools/call', params: { name, arguments: args } });
    expect(response.status).to.eql(200);
    return (await response.json() as { result: { isError?: boolean; structuredContent: T; content: { text: string }[] } }).result;
  };

  return { app, json, register, getRequest, approve, exchange, connect, callMcp, callTool };
}

describe('mcp e2e', () => {
  test('without access, the agent is told where to sign in and the metadata leads it there', async () => {
    const { app, callMcp } = await setup();

    for (const token of [undefined, 'nonsense', `ppapi_${'a'.repeat(64)}`]) {
      const response = await callMcp({ token, method: 'tools/list' });
      expect(response.status).to.eql(401);
      expect(response.headers.get('www-authenticate')).to.include('resource_metadata="https://app.test/.well-known/oauth-protected-resource"');
    }

    const resource = await (await app.request('/.well-known/oauth-protected-resource')).json();
    expect(resource).to.include({ resource: 'https://app.test/mcp' });

    const server = await (await app.request('/.well-known/oauth-authorization-server')).json();
    expect(server).to.deep.include({
      issuer: 'https://app.test',
      authorization_endpoint: 'https://app.test/connect/authorize',
      token_endpoint: 'https://app.test/api/oauth/token',
      registration_endpoint: 'https://app.test/api/oauth/register',
      code_challenge_methods_supported: ['S256'],
    });
  });

  test('an agent signs in and leaves a new account ready to invoice', async () => {
    const { connect, callTool, app } = await setup();
    const { token } = await connect();

    expect((await callTool(token, 'get_account_setup')).structuredContent).to.deep.include({ isAccountSetUp: false, organizations: [] });

    const { organization } = (await callTool<{ organization: { id: string } }>(token, 'create_organization', { name: 'Panadería Sol' })).structuredContent;
    const organizationId = organization.id;

    const profile = await callTool(token, 'update_fiscal_profile', { organizationId, legalName: 'Panadería Sol SL', taxId: 'B12345674', legalForm: 'company', addressLine1: 'Calle Mayor 1', postalCode: '28001', city: 'Madrid' });
    expect(profile.isError, profile.content[0]?.text).to.eql(undefined);

    const { series } = (await callTool<{ series: [{ id: string }] }>(token, 'list_invoice_series', { organizationId })).structuredContent;
    const updatedSeries = await callTool(token, 'update_invoice_series', { organizationId, seriesId: series[0].id, prefix: 'F2026-', nextNumber: 42 });
    expect(updatedSeries.isError, updatedSeries.content[0]?.text).to.eql(undefined);

    const branding = await callTool(token, 'update_invoice_branding', { organizationId, accentColor: '#c2410c', paymentDetails: 'IBAN de prueba' });
    expect(branding.isError, branding.content[0]?.text).to.eql(undefined);

    const contacts = await callTool(token, 'create_contacts', { organizationId, contacts: [{ name: 'Bar Pepe', isCustomer: true }, { name: 'Hotel Mar', isCustomer: true }] });
    expect(contacts.structuredContent).to.include({ createdCount: 2 });

    const status = (await callTool<{ invoiceNumbering: { series: [{ nextInvoiceNumber: string }] } }>(token, 'get_setup_status', { organizationId })).structuredContent;
    expect(status).to.include({ isReadyToInvoice: true, customersCount: 2 });
    expect(status.invoiceNumbering.series[0].nextInvoiceNumber).to.eql('F2026-0042');

    expect((await callTool(token, 'complete_setup', { organizationId })).structuredContent).to.eql({ completed: true });

    const onboarding = await app.request('/api/onboarding', {}, { loggedInUserId: 'usr_1' });
    expect(await onboarding.json()).to.deep.include({ flow: null, pendingOrganizations: [] });
  });

  test('every read tool of an empty workspace answers', async () => {
    const { connect, callTool } = await setup();
    const { token } = await connect();
    const organizationId = (await callTool<{ organization: { id: string } }>(token, 'create_organization', { name: 'Vacía' })).structuredContent.organization.id;

    const calls: [string, Record<string, unknown>?][] = [
      ['get_business_summary', { from: '2026-11-01', to: '2026-11-30' }],
      ['get_yearly_metrics'],
      ['list_invoices', { from: '2026-11-01', to: '2026-11-30', search: 'F-1' }],
      ['get_invoice_branding'],
      ['list_due_dates', { status: 'pending', to: '2026-12-22' }],
      ['get_reminder_settings'],
      ['list_delivery_notes'],
      ['list_price_lists'],
      ['list_team_members'],
      ['list_team_invitations'],
    ];

    for (const [name, args] of calls) {
      const result = await callTool(token, name, { organizationId, ...args });
      expect(result.isError, `${name}: ${result.content[0]?.text}`).to.eql(undefined);
    }
  });

  test('an agent only reaches the workspaces of its user, and with read access changes nothing', async () => {
    const { connect, callTool } = await setup();
    const { token } = await connect({ access: 'read' });

    expect((await callTool<{ organizations: unknown[] }>(token, 'list_organizations')).structuredContent.organizations).to.eql([]);
    expect((await callTool(token, 'list_invoices', { organizationId: 'org_222222222222222222222222' })).isError).to.eql(true);
    expect((await callTool<{ organization: { id: string } }>(token, 'create_organization', { name: 'Nope' })).isError).to.eql(true);
  });

  test('a code works once, with its verifier, for its app and its return address', async () => {
    const { register, approve, exchange } = await setup();
    const clientId = await register();
    const getCode = async () => (await approve({ clientId })).searchParams.get('code')!;

    for (const wrong of [{ code_verifier: 'x'.repeat(64) }, { client_id: await register() }, { redirect_uri: 'https://evil.com' }] as Record<string, string>[]) {
      const response = await exchange({ client_id: clientId, code: await getCode(), ...wrong });
      expect(response.status).to.eql(400);
      expect(await response.json()).to.eql({ error: 'invalid_grant' });
    }

    const code = await getCode();
    expect((await exchange({ client_id: clientId, code })).status).to.eql(200);
    expect((await exchange({ client_id: clientId, code })).status).to.eql(400);
  });

  test('requests from unknown apps, to other addresses or without PKCE are not answered', async () => {
    const { app, register, getRequest } = await setup();
    const clientId = await register();
    const get = async (request: Record<string, string>, user: object | undefined = { loggedInUserId: 'usr_1' }) => (await app.request(`/api/oauth/authorization?${new URLSearchParams(request).toString()}`, {}, user)).status;

    expect(await get(getRequest(clientId))).to.eql(200);
    expect(await get(getRequest(clientId), {})).to.eql(401);
    expect(await get(getRequest('oac_unknown'))).to.eql(400);
    expect(await get(getRequest(clientId, { redirect_uri: 'https://evil.com/cb' }))).to.eql(400);
    expect(await get(getRequest(clientId, { code_challenge_method: 'plain' }))).to.eql(400);
    expect(await get(getRequest(clientId, { resource: 'https://other.test/mcp' }))).to.eql(400);
  });

  test('the answer goes back to the app with its state and who answers; saying no gives no code', async () => {
    const { app, json, register, getRequest, approve } = await setup();
    const clientId = await register();

    const approved = await approve({ clientId });
    expect(approved.origin + approved.pathname).to.eql(REDIRECT_URI);
    expect(approved.searchParams.get('state')).to.eql('abc');
    expect(approved.searchParams.get('iss')).to.eql('https://app.test');

    const response = await app.request('/api/oauth/authorization', json({ request: getRequest(clientId), decision: { approved: false } }), { loggedInUserId: 'usr_1' });
    const denied = new URL((await response.json() as { redirectUrl: string }).redirectUrl);
    expect(denied.searchParams.get('error')).to.eql('access_denied');
    expect(denied.searchParams.has('code')).to.eql(false);
  });

  test('a connection is listed apart from the API keys, and removing it cuts the access', async () => {
    const { app, connect, callMcp } = await setup();
    const { token } = await connect();
    const asUser = { loggedInUserId: 'usr_1' };

    expect((await callMcp({ token, method: 'tools/list' })).status).to.eql(200);

    const { connections } = await (await app.request('/api/oauth/connections', {}, asUser)).json() as { connections: { id: string; name: string; access: string; lastUsedAt: string }[] };
    expect(connections).to.have.length(1);
    expect(connections[0]).to.include({ name: 'ChatGPT', access: 'full' });
    expect(connections[0]?.lastUsedAt).to.be.a('string');
    expect(await (await app.request('/api/api-keys', {}, asUser)).json()).to.eql({ apiKeys: [] });

    // Another user cannot remove it, nor can the agent itself
    await app.request(`/api/oauth/connections/${connections[0]?.id}`, { method: 'DELETE' }, { loggedInUserId: 'usr_2' });
    expect((await app.request(`/api/oauth/connections/${connections[0]?.id}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } })).status).to.eql(401);
    expect((await callMcp({ token, method: 'tools/list' })).status).to.eql(200);

    await app.request(`/api/oauth/connections/${connections[0]?.id}`, { method: 'DELETE' }, asUser);
    expect((await callMcp({ token, method: 'tools/list' })).status).to.eql(401);
  });
});
