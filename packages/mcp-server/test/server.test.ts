import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { PaquiApiClient } from '../src/api.js';
import type { PaquiMcpServerOptions } from '../src/server.js';
import { toolCatalog } from '@paqui/tool-catalog';
import { createPaquiMcpServer } from '../src/server.js';
import { RUN_TOOLS } from '../src/tools/names.js';

interface ApiCall { method: string; path: string; body?: unknown }
interface Found { actions: { action: string; runWith: string; description: string; input: { properties?: Record<string, unknown>; required?: string[] } | string }[]; others?: string[] }

async function connect(t: { after: (fn: () => Promise<unknown>) => void }, { answer = () => ({}), ...options }: PaquiMcpServerOptions & { answer?: (call: ApiCall) => unknown } = {}) {
  const calls: ApiCall[] = [];
  const api: PaquiApiClient = {
    authenticate: async () => ({ id: 'key-1', name: 'Test', permissions: [] }),
    request: async (method, path, body) => {
      const call = { method, path, ...(body === undefined ? {} : { body }) };
      calls.push(call);
      return answer(call) as never;
    },
    requestForm: async (method, path) => {
      calls.push({ method, path });
      return {} as never;
    },
  };

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createPaquiMcpServer(api, options);
  const client = new Client({ name: 'test', version: '1.0.0' });
  t.after(() => Promise.all([client.close(), server.close()]));
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    return { isError: result.isError === true, text: (result.content as { text: string }[])[0]?.text ?? '', data: result.structuredContent as Record<string, unknown> | undefined };
  };
  const find = async (query?: string) => (await call('paqui_find', { query })).text;
  const findNames = async (query: string) => (JSON.parse(await find(query)) as Found).actions.map(({ action }) => action);

  return { client, calls, call, find, findNames };
}

test('programs see a few names that never change, and which ones need an approval', async (t) => {
  const { client } = await connect(t);
  const { tools } = await client.listTools();

  // A program keeps this list from when it connected. If this test fails, everybody has to connect again: do not change
  // the names nor what they take, add the action to the catalog instead.
  assert.deepEqual(tools.map(({ name, inputSchema }) => [name, Object.keys(inputSchema.properties ?? {}), inputSchema.required ?? []]), [
    ['paqui_find', ['query'], []],
    ['paqui_read', ['action', 'input'], ['action']],
    ['paqui_write', ['action', 'input', 'summary'], ['action', 'summary']],
    ['paqui_send', ['action', 'input', 'summary'], ['action', 'summary']],
    ['paqui_delete', ['action', 'input', 'summary'], ['action', 'summary']],
  ]);
  assert.deepEqual(tools.map(({ annotations }) => [annotations?.readOnlyHint, annotations?.destructiveHint, annotations?.openWorldHint]), [
    [true, false, false],
    [true, false, false],
    [false, false, false],
    [false, true, true],
    [false, true, false],
  ]);

  const inputOf = tools[1]?.inputSchema.properties?.input as { type?: string };
  assert.equal(inputOf.type, 'object');
});

test('the most important instructions fit in what ChatGPT reads first', async (t) => {
  const { client } = await connect(t);
  const start = (client.getInstructions() ?? '').slice(0, 512);
  for (const name of ['paqui_find', ...Object.values(RUN_TOOLS), 'wait for their approval']) {
    assert.ok(start.includes(name), name);
  }
});

test('every action is found by its name, with what it takes and what runs it', async (t) => {
  const { find, calls } = await connect(t);
  const everything = await find();

  for (const { name, risk, scope, input } of toolCatalog) {
    const { actions } = JSON.parse(await find(name)) as Found;
    assert.deepEqual(actions.map(({ action, runWith }) => ({ action, runWith })), [{ action: name, runWith: RUN_TOOLS[risk] }]);
    const schema = actions[0]?.input;
    assert.ok(typeof schema === 'object', name);
    assert.deepEqual(Object.keys(schema.properties ?? {}).toSorted(), [...Object.keys(input), ...(scope === 'organization' ? ['organizationId'] : [])].toSorted(), name);
    assert.ok(everything.includes(`- ${name}: `), name);
  }

  assert.deepEqual(calls, []);
});

test('actions are found by what they do', async (t) => {
  const { find, findNames } = await connect(t);

  // As people ask for it, in English or Spanish, and what has to come first
  for (const [query, expected] of Object.entries({
    'email invoice to customer': 'send_invoice_email',
    'issue an invoice': 'issue_invoice',
    'create invoice': 'create_invoice_draft',
    'create proforma': 'create_invoice_draft',
    'new customer': 'create_contact',
    'who owes me money': 'list_due_dates',
    'mark invoice as paid': 'mark_invoice_paid',
    'invite employee': 'invite_team_member',
    'quarterly VAT': 'get_quarterly_taxes',
    'register supplier invoice expense': 'create_purchase_invoice',
    'how much did I bill last month': 'get_business_summary',
    'emitir factura': 'issue_invoice',
    'enviar factura por email': 'send_invoice_email',
    'nuevo proveedor': 'create_contact',
    'cambiar los días de pago de un cliente': 'update_contact',
    'subir precios': 'adjust_price_list',
    'crear albarán': 'create_delivery_note',
    'borrar un gasto': 'delete_purchase_invoice',
    'descargar factura': 'get_invoice_download_link',
    'imprimir albarán': 'get_delivery_note_download_link',
    'imprime la factura': 'get_invoice_download_link',
    'print delivery note': 'get_delivery_note_download_link',
  })) {
    const names = await findNames(query);
    assert.ok(names.slice(0, 2).includes(expected), `${query}: ${names.join(', ')}`);
  }

  assert.deepEqual(await findNames('get_invoice, issue_invoice'), ['get_invoice', 'issue_invoice']);

  // Nothing matches: the names of everything, never an empty answer
  const everything = await find('xyzxyz');
  assert.match(everything, /Nothing has those words/);
  assert.match(everything, /- issue_invoice: /);
});

