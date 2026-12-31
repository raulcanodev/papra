import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../../app/database/database.test-utils';
import { createServer } from '../../app/server';
import { createTestServerDependencies } from '../../app/server.test-utils';
import { overrideConfig } from '../../config/config.test-utils';
import { ORGANIZATION_ROLES } from '../../organizations/organizations.constants';

const USER_ID = 'usr_111111111111111111111111';
const ORG_ID = 'org_222222222222222222222222';

type Contact = { id: string; laterPaymentTermsDays: number[]; paymentDays: number[]; paymentMethod: string | null };
type Invoice = { id: string; dueDate: string | null; paymentMethod: string | null; instalments: Array<{ dueDate: string; amountMinor: number; paymentMethod: string | null }> };

async function setupApp() {
  const { db } = await createInMemoryDatabase({
    users: [{ id: USER_ID, email: 'user@example.com' }],
    organizations: [{ id: ORG_ID, name: 'Frutas' }],
    organizationMembers: [{ organizationId: ORG_ID, userId: USER_ID, role: ORGANIZATION_ROLES.OWNER }],
  });
  const { app } = createServer(createTestServerDependencies({ db, config: overrideConfig({ env: 'test' }) }));

  const send = async <T>({ path, method = 'POST', body }: { path: string; method?: string; body?: unknown }) => {
    const response = await app.request(
      `/api/organizations/${ORG_ID}${path}`,
      { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
      { loggedInUserId: USER_ID },
    );

    return { status: response.status, body: await response.json() as T };
  };

  const createCustomer = async (contact: Record<string, unknown>) => (await send<{ contact: Contact }>({ path: '/contacts', body: { name: 'Bar Pepe', isCustomer: true, ...contact } })).body.contact;
  const draft = (customerId: string, overrides: Record<string, unknown> = {}) => ({ customerId, issueDate: '2026-12-29', items: [{ description: 'Tomate', quantityMillis: 1_000, unitPriceMinor: 10_000 }], ...overrides });

  return { send, createCustomer, draft };
}

const toRows = ({ instalments }: Invoice) => instalments.map(({ dueDate, amountMinor, paymentMethod }) => [dueDate.slice(0, 10), amountMinor, paymentMethod]);

describe('invoices under the payment terms of their customer e2e', () => {
  test('the parts, the payment days and the method of the customer make the due dates of the invoice', async () => {
    const { send, createCustomer, draft } = await setupApp();
    const customer = await createCustomer({ paymentTermsDays: 30, laterPaymentTermsDays: [90, 60, 60], paymentDays: [15], paymentMethod: 'promissory_note' });
    expect(customer).toMatchObject({ laterPaymentTermsDays: [60, 90], paymentDays: [15], paymentMethod: 'promissory_note' });

    const { status, body: { invoice } } = await send<{ invoice: Invoice }>({ path: '/invoicing/invoices', body: draft(customer.id, { useCustomerTerms: true }) });

    expect(status).toBe(201);
    expect(invoice.paymentMethod).toBe('promissory_note');
    expect(toRows(invoice)).toEqual([
      ['2027-02-15', 3_333, 'promissory_note'],
      ['2027-03-15', 3_333, 'promissory_note'],
      ['2027-04-15', 3_334, 'promissory_note'],
    ]);

    // Another amount and issue date: the same terms again
    const { body: { invoice: updated } } = await send<{ invoice: Invoice }>({
      path: `/invoicing/invoices/${invoice.id}`,
      method: 'PUT',
      body: draft(customer.id, { issueDate: '2026-10-17', useCustomerTerms: true, items: [{ description: 'Tomate', quantityMillis: 3_000, unitPriceMinor: 10_000 }] }),
    });
    expect(toRows(updated).map(([dueDate, amountMinor]) => [dueDate, amountMinor])).toEqual([['2026-12-15', 10_000], ['2027-01-15', 10_000], ['2027-02-15', 10_000]]);
  });

  test('the due date typed in the invoice is kept, and a customer without terms adds none', async () => {
    const { send, createCustomer, draft } = await setupApp();
    const customer = await createCustomer({ paymentTermsDays: 30, paymentDays: [15] });
    const plain = await createCustomer({ name: 'Bar Luis' });

    const typed = await send<{ invoice: Invoice }>({ path: '/invoicing/invoices', body: draft(customer.id, { dueDate: '2027-01-15' }) });
    expect(typed.body.invoice.dueDate).toBe('2027-01-15T00:00:00.000Z');

    const single = await send<{ invoice: Invoice }>({ path: '/invoicing/invoices', body: draft(customer.id, { useCustomerTerms: true }) });
    expect(single.body.invoice.dueDate).toBe('2027-02-15T00:00:00.000Z');

    const none = await send<{ invoice: Invoice }>({ path: '/invoicing/invoices', body: draft(plain.id, { useCustomerTerms: true }) });
    expect(none.body.invoice).toMatchObject({ dueDate: null, instalments: [] });
  });

  test('an update that does not know the payment conditions keeps them, and wrong ones are refused', async () => {
    const { send, createCustomer } = await setupApp();
    const customer = await createCustomer({ paymentTermsDays: 30, laterPaymentTermsDays: [60], paymentDays: [10, 25], paymentMethod: 'transfer' });
    const update = async (body: Record<string, unknown>) => send<{ contact: Contact }>({ path: `/contacts/${customer.id}`, method: 'PUT', body: { name: 'Bar Pepe', isCustomer: true, paymentTermsDays: 30, ...body } });

    expect((await update({})).body.contact).toMatchObject({ laterPaymentTermsDays: [60], paymentDays: [10, 25], paymentMethod: 'transfer' });
    expect((await update({ laterPaymentTermsDays: [], paymentDays: [], paymentMethod: null })).body.contact).toMatchObject({ laterPaymentTermsDays: [], paymentDays: [], paymentMethod: null });
    expect((await update({ paymentDays: [32] })).status).toBe(400);
  });

  test('a payment method that is not in the list is written by the user and reaches the invoice', async () => {
    const { send, createCustomer, draft } = await setupApp();
    const customer = await createCustomer({ paymentTermsDays: 30, paymentMethod: ' Confirming ' });
    expect(customer.paymentMethod).toBe('Confirming');

    const { body } = await send<{ invoice: Invoice }>({ path: '/invoicing/invoices', body: draft(customer.id, { useCustomerTerms: true }) });
    expect(body.invoice.paymentMethod).toBe('Confirming');

    const own = await send<{ invoice: Invoice }>({ path: '/invoicing/invoices', body: draft(customer.id, { useCustomerTerms: true, paymentMethod: 'Cheque al portador' }) });
    expect(own.body.invoice.paymentMethod).toBe('Cheque al portador');

    for (const paymentMethod of ['', 'x'.repeat(61)]) {
      expect((await send({ path: '/invoicing/invoices', body: draft(customer.id, { paymentMethod }) })).status).toBe(400);
    }
  });

  test('the design of the invoices says whether they print the payment method, on until it is turned off', async () => {
    const { send } = await setupApp();
    const save = async (branding: Record<string, unknown>) => (await send<{ branding: { showPaymentMethod: boolean } }>({ path: '/invoicing/branding', method: 'PUT', body: { accentColor: '#111827', ...branding } })).body.branding.showPaymentMethod;

    expect(await save({})).toBe(true);
    expect(await save({ showPaymentMethod: false })).toBe(false);
    // Whoever does not know the choice does not turn it on again
    expect(await save({ footerText: 'Gracias' })).toBe(false);
    expect(await save({ showPaymentMethod: true })).toBe(true);
  });
});
