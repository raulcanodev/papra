import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath, segment, withoutUndefined, withQuery } from '../request';
import { defineOrganizationTool } from '../tool-definition';
import { amountToMinor, bpsToPercent, minorToAmount, percentToBps, quantityToMillis } from '../units';
import { amountSchema, currencySchema, dayFilterSchema, idSchema, isoDateSchema, optionalText, paymentMethodSchema, percentSchema, READ_ONLY_NOTE } from './schemas';

const INVOICE_STATUSES = ['draft', 'issuing', 'issued', 'sent', 'paid', 'void', 'proforma'] as const;

const invoiceLineSchema = z.object({
  productId: z.string().trim().min(1).nullable().optional().describe('Catalog product this line comes from, if any'),
  description: z.string().trim().min(1).max(500),
  quantity: z.number().min(-1_000_000).max(1_000_000).refine(value => value !== 0, 'The quantity cannot be zero').default(1).describe('Negative to take off something already invoiced, e.g. an advance'),
  unitPrice: amountSchema('Unit price WITHOUT tax.'),
  taxRatePercent: percentSchema('VAT rate of the line: 21 general, 10 reduced, 4 super reduced, 0 exempt.').default(21),
  discountPercent: percentSchema('Discount on the line.').default(0),
  discountAmount: amountSchema('Fixed amount off the whole line WITHOUT tax, after the percentage discount.').default(0),
});

type InvoiceLine = z.infer<typeof invoiceLineSchema>;

const instalmentSchema = z.object({
  dueDate: isoDateSchema('Day this part is due'),
  amount: amountSchema('Part of the amount to pay.'),
});

const invoiceDraftFields = {
  customerId: idSchema('Contact ID of the customer (use search_workspace or list_contacts)'),
  issueDate: isoDateSchema('Invoice date'),
  dueDate: isoDateSchema('Payment due date, not before the issue date. null when there is no agreed date').nullable(),
  items: z.array(invoiceLineSchema).min(1).max(200),
  seriesId: z.string().trim().min(1).nullable().optional().describe('Numbering series ID (list_invoice_series). Omit for the default series.'),
  salesRepresentativeId: z.string().trim().min(1).nullable().optional().describe('Contact ID of the commercial that sold it'),
  currency: currencySchema,
  notes: optionalText(5_000),
  terms: optionalText(5_000),
  paymentMethod: paymentMethodSchema('How it is paid.').nullable().optional(),
  instalments: z.array(instalmentSchema).min(2).max(24).optional().describe('Only when paid in several parts. They must add up exactly to what the customer pays: total with VAT minus withholding'),
  withholdingPercent: percentSchema('IRPF withholding applied to the invoice (professionals usually 15, 7 for new self-employed, 0 otherwise).'),
  equivalenceSurcharge: z.boolean().optional().describe('Add the equivalence surcharge (recargo de equivalencia: 5.2% on 21% VAT, 1.4% on 10%, 0.5% on 4%) for a retailer customer. Omit to follow the customer setting.'),
};

type StoredInvoiceItem = { productId: string | null; description: string; quantityMillis: number; unitPriceMinor: number; taxRateBps: number; discountRateBps: number; discountMinor?: number };

type StoredInvoice = {
  customerId: string;
  seriesId: string | null;
  salesRepresentativeId: string | null;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  notes: string | null;
  terms: string | null;
  paymentMethod?: string | null;
  instalments?: { dueDate: string; amountMinor: number }[];
  templateId: string;
  withholdingRateBps: number;
  equivalenceSurcharge?: boolean;
  items: StoredInvoiceItem[];
};

function toApiItem(line: InvoiceLine) {
  return {
    productId: line.productId ?? null,
    description: line.description,
    quantityMillis: quantityToMillis(line.quantity),
    unitPriceMinor: amountToMinor(line.unitPrice),
    taxRateBps: percentToBps(line.taxRatePercent),
    discountRateBps: percentToBps(line.discountPercent),
    discountMinor: amountToMinor(line.discountAmount),
  };
}

