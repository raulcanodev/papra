import type { ApiRequester } from './tool-definition';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { toolCatalog } from './catalog';

const ORG = '/api/organizations/org_1';

function setup(responses: Record<string, unknown> = {}) {
  const calls: { method: string; path: string; body?: any }[] = [];
  const api = {
    request: async <T>(method: string, path: string, body?: unknown) => {
      calls.push({ method, path, body });
      const response = responses[`${method} ${path}`] ?? {};

      if (response instanceof Error) {
        throw response;
      }

      return response as T;
    },
  } satisfies ApiRequester;

  const run = async (name: string, input: Record<string, unknown> = {}) => {
    const tool = toolCatalog.find(candidate => candidate.name === name)!;

    return tool.run(z.object(tool.input).parse(input), { api, organizationId: 'org_1' }) as Promise<any>;
  };

  return { calls, run };
}

describe('setup tools', () => {
  test('the account status tells an agent where to start', async () => {
    const empty = setup({ 'GET /api/onboarding': { flow: 'new-user', user: {}, pendingOrganizations: [] }, 'GET /api/organizations': { organizations: [] } });
    expect(await empty.run('get_account_setup')).toMatchObject({ isAccountSetUp: false, organizations: [], nextStep: expect.stringContaining('create_organization') });

    const started = setup({ 'GET /api/onboarding': { flow: 'new-user', user: {}, pendingOrganizations: [{ id: 'org_1', name: 'Acme' }] }, 'GET /api/organizations': { organizations: [{ id: 'org_1', name: 'Acme' }, { id: 'org_2', name: 'Done' }] } });
    expect((await started.run('get_account_setup')).organizations).toEqual([{ id: 'org_1', name: 'Acme', isSetupFinished: false }, { id: 'org_2', name: 'Done', isSetupFinished: true }]);
  });

  test('the setup status says what is missing and shows the next invoice number', async () => {
    const { run } = setup({
      [`GET ${ORG}/invoicing/profile`]: { profile: { legalName: 'Acme SL', taxId: 'B1', addressLine1: 'C/ Mayor 1', postalCode: '28001', city: '', legalForm: 'company' } },
      [`GET ${ORG}/invoicing/series`]: { series: [{ id: 'ser_1', name: 'General', prefix: 'F2026-', nextNumber: 42, padding: 4, isDefault: true }] },
      [`GET ${ORG}/invoicing/branding`]: { branding: null },
      [`GET ${ORG}/invoicing/tax-rates`]: { taxRates: [{ name: 'IVA', rateBps: 2100, isDefault: true }] },
      [`GET ${ORG}/contacts`]: { contacts: [{ isCustomer: true }, { isCustomer: false }] },
      [`GET ${ORG}/invoicing/products`]: { products: [] },
    });

    const status = await run('get_setup_status');

    expect(status.isReadyToInvoice).toBe(false);
    expect(status.fiscalProfile.missingRequired).toEqual(['city']);
    expect(status.invoiceNumbering.series[0].nextInvoiceNumber).toBe('F2026-0042');
    expect(status.customersCount).toBe(1);
  });

  test('completing the setup finishes the organization first, then the user', async () => {
    const { run, calls } = setup();
    await run('complete_setup');
    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual([`PUT ${ORG}/onboarding`, 'PUT /api/onboarding']);
  });

  test('changing part of a series or of the design keeps the rest', async () => {
    const { run, calls } = setup({
      [`GET ${ORG}/invoicing/series`]: { series: [{ id: 'ser_1', organizationId: 'org_1', name: 'General', prefix: 'INV-', nextNumber: 1, padding: 4, isDefault: true }] },
      [`GET ${ORG}/invoicing/branding`]: { branding: { accentColor: '#112233', footerText: 'Registro', paymentDetails: null, showPaymentMethod: false } },
    });

    await run('update_invoice_series', { seriesId: 'ser_1', prefix: 'F2026-', nextNumber: 42 });
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', body: { name: 'General', prefix: 'F2026-', nextNumber: 42, padding: 4, isDefault: true } });
    expect(calls.at(-1)?.body).not.toHaveProperty('organizationId');

    await run('update_invoice_branding', { paymentDetails: 'IBAN ES00' });
    expect(calls.at(-1)?.body).toEqual({ accentColor: '#112233', footerText: 'Registro', paymentDetails: 'IBAN ES00', showPaymentMethod: false });
  });
});

