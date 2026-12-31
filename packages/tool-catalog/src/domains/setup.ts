import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath } from '../request';
import { defineGlobalTool, defineOrganizationTool } from '../tool-definition';

type OnboardingStatus = {
  flow: string | null;
  user: { completedAt: string | null };
  pendingOrganizations: { id: string; name: string }[];
};

type OrganizationSummary = { id: string; name: string };
type InvoiceSeries = { id: string; name: string; prefix: string; nextNumber: number; padding: number; isDefault: boolean };
type Branding = { accentColor: string; footerText?: string | null; paymentDetails?: string | null; showPaymentMethod?: boolean } | null;

// What an invoice needs to be right, in the order it is worth asking about
const REQUIRED_PROFILE_FIELDS = ['legalName', 'taxId', 'addressLine1', 'postalCode', 'city', 'legalForm'] as const;
const RECOMMENDED_PROFILE_FIELDS = ['region', 'country', 'email', 'paymentTermsDays', 'accountantEmail'] as const;

const isEmpty = (value: unknown) => value === undefined || value === null || value === '';

export const setupTools = [
  defineGlobalTool({
    name: 'get_account_setup',
    title: 'Get account setup',
    description: 'FIRST tool to call when the user wants to set up Paqui. Tells whether the account is set up, the organizations the user already has and which of them are not finished. Without any organization, create one with create_organization; then call get_setup_status for it.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.READ,
    run: async (_input, { api }) => {
      const [onboarding, { organizations }] = await Promise.all([
        api.request<OnboardingStatus>('GET', '/api/onboarding'),
        api.request<{ organizations: OrganizationSummary[] }>('GET', '/api/organizations'),
      ]);

      return {
        isAccountSetUp: onboarding.flow === null,
        organizations: organizations.map(({ id, name }) => ({ id, name, isSetupFinished: !onboarding.pendingOrganizations.some(pending => pending.id === id) })),
        nextStep: organizations.length === 0
          ? 'Ask for the trade name of the business and call create_organization.'
          : 'Call get_setup_status with the organization to set up.',
      };
    },
  }),
  defineGlobalTool({
    name: 'create_organization',
    title: 'Create organization',
    description: 'Create the workspace of a business. Call get_account_setup first: never create a second one for a business that already exists. Then fill it in: update_fiscal_profile, list_invoice_series, update_invoice_branding.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.CREATE,
    input: { name: z.string().trim().min(3).max(50).describe('Trade name, as the team calls the business. The legal name goes in update_fiscal_profile') },
    run: ({ name }, { api }) => api.request('POST', '/api/organizations', { name }),
  }),
  defineOrganizationTool({
    name: 'rename_organization',
    title: 'Rename organization',
    description: 'Change the name of the workspace (the trade name shown in the app). The legal name on the invoices is changed with update_fiscal_profile.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.UPDATE,
    input: { name: z.string().trim().min(3).max(50) },
    run: ({ name }, { api, organizationId }) => api.request('PUT', organizationPath(organizationId), { name }),
  }),
  defineOrganizationTool({
    name: 'get_setup_status',
    title: 'Get setup status',
    description: 'Everything an organization needs before invoicing, with what is already there and what is missing: fiscal data, invoice numbering, tax rates, design and payment details, customers and products. Use it to know what to ask the user, and again at the end to check nothing was left out.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    run: async (_input, { api, organizationId }) => {
      const get = async <T>(suffix: string) => api.request<T>('GET', organizationPath(organizationId, suffix));
      const [{ profile }, { series }, { branding }, { taxRates }, { contacts }, { products }] = await Promise.all([
        get<{ profile: Record<string, unknown> | null }>('/invoicing/profile'),
        get<{ series: InvoiceSeries[] }>('/invoicing/series'),
        get<{ branding: Branding }>('/invoicing/branding'),
        get<{ taxRates: { name: string; rateBps: number; isDefault: boolean }[] }>('/invoicing/tax-rates'),
        get<{ contacts: { isCustomer: boolean }[] }>('/contacts'),
        get<{ products: unknown[] }>('/invoicing/products'),
      ]);

      const missingRequired = REQUIRED_PROFILE_FIELDS.filter(field => isEmpty(profile?.[field]));
      const missingRecommended = RECOMMENDED_PROFILE_FIELDS.filter(field => isEmpty(profile?.[field]));

      return {
        isReadyToInvoice: missingRequired.length === 0,
        fiscalProfile: { profile, missingRequired, missingRecommended, tool: 'update_fiscal_profile' },
        invoiceNumbering: {
          series: series.map(({ id, name, prefix, nextNumber, padding, isDefault }) => ({ id, name, isDefault, nextInvoiceNumber: `${prefix}${String(nextNumber).padStart(padding, '0')}` })),
          advice: 'Ask for the last invoice number issued this year, so the numbering goes on without gaps or repeats.',
          tool: 'create_invoice_series / update_invoice_series',
        },
        taxRates: { rates: taxRates.map(({ name, rateBps, isDefault }) => ({ name, percent: rateBps / 100, isDefault })), tool: 'create_tax_rate / update_tax_rate' },
        design: {
          accentColor: branding?.accentColor ?? null,
          footerText: branding?.footerText ?? null,
          paymentDetails: branding?.paymentDetails ?? null,
          showPaymentMethod: branding?.showPaymentMethod ?? true,
          advice: 'paymentDetails is where the IBAN goes: without it customers do not know where to pay.',
          tool: 'update_invoice_branding',
        },
        customersCount: contacts.filter(({ isCustomer }) => isCustomer).length,
        productsCount: products.length,
        lastStep: 'Once the user agrees with the result, call complete_setup.',
      };
    },
  }),
  defineOrganizationTool({
    name: 'complete_setup',
    title: 'Complete setup',
    description: 'Finish the setup: the app stops showing the setup steps and opens the workspace. Call it once the fiscal data is in place (get_setup_status says isReadyToInvoice) and the user has seen a summary of everything you filled in.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.UPDATE,
    run: async (_input, { api, organizationId }) => {
      await api.request('PUT', organizationPath(organizationId, '/onboarding'), { completed: true });
      await api.request('PUT', '/api/onboarding', { completed: true });

      return { completed: true };
    },
  }),
];