function fromApiItem(item: StoredInvoiceItem): InvoiceLine {
  return {
    productId: item.productId,
    description: item.description,
    quantity: item.quantityMillis / 1_000,
    unitPrice: minorToAmount(item.unitPriceMinor),
    taxRatePercent: bpsToPercent(item.taxRateBps),
    discountPercent: bpsToPercent(item.discountRateBps),
    discountAmount: minorToAmount(item.discountMinor ?? 0),
  };
}

type DraftInput = { customerId: string; issueDate: string; dueDate?: string | null; useCustomerTerms?: boolean; items: InvoiceLine[]; paymentMethod?: string | null; instalments?: { dueDate: string; amount: number }[]; seriesId?: string | null; salesRepresentativeId?: string | null; currency: string; notes?: string | null; terms?: string | null; withholdingPercent: number; equivalenceSurcharge?: boolean; templateId?: string };

function toDraftBody(draft: DraftInput) {
  return {
    customerId: draft.customerId,
    seriesId: draft.seriesId,
    salesRepresentativeId: draft.salesRepresentativeId,
    issueDate: draft.issueDate,
    dueDate: draft.dueDate ?? null,
    useCustomerTerms: draft.useCustomerTerms,
    currency: draft.currency,
    notes: draft.notes,
    terms: draft.terms,
    paymentMethod: draft.paymentMethod,
    instalments: draft.instalments?.map(({ dueDate, amount }) => ({ dueDate, amountMinor: amountToMinor(amount) })),
    templateId: draft.templateId,
    withholdingRateBps: percentToBps(draft.withholdingPercent),
    equivalenceSurcharge: draft.equivalenceSurcharge,
    items: draft.items.map(toApiItem),
  };
}

const invoiceIdInput = { invoiceId: idSchema('Invoice ID') };
const invoicePath = (organizationId: string, invoiceId: string, suffix = '') => organizationPath(organizationId, `/invoicing/invoices/${segment(invoiceId)}${suffix}`);