describe('invoices for agents', () => {
  test('invoices can be searched by period, customer and text', async () => {
    const { run, calls } = setup();
    await run('list_invoices', { from: '2026-11-01', to: '2026-11-30', customerId: 'ctc_1', search: 'F-00' });
    expect(calls[0]?.path).toBe(`${ORG}/invoicing/invoices?customerId=ctc_1&from=2026-11-01&to=2026-11-30&search=F-00`);
  });

  test('a draft may have no due date, take off an advance, be a proforma or be paid in parts', async () => {
    const { run, calls } = setup();
    const base = { customerId: 'ctc_1', issueDate: '2026-12-01', items: [{ description: 'Anticipo', quantity: -1, unitPrice: 100 }] };

    await run('create_invoice_draft', base);
    expect(calls[0]?.body).toMatchObject({ dueDate: null, items: [{ quantityMillis: -1_000 }] });
    expect(calls[0]?.body).not.toHaveProperty('isProforma');

    await run('create_invoice_draft', { ...base, isProforma: true, instalments: [{ dueDate: '2026-12-31', amount: 60.5 }, { dueDate: '2027-01-31', amount: 60.5 }] });
    expect(calls[1]?.body).toMatchObject({ isProforma: true, instalments: [{ amountMinor: 6_050 }, { amountMinor: 6_050 }] });
  });

  test('editing the notes of a draft paid in instalments keeps them, changing its lines does not', async () => {
    const invoice = { customerId: 'ctc_1', seriesId: null, salesRepresentativeId: null, issueDate: '2026-12-01', dueDate: '2026-12-31', currency: 'EUR', notes: null, terms: null, templateId: 'minimal', paymentMethod: 'transfer', withholdingRateBps: 0, items: [], instalments: [{ dueDate: '2026-12-31', amountMinor: 100 }, { dueDate: '2027-01-31', amountMinor: 200 }] };
    const { run, calls } = setup({ [`GET ${ORG}/invoicing/invoices/inv_1`]: { invoice } });

    await run('update_invoice_draft', { invoiceId: 'inv_1', notes: 'Gracias' });
    expect(calls.at(-1)?.body).toMatchObject({ paymentMethod: 'transfer', instalments: invoice.instalments });

    await run('update_invoice_draft', { invoiceId: 'inv_1', items: [{ description: 'Otro', unitPrice: 1 }] });
    expect(calls.at(-1)?.body.instalments).toBeUndefined();
  });
});

describe('other areas', () => {
  test('due dates include the last day and are added up', async () => {
    const { run, calls } = setup({
      [`GET ${ORG}/due-dates?direction=receivable&to=2026-12-23T00%3A00%3A00.000Z`]: { instalments: [{ status: 'pending', amountMinor: 100 }, { status: 'paid', amountMinor: 50 }, { status: 'pending', amountMinor: 25 }] },
    });

    expect(await run('list_due_dates', { direction: 'receivable', status: 'pending', to: '2026-12-22' })).toMatchObject({ count: 2, totalMinor: 125 });
    expect(calls).toHaveLength(1);
  });

  test('setting a price keeps the other prices of the list', async () => {
    const { run, calls } = setup({ [`GET ${ORG}/pricing/price-lists/pl_1`]: { priceList: { items: [{ productId: 'a', priceMinor: 100, overridesShipping: true, shippingRateId: 's', productName: 'A' }, { productId: 'b', priceMinor: 200, overridesShipping: false, shippingRateId: null }] } } });

    await run('set_price_list_prices', { priceListId: 'pl_1', prices: [{ productId: 'a', price: 1.5 }, { productId: 'c', price: 3 }] });

    expect(calls.at(-1)?.body.items).toEqual([
      { productId: 'a', priceMinor: 150, overridesShipping: true, shippingRateId: 's' },
      { productId: 'b', priceMinor: 200, overridesShipping: false, shippingRateId: null },
      { productId: 'c', priceMinor: 300, overridesShipping: false, shippingRateId: null },
    ]);
  });

  test('creating in bulk goes on after a failure and reports it', async () => {
    let requests = 0;
    const tool = toolCatalog.find(({ name }) => name === 'create_contacts')!;
    const api = {
      request: async <T>() => {
        requests += 1;
        if (requests === 1) {
          throw new Error('Invalid tax ID');
        }
        return { contact: { id: 'ctc_2' } } as T;
      },
    };

    const result = await tool.run(z.object(tool.input).parse({ contacts: [{ name: 'Mal' }, { name: 'Bien', isCustomer: true }] }), { api, organizationId: 'org_1' });

    expect(result).toEqual({ createdCount: 1, created: [{ contact: { id: 'ctc_2' } }], failed: [{ name: 'Mal', error: 'Invalid tax ID' }] });
  });
});
