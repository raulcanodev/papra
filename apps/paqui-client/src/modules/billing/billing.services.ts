import type { BillingCoupon, BillingPrice } from './billing.models';
import { apiClient } from '../shared/http/api-client';

/** pending: the organization has to pay and has not, so its workspace is closed. */
export type BillingStatus = 'free' | 'pending' | 'active' | 'past_due';

export type OrganizationBilling = {
  status: BillingStatus;
  isOwner: boolean;
  owner: { name: string | null; email: string };
  subscription: { status: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean } | null;
};

export type BillingInvoice = {
  id: string;
  number: string | null;
  date: string;
  total: number;
  currency: string;
  status: string | null;
  pdfUrl: string | null;
  paymentUrl: string | null;
};

export type BillingDetails = {
  price: BillingPrice | null;
  nextPayment: { amount: number; currency: string; date: string } | null;
  invoices: BillingInvoice[];
};

export async function fetchOrganizationBilling({ organizationId }: { organizationId: string }) {
  return apiClient<{ billing: OrganizationBilling }>({ path: `/api/organizations/${organizationId}/billing`, method: 'GET' });
}

export async function syncOrganizationBilling({ organizationId }: { organizationId: string }) {
  return apiClient<{ billing: OrganizationBilling }>({ path: `/api/organizations/${organizationId}/billing/sync`, method: 'POST' });
}

export async function fetchBillingDetails({ organizationId }: { organizationId: string }) {
  return apiClient<BillingDetails>({ path: `/api/organizations/${organizationId}/billing/details`, method: 'GET' });
}

export async function createBillingCheckoutSession({ organizationId, locale }: { organizationId: string; locale: string }) {
  return apiClient<{ clientSecret: string | null; publishableKey: string | null }>({
    path: `/api/organizations/${organizationId}/billing/checkout-session`,
    method: 'POST',
    body: { locale },
  });
}

export type AdminOrganizationBilling = {
  status: BillingStatus;
  paymentRequiredAt: string | null;
  priceId: string | null;
  couponId: string | null;
  subscription: { currentPeriodEnd: string; cancelAtPeriodEnd: boolean } | null;
  stripeCustomerUrl: string | null;
};

export async function fetchBillingCatalog() {
  return apiClient<{ isConfigured: boolean; prices: BillingPrice[]; coupons: BillingCoupon[] }>({ path: '/api/admin/billing/catalog', method: 'GET' });
}

export async function fetchAdminOrganizationBilling({ organizationId }: { organizationId: string }) {
  return apiClient<{ billing: AdminOrganizationBilling }>({ path: `/api/admin/organizations/${organizationId}/billing`, method: 'GET' });
}

export async function saveAdminOrganizationBilling({ organizationId, ...body }: { organizationId: string; isPaymentRequired: boolean; priceId: string | null; couponId: string | null }) {
  return apiClient<{ billing: AdminOrganizationBilling }>({ path: `/api/admin/organizations/${organizationId}/billing`, method: 'PUT', body });
}