export const invoiceTools = [
  defineOrganizationTool({
    name: 'list_invoices',
    title: 'List invoices',
    description: `List issued-by-us invoices (facturas emitidas), newest first, with the customer name. Filter by dates, customer, status or text to find "the November invoice of Acme". Statuses: draft (editable, no number yet), issued (numbered, final), sent (emailed), paid, void, proforma (a quote, only listed when asked for). For totals use get_business_summary. ${READ_ONLY_NOTE}`,
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: {
      status: z.enum(INVOICE_STATUSES).optional(),
      customerId: z.string().trim().min(1).optional().describe('Only the invoices of this customer'),
      from: dayFilterSchema('First issue day, included').optional(),
      to: dayFilterSchema('Last issue day, included').optional(),
      search: z.string().trim().max(100).optional().describe('Part of the invoice number or of the customer name'),
    },
    run: (filters, { api, organizationId }) => api.request('GET', withQuery(organizationPath(organizationId, '/invoicing/invoices'), filters)),
  }),
  defineOrganizationTool({
    name: 'get_invoice',
    title: 'Get invoice',
    description: `Get one invoice with its lines, customer, totals inputs and status. ${READ_ONLY_NOTE}`,
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('GET', invoicePath(organizationId, invoiceId)),
  }),
  defineOrganizationTool({
    name: 'get_invoice_download_link',
    title: 'Get invoice PDF link to print',
    description: 'Get a link to download the PDF of an issued invoice or a proforma, to print it or keep it. It works for 15 minutes without signing in, for whoever has it: give it to the user, not to anyone else. Nothing here reaches a printer: tell the user to open it and print it from there. To send the invoice to the customer use send_invoice_email.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('POST', invoicePath(organizationId, invoiceId, '/download-link')),
  }),
  defineOrganizationTool({
    name: 'list_invoice_series',
    title: 'List invoice series',
    description: 'List the numbering series (e.g. INV-0001) invoices can be issued under, the default first.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    run: (_input, { api, organizationId }) => api.request('GET', organizationPath(organizationId, '/invoicing/series')),
  }),
  defineOrganizationTool({
    name: 'create_invoice_draft',
    title: 'Create invoice draft',
    description: 'Create a DRAFT invoice, or a quote (proforma) with isProforma. A draft has no number yet and can be edited or deleted freely; it becomes final only with issue_invoice. Amounts are in euros (not cents) and rates in percent. Resolve the customer first and use list_tax_rates / list_products for lines.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.CREATE,
    input: {
      ...invoiceDraftFields,
      dueDate: invoiceDraftFields.dueDate.optional().describe('Omit it (and instalments) to follow the payment terms of the customer: its days, its payment days, its parts and never on a weekend. Pass a date only when the user gives one, null when it must have none'),
      currency: invoiceDraftFields.currency.default('EUR'),
      withholdingPercent: invoiceDraftFields.withholdingPercent.default(0),
      isProforma: z.boolean().default(false).describe('A proforma (factura proforma): no number and no fiscal value until convert_proforma'),
    },
    run: ({ isProforma, ...draft }, { api, organizationId }) => api.request('POST', organizationPath(organizationId, '/invoicing/invoices'), { ...toDraftBody({ ...draft, useCustomerTerms: draft.dueDate === undefined && draft.instalments === undefined ? true : undefined }), ...(isProforma ? { isProforma } : {}) }),
  }),
  defineOrganizationTool({
    name: 'convert_proforma',
    title: 'Convert proforma',
    description: 'Turn an accepted proforma into a DRAFT invoice with the same lines. The proforma is kept. Each one can be converted once.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.CREATE,
    input: { invoiceId: idSchema('ID of the proforma') },
    run: ({ invoiceId }, { api, organizationId }) => api.request('POST', invoicePath(organizationId, invoiceId, '/convert')),
  }),
  defineOrganizationTool({
    name: 'import_issued_invoice',
    title: 'Import issued invoice',
    description: 'Register an invoice the organization ALREADY issued before or outside the app, from its uploaded paper (documentId): it keeps the printed number, counts as income for the taxes and is NOT sent to Verifactu nor numbered again. Use it when extract_purchase_from_document says direction "issued" (the issuer is the organization itself): it is a sale, never a purchase. Resolve or create the customer (the recipient) first. Amounts in euros, rates in percent.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.CREATE,
    input: {
      documentId: idSchema('Document ID of the uploaded invoice paper'),
      number: z.string().trim().min(1).max(100).describe('Invoice number exactly as printed'),
      isPaid: z.boolean().default(false).describe('The customer already paid it'),
      customerId: invoiceDraftFields.customerId,
      issueDate: invoiceDraftFields.issueDate,
      dueDate: isoDateSchema('Payment due date as printed, the issue date when none is printed'),
      items: invoiceDraftFields.items,
      currency: invoiceDraftFields.currency.default('EUR'),
      notes: invoiceDraftFields.notes,
      withholdingPercent: invoiceDraftFields.withholdingPercent.default(0),
      equivalenceSurcharge: invoiceDraftFields.equivalenceSurcharge,
    },
    run: ({ documentId, number, isPaid, ...draft }, { api, organizationId }) => {
      const { seriesId: _seriesId, salesRepresentativeId: _salesRepresentativeId, terms: _terms, templateId: _templateId, instalments: _instalments, ...body } = toDraftBody(draft);
      return api.request('POST', organizationPath(organizationId, '/invoicing/invoices/import'), { ...body, documentId, number, isPaid });
    },
  }),
  defineOrganizationTool({
    name: 'update_invoice_draft',
    title: 'Update invoice draft',
    description: 'Change a DRAFT invoice. Only the fields you pass change; if you pass items they REPLACE all the lines. If it was paid in instalments and the amount or the due date changes, pass the instalments again, or useCustomerTerms to work them out from the terms of the customer: otherwise it goes back to a single due date. Issued invoices cannot be edited (legal requirement): void or rectify them instead.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: {
      ...invoiceIdInput,
      customerId: invoiceDraftFields.customerId.optional(),
      issueDate: invoiceDraftFields.issueDate.optional(),
      dueDate: invoiceDraftFields.dueDate.optional(),
      items: invoiceDraftFields.items.optional(),
      seriesId: invoiceDraftFields.seriesId,
      salesRepresentativeId: invoiceDraftFields.salesRepresentativeId,
      currency: invoiceDraftFields.currency.optional(),
      notes: invoiceDraftFields.notes,
      terms: invoiceDraftFields.terms,
      paymentMethod: invoiceDraftFields.paymentMethod,
      instalments: invoiceDraftFields.instalments,
      useCustomerTerms: z.boolean().optional().describe('true to work out the due dates again from the payment terms of the customer, instead of passing dueDate or instalments'),
      withholdingPercent: invoiceDraftFields.withholdingPercent.optional(),
      equivalenceSurcharge: invoiceDraftFields.equivalenceSurcharge,
    },
    run: async ({ invoiceId, ...changes }, { api, organizationId }) => {
      const { invoice } = await api.request<{ invoice: StoredInvoice }>('GET', invoicePath(organizationId, invoiceId));
      // The API goes back to a single due date unless the instalments are sent again, and they only fit an unchanged amount
      const keepsInstalments = [changes.items, changes.dueDate, changes.withholdingPercent, changes.equivalenceSurcharge].every(change => change === undefined) && (invoice.instalments ?? []).length > 1;

      const draft: DraftInput = {
        customerId: invoice.customerId,
        seriesId: invoice.seriesId,
        salesRepresentativeId: invoice.salesRepresentativeId,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        currency: invoice.currency,
        notes: invoice.notes,
        terms: invoice.terms,
        paymentMethod: invoice.paymentMethod,
        instalments: keepsInstalments ? invoice.instalments?.map(({ dueDate, amountMinor }) => ({ dueDate, amount: minorToAmount(amountMinor) })) : undefined,
        templateId: invoice.templateId,
        withholdingPercent: bpsToPercent(invoice.withholdingRateBps),
        equivalenceSurcharge: invoice.equivalenceSurcharge,
        items: invoice.items.map(fromApiItem),
        ...withoutUndefined(changes),
      };

      return api.request('PUT', invoicePath(organizationId, invoiceId), toDraftBody(draft));
    },
  }),
  defineOrganizationTool({
    name: 'delete_draft_invoice',
    title: 'Delete draft invoice',
    description: 'Delete an invoice that is still a draft. Use delete_imported_invoice instead for an external invoice paper registered by mistake. Invoices issued by Paqui cannot be deleted.',
    risk: 'delete',
    permission: API_KEY_PERMISSIONS.INVOICES.DELETE,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('DELETE', invoicePath(organizationId, invoiceId)),
  }),
  defineOrganizationTool({
    name: 'delete_imported_invoice',
    title: 'Delete imported invoice',
    description: 'Remove an invoice that was imported from an external document and registered as a sale by mistake. It disappears from sales and tax calculations, but its original file stays in Documents and can be imported again. Only invoices with importedAt can be removed this way; invoices issued by Paqui cannot be deleted.',
    risk: 'delete',
    permission: API_KEY_PERMISSIONS.INVOICES.DELETE,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('DELETE', invoicePath(organizationId, invoiceId, '/imported')),
  }),
  defineOrganizationTool({
    name: 'issue_invoice',
    title: 'Issue invoice',
    description: 'Make a draft FINAL: it gets the next number of its series, is archived as a PDF and registered for Verifactu when enabled. IRREVERSIBLE: an issued invoice can no longer be edited or deleted. Check customer, lines and dates with the user first.',
    risk: 'send',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('POST', invoicePath(organizationId, invoiceId, '/issue')),
  }),
  defineOrganizationTool({
    name: 'send_invoice_email',
    title: 'Email invoice',
    description: 'Email the invoice PDF to the customer (issues it first if it is still a draft). The customer needs an email address. Sends a real email: confirm with the user.',
    risk: 'send',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('POST', invoicePath(organizationId, invoiceId, '/send')),
  }),
  defineOrganizationTool({
    name: 'mark_invoice_paid',
    title: 'Mark invoice paid',
    description: 'Record that the customer has paid an issued invoice.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: invoiceIdInput,
    run: ({ invoiceId }, { api, organizationId }) => api.request('POST', invoicePath(organizationId, invoiceId, '/paid')),
  }),
];
