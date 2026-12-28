import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../app/database/database.test-utils';
import { createServer } from '../app/server';
import { createTestServerDependencies } from '../app/server.test-utils';
import { overrideConfig } from '../config/config.test-utils';
import { contactsTable } from '../contacts/contacts.table';
import { paymentInstalmentsTable } from '../due-dates/due-dates.tables';
import { invoicesTable } from '../invoicing/invoicing.tables';
import { ORGANIZATION_ROLES } from '../organizations/organizations.constants';
import { purchaseInvoicesTable } from '../purchases/purchases.tables';

const ORG = 'org_111111111111111111111111';
const USER = 'usr_111111111111111111111111';

async function setup() {
  const { db } = await createInMemoryDatabase({
    users: [{ id: USER, email: 'ana@example.com' }],
    organizations: [{ id: ORG, name: 'Acme' }],
    organizationMembers: [{ organizationId: ORG, userId: USER, role: ORGANIZATION_ROLES.OWNER }],
  });
  const { app } = createServer(createTestServerDependencies({ db, config: overrideConfig({ env: 'test' }) }));

  await db.insert(contactsTable).values([
    { id: 'ctc_a', organizationId: ORG, name: 'Bar Pepe', isCustomer: true },
    { id: 'ctc_b', organizationId: ORG, name: 'Hotel Sol', isCustomer: true },
    { id: 'ctc_s', organizationId: ORG, name: 'Harinas', isSupplier: true },
  ]);

  const invoice = (id: string, values: Partial<typeof invoicesTable.$inferInsert>) => ({ id, organizationId: ORG, customerId: 'ctc_a', status: 'issued', currency: 'EUR', issueDate: new Date('2026-11-10T00:00:00.000Z'), ...values });
  await db.insert(invoicesTable).values([
    invoice('inv_1', { number: 'F-0001', subtotalMinor: 10_000, taxMinor: 2_100, totalMinor: 12_100, status: 'paid', paidAt: new Date('2026-11-20T00:00:00.000Z') }),
    invoice('inv_2', { number: 'F-0002', customerId: 'ctc_b', subtotalMinor: 30_000, taxMinor: 6_300, totalMinor: 36_300, withholdingMinor: 4_500, issueDate: new Date('2026-11-30T00:00:00.000Z') }),
    invoice('inv_october', { number: 'F-0000', subtotalMinor: 5_000, taxMinor: 1_050, totalMinor: 6_050, issueDate: new Date('2026-10-31T00:00:00.000Z') }),
    invoice('inv_draft', { status: 'draft', totalMinor: 99_999 }),
  ]);
  // October's invoice is collected in November
  await db.insert(paymentInstalmentsTable).values({ organizationId: ORG, direction: 'receivable', invoiceId: 'inv_october', contactId: 'ctc_a', dueDate: new Date('2026-11-05T00:00:00.000Z'), amountMinor: 6_050, status: 'paid', paidAt: new Date('2026-11-06T00:00:00.000Z') });
  await db.insert(purchaseInvoicesTable).values({ organizationId: ORG, supplierId: 'ctc_s', number: 'H-1', issueDate: new Date('2026-11-02T00:00:00.000Z'), subtotalMinor: 4_000, taxMinor: 160, totalMinor: 4_160 });

  return { get: async (path: string) => app.request(`/api/organizations/${ORG}${path}`, { method: 'GET' }, { loggedInUserId: USER }) };
}

type SummaryBody = { summary: { sales: { topCustomers: { name: string }[] }; expenses: { count: number }; profitMinor: number } };

describe('business summary', () => {
  test('adds up what was billed, collected and spent in the period, both days included', async () => {
    const { get } = await setup();

    const response = await get('/dashboard/summary?from=2026-11-01&to=2026-11-30');
    expect(response.status).to.eql(200);
    const { summary } = await response.json() as SummaryBody;

    expect(summary.sales).to.deep.include({ count: 2, baseMinor: 40_000, taxMinor: 8_400, totalMinor: 48_400, unpaidMinor: 31_800, unpaidCount: 1, collectedMinor: 18_150 });
    expect(summary.sales.topCustomers.map(customer => customer.name)).to.eql(['Hotel Sol', 'Bar Pepe']);
    expect(summary.expenses).to.deep.include({ count: 1, baseMinor: 4_000, totalMinor: 4_160 });
    expect(summary.profitMinor).to.eql(36_000);
  });

  test('can be limited to a contact and rejects a period that ends before it starts', async () => {
    const { get } = await setup();

    const { summary } = await (await get('/dashboard/summary?from=2026-11-01&to=2026-11-30&contactId=ctc_b')).json() as SummaryBody;
    expect(summary.sales).to.deep.include({ count: 1, baseMinor: 30_000 });
    expect(summary.expenses.count).to.eql(0);

    expect((await get('/dashboard/summary?from=2026-12-01&to=2026-11-30')).status).to.eql(400);
  });

  test('invoices are filtered by dates, customer and text', async () => {
    const { get } = await setup();
    const list = async (query: string) => ((await (await get(`/invoicing/invoices?${query}`)).json()) as { invoices: { id: string }[] }).invoices.map(invoice => invoice.id);

    expect(await list('from=2026-11-01&to=2026-11-30&status=paid')).to.eql(['inv_1']);
    expect(await list('customerId=ctc_b')).to.eql(['inv_2']);
    expect(await list('search=hotel')).to.eql(['inv_2']);
    expect(await list('search=F-0000')).to.eql(['inv_october']);
    expect(await list('search=%25')).to.eql([]);
  });
});