test('an action runs with the tool of its risk and with no other', async (t) => {
  const { call, calls } = await connect(t, { answer: () => ({ contacts: [] }) });

  const read = await call('paqui_read', { action: 'list_contacts', input: { organizationId: 'org_1', role: 'supplier' } });
  assert.equal(read.isError, false);
  assert.deepEqual(read.data, { contacts: [] });
  assert.deepEqual(calls.splice(0), [{ method: 'GET', path: '/api/organizations/org_1/contacts?role=supplier' }]);

  // The way around an approval: something final through the tool that people always allow
  for (const { name, risk } of toolCatalog) {
    for (const [otherRisk, tool] of Object.entries(RUN_TOOLS).filter(([candidate]) => candidate !== risk)) {
      const refused = await call(tool, { action: name, input: { organizationId: 'org_1' }, ...(otherRisk === 'read' ? {} : { summary: 'x' }) });
      assert.equal(refused.isError, true);
      assert.match(refused.text, new RegExp(`Nothing was done: ${name} only runs with ${RUN_TOOLS[risk]}`));
    }
  }
  assert.deepEqual(calls, []);
});

test('a change says what it will do, for the person who approves it', async (t) => {
  const { call, calls } = await connect(t);
  const input = { organizationId: 'org_1', contactId: 'ctc_1' };

  const missing = await call('paqui_delete', { action: 'delete_contact', input });
  assert.equal(missing.isError, true);
  assert.match(missing.text, /Nothing was done.*summary/);
  assert.deepEqual(calls, []);

  assert.equal((await call('paqui_delete', { action: 'delete_contact', input, summary: 'Borrar el cliente Bar Pepe' })).isError, false);
  assert.deepEqual(calls.map(({ method, path }) => `${method} ${path}`), ['DELETE /api/organizations/org_1/contacts/ctc_1']);
});

test('a wrong input does nothing and says how to do it right', async (t) => {
  const { call, calls } = await connect(t);
  const invoice = { organizationId: 'org_1', customerId: 'ctc_1', issueDate: '2026-12-31', items: [{ description: 'Pan', quantity: 1, unitPrice: 2 }] };
  const create = async (input: unknown) => call('paqui_write', { action: 'create_invoice_draft', input, summary: 'x' });

  const withoutOrganization = await call('paqui_read', { action: 'list_contacts' });
  assert.match(withoutOrganization.text, /organizationId: Required/);
  assert.match(withoutOrganization.text, /It takes: \{/);

  // A field that does not exist is said, at any depth: a discount that is dropped in silence is money
  assert.match((await create({ ...invoice, client: 'Bar Pepe' })).text, /client: it does not exist/);
  assert.match((await create({ ...invoice, issueDate: undefined, client: 'Bar Pepe' })).text, /issueDate: Required; client: it does not exist/);
  assert.match((await create({ ...invoice, items: [{ ...invoice.items[0], rebate: 10 }] })).text, /items\.0\.rebate: it does not exist/);
  assert.match((await call('paqui_read', { action: 'list_everything' })).text, /There is no action called list_everything/);
  assert.match((await call('paqui_read', { action: 'list_contacts', input: 'not json' })).text, /Nothing was done/);
  assert.match((await call('paqui_read')).text, /action: Required/);
  assert.deepEqual(calls, []);
});

test('the input can come as text, as some programs send it', async (t) => {
  const { call, calls } = await connect(t);
  assert.equal((await call('paqui_read', { action: 'list_contacts', input: JSON.stringify({ organizationId: 'org_1' }) })).isError, false);
  assert.deepEqual(calls.map(({ path }) => path), ['/api/organizations/org_1/contacts']);
});

test('who connected when every action was a tool goes on working', async (t) => {
  const { call, calls } = await connect(t);
  assert.equal((await call('list_contacts', { organizationId: 'org_1' })).isError, false);
  assert.equal((await call('get_connection_context')).isError, false);
  assert.equal((await call('delete_contact', { organizationId: 'org_1', contactId: 'ctc_1' })).isError, false);
  assert.deepEqual(calls.map(({ method }) => method), ['GET', 'DELETE']);
  assert.equal((await call('nonsense')).isError, true);
});

test('a change that takes too long is not repeated blindly', async (t) => {
  const { call } = await connect(t, { answer: () => {
    throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  } });
  assert.match((await call('paqui_read', { action: 'list_contacts', input: { organizationId: 'org_1' } })).text, /Try again/);
  assert.match((await call('paqui_send', { action: 'issue_invoice', input: { organizationId: 'org_1', invoiceId: 'inv_1' }, summary: 'x' })).text, /may have been made/);
});

test('only the local server can read files of the computer', async (t) => {
  const local = await connect(t, { enableLocalFileTools: true });
  const remote = await connect(t);

  assert.deepEqual(await local.findNames('upload_document'), ['upload_document']);
  assert.equal((await local.client.listTools()).tools.length, 5);
  assert.ok(!(await remote.find()).includes('- upload_document'));

  const input = { organizationId: 'org_1', filePath: import.meta.filename };
  assert.equal((await local.call('paqui_write', { action: 'upload_document', input, summary: 'x' })).isError, false);
  assert.deepEqual(local.calls, [{ method: 'POST', path: '/api/organizations/org_1/documents' }]);
  assert.equal((await remote.call('paqui_write', { action: 'upload_document', input, summary: 'x' })).isError, true);
  assert.equal((await remote.call('upload_document', input)).isError, true);
  assert.deepEqual(remote.calls, []);
});
