import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath, pick, segment, withoutUndefined } from '../request';
import { defineOrganizationTool } from '../tool-definition';
import { idSchema, optionalText } from './schemas';

const DEFAULT_ACCENT_COLOR = '#111827';

const seriesFields = {
  name: z.string().trim().min(1).max(100).describe('Internal name, e.g. "General" or "Tienda online"'),
  prefix: z.string().trim().min(1).max(30).describe('Text before the number, e.g. "F2026-"'),
  nextNumber: z.number().int().min(1).max(1_000_000_000).describe('Number the NEXT invoice takes. After invoice 0041, it is 42'),
  padding: z.number().int().min(1).max(12).describe('Digits of the number, filled with zeros: 4 gives 0042'),
  isDefault: z.boolean().describe('Used when an invoice does not name a series'),
};

const SERIES_KEYS = Object.keys(seriesFields) as Array<keyof typeof seriesFields>;

type StoredSeries = { id: string } & { [K in keyof typeof seriesFields]: z.infer<(typeof seriesFields)[K]> };
type StoredBranding = { accentColor: string; footerText: string | null; paymentDetails: string | null; showPaymentMethod?: boolean };

export const invoiceSettingsTools = [
  defineOrganizationTool({
    name: 'create_invoice_series',
    title: 'Create invoice series',
    description: 'Create another numbering series. List them first: every organization already has a default one, which is usually updated instead of creating a second. In Spain the numbers of a series must be consecutive.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.CREATE,
    input: {
      ...seriesFields,
      nextNumber: seriesFields.nextNumber.default(1),
      padding: seriesFields.padding.default(4),
      isDefault: seriesFields.isDefault.default(false),
    },
    run: (series, { api, organizationId }) => api.request('POST', organizationPath(organizationId, '/invoicing/series'), series),
  }),
  defineOrganizationTool({
    name: 'update_invoice_series',
    title: 'Update invoice series',
    description: 'Change a numbering series: its prefix, the next number, the digits or whether it is the default. Only the fields you pass change. Use it to go on from the numbering the business had before Paqui. Going back to a number already used is not possible: the invoice could not be issued.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: {
      seriesId: idSchema('Series ID from list_invoice_series'),
      name: seriesFields.name.optional(),
      prefix: seriesFields.prefix.optional(),
      nextNumber: seriesFields.nextNumber.optional(),
      padding: seriesFields.padding.optional(),
      isDefault: seriesFields.isDefault.optional(),
    },
    run: async ({ seriesId, ...changes }, { api, organizationId }) => {
      const { series } = await api.request<{ series: StoredSeries[] }>('GET', organizationPath(organizationId, '/invoicing/series'));
      const current = series.find(({ id }) => id === seriesId);

      if (!current) {
        throw new Error(`Series ${seriesId} not found. Use list_invoice_series to get a valid ID.`);
      }

      return api.request('PUT', organizationPath(organizationId, `/invoicing/series/${segment(seriesId)}`), { ...pick(current, SERIES_KEYS), ...withoutUndefined(changes) });
    },
  }),
  defineOrganizationTool({
    name: 'get_invoice_branding',
    title: 'Get invoice design',
    description: 'Get how the invoices look: accent color, text at the foot, payment details (IBAN) and whether they print the payment method. branding is null when it was never set.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    run: (_input, { api, organizationId }) => api.request('GET', organizationPath(organizationId, '/invoicing/branding')),
  }),
  defineOrganizationTool({
    name: 'update_invoice_branding',
    title: 'Update invoice design',
    description: 'Change how the invoices look and what they say about payment. Only the fields you pass change; null clears a text. The template (minimal or classic) is in update_fiscal_profile. The logo is uploaded in the app.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: {
      accentColor: z.string().trim().regex(/^#[0-9a-f]{6}$/i, 'Use a hex color, e.g. #1d4ed8').optional().describe('Brand color in hexadecimal, e.g. #1d4ed8'),
      footerText: optionalText().describe('Small print at the foot, e.g. the company registration data'),
      paymentDetails: optionalText(2_000).describe('How to pay, printed on every invoice: bank, IBAN, account holder, Bizum... Copy the IBAN exactly as the user gives it'),
      showPaymentMethod: z.boolean().optional().describe('Whether each invoice prints its payment method (transfer, promissory note...). On by default'),
    },
    run: async (changes, { api, organizationId }) => {
      const path = organizationPath(organizationId, '/invoicing/branding');
      const { branding } = await api.request<{ branding: StoredBranding | null }>('GET', path);

      return api.request('PUT', path, {
        accentColor: branding?.accentColor ?? DEFAULT_ACCENT_COLOR,
        footerText: branding?.footerText ?? null,
        paymentDetails: branding?.paymentDetails ?? null,
        showPaymentMethod: branding?.showPaymentMethod ?? true,
        ...withoutUndefined(changes),
      });
    },
  }),
];
