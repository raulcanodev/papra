import type { SubscriptionsServices } from '../subscriptions/subscriptions.services';
import Stripe from 'stripe';
import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../app/database/database.test-utils';
import { createServer } from '../app/server';
import { createTestServerDependencies } from '../app/server.test-utils';
import { overrideConfig } from '../config/config.test-utils';

type ResponseBody = {
  error: { code: string };
  billing: Record<string, unknown>;
  clientSecret: string | null;
  invoices: { pdfUrl: string }[];
  nextPayment: { amount: number };
  organizations: { billingStatus: string }[];
};

const organizationId = 'org_111111111111111111111111';
const billingPath = `/api/organizations/${organizationId}/billing`;
const adminPath = `/api/admin/organizations/${organizationId}/billing`;
const workspacePath = `/api/organizations/${organizationId}/tags`;

// Stripe as far as billing knows: what it was asked for, and the subscriptions it has
async function setup({ isStripeConfigured = true }: { isStripeConfigured?: boolean } = {}) {
  const { db } = await createInMemoryDatabase({
    users: [
      { id: 'usr_owner', email: 'owner@example.com', name: 'Owner' },
      { id: 'usr_member', email: 'member@example.com' },
      { id: 'usr_admin', email: 'admin@example.com' },
      { id: 'usr_other', email: 'other@example.com' },
    ],
    organizations: [{ id: organizationId, name: 'Bakery' }],
    organizationMembers: [
      { organizationId, userId: 'usr_owner', role: 'owner' },
      { organizationId, userId: 'usr_member', role: 'member' },
    ],
    userRoles: [{ userId: 'usr_admin', role: 'admin' }],
  });

  const stripe = {
    subscriptions: [] as Record<string, unknown>[],
    checkouts: [] as Record<string, unknown>[],
    subscriptionCoupons: [] as Record<string, unknown>[],
    validCoupons: ['friends'],
    setSubscription: ({ status, periodEnd = new Date(Date.now() + 30 * 86_400_000) }: { status: string; periodEnd?: Date }) => {
      stripe.subscriptions = [{
        id: 'sub_1',
        customer: 'cus_1',
        status,
        metadata: {},
        cancel_at_period_end: false,
        current_period_start: Math.floor(periodEnd.getTime() / 1_000) - 30 * 86_400,
        current_period_end: Math.floor(periodEnd.getTime() / 1_000),
        items: { data: [{ quantity: 1, price: { id: 'price_40' } }] },
      }];
    },
  };

  const subscriptionsServices = {
    createCustomer: async () => ({ customerId: 'cus_1' }),
    expireActiveCheckoutSessions: async () => {},
    listPrices: async () => ({ prices: [{ id: 'price_40', name: 'Paqui', amount: 4_000, currency: 'EUR', interval: 'month', intervalCount: 1 }] }),
    listCoupons: async () => ({ coupons: [{ id: 'friends', name: 'Friends' }] }),
    getCoupon: async ({ couponId }: { couponId: string }) => ({ coupon: stripe.validCoupons.includes(couponId) ? { id: couponId } : null }),
    listCustomerSubscriptions: async () => ({ subscriptions: stripe.subscriptions }),
    createEmbeddedCheckoutSession: async (args: Record<string, unknown>) => {
      stripe.checkouts.push(args);
      return { clientSecret: 'cs_secret' };
    },
    setSubscriptionCoupon: async (args: Record<string, unknown>) => void stripe.subscriptionCoupons.push(args),
    getSubscriptionPrice: async () => ({ price: { id: 'price_40', amount: 4_000 } }),
    getNextPayment: async () => ({ nextPayment: { amount: 3_000, currency: 'EUR', date: new Date('2026-02-01') } }),
    listInvoices: async ({ customerId }: { customerId: string }) => ({ invoices: [{ id: 'in_1', number: 'P-1', pdfUrl: `https://stripe.test/${customerId}.pdf` }] }),
  } as unknown as SubscriptionsServices;

  const config = overrideConfig({
    env: 'test',
    ...(isStripeConfigured ? { subscriptions: { stripeApiSecretKey: 'sk_test_1', stripePublishableKey: 'pk_test_1' } } : {}),
  });
  const { app } = createServer(createTestServerDependencies({ db, config, subscriptionsServices }));

  const request = async (userId: string, method: string, path: string, body?: unknown) => {
    const response = await app.request(
      path,
      { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }) },
      { loggedInUserId: userId },
    );

    return { status: response.status, body: await response.json() as ResponseBody };
  };

  const activate = async (values: Record<string, unknown> = {}) => request('usr_admin', 'PUT', adminPath, { isPaymentRequired: true, priceId: 'price_40', couponId: null, ...values });

  return { app, stripe, request, activate };
}

describe('billing e2e', () => {
  test('an organization works for free until an admin asks for the payment, and again once it is paid', async () => {
    const { request, activate, stripe } = await setup();

    expect((await request('usr_owner', 'GET', workspacePath)).status).to.eql(200);
    expect((await request('usr_owner', 'GET', billingPath)).body.billing).to.deep.include({ status: 'free', isOwner: true });

    const activation = await activate({ couponId: 'friends' });
    expect(activation.status).to.eql(200);
    expect(activation.body.billing).to.deep.include({ status: 'pending', priceId: 'price_40', couponId: 'friends' });

    // The workspace is closed for everyone, but not the way to pay
    const blocked = await request('usr_member', 'GET', workspacePath);
    expect(blocked.status).to.eql(402);
    expect(blocked.body.error.code).to.eql('billing.payment_required');
    expect((await request('usr_owner', 'GET', `/api/organizations/${organizationId}`)).status).to.eql(200);
    expect((await request('usr_member', 'GET', billingPath)).body.billing).to.deep.include({ status: 'pending', isOwner: false, owner: { name: 'Owner', email: 'owner@example.com' } });

    const checkout = await request('usr_owner', 'POST', `${billingPath}/checkout-session`, { locale: 'es' });
    expect(checkout.body).to.eql({ clientSecret: 'cs_secret', publishableKey: 'pk_test_1' });
    expect(stripe.checkouts).to.have.length(1);
    expect(stripe.checkouts[0]).to.deep.include({ customerId: 'cus_1', priceId: 'price_40', couponId: 'friends', organizationId, locale: 'es' });

    // Paid: no webhook arrived, the app asks Stripe
    stripe.setSubscription({ status: 'active' });
    expect((await request('usr_owner', 'POST', `${billingPath}/sync`)).body.billing.status).to.eql('active');
    expect((await request('usr_member', 'GET', workspacePath)).status).to.eql(200);

    const { body: details } = await request('usr_owner', 'GET', `${billingPath}/details`);
    expect(details.invoices[0]?.pdfUrl).to.eql('https://stripe.test/cus_1.pdf');
    expect(details.nextPayment.amount).to.eql(3_000);

    const { body: { organizations } } = await request('usr_admin', 'GET', '/api/admin/organizations');
    expect(organizations[0]?.billingStatus).to.eql('active');
  });

  test('whoever already paid is not charged again', async () => {
    const { request, activate, stripe } = await setup();
    await activate();
    await request('usr_owner', 'POST', `${billingPath}/checkout-session`, {});
    stripe.setSubscription({ status: 'active' });

    expect((await request('usr_owner', 'POST', `${billingPath}/checkout-session`, {})).body.clientSecret).to.eql(null);
    expect(stripe.checkouts).to.have.length(1);
  });

  test('a subscription that ended in Stripe closes the workspace again, even without webhooks', async () => {
    const { request, activate, stripe } = await setup();
    await activate();
    await request('usr_owner', 'POST', `${billingPath}/checkout-session`, {});
    stripe.setSubscription({ status: 'active', periodEnd: new Date(Date.now() - 86_400_000) });
    await request('usr_owner', 'POST', `${billingPath}/sync`);

    stripe.setSubscription({ status: 'canceled', periodEnd: new Date(Date.now() - 86_400_000) });
    expect((await request('usr_owner', 'GET', workspacePath)).status).to.eql(402);
  });

  test('an admin can stop asking for the payment', async () => {
    const { request, activate } = await setup();
    await activate();
    expect((await request('usr_owner', 'GET', workspacePath)).status).to.eql(402);
    await activate({ isPaymentRequired: false });
    expect((await request('usr_owner', 'GET', workspacePath)).status).to.eql(200);
  });

  test('changing the discount of a running subscription changes it in Stripe', async () => {
    const { request, activate, stripe } = await setup();
    await activate();
    await request('usr_owner', 'POST', `${billingPath}/checkout-session`, {});
    stripe.setSubscription({ status: 'active' });
    await request('usr_owner', 'POST', `${billingPath}/sync`);

    await activate({ couponId: 'friends' });
    await activate({ couponId: 'friends' });
    await activate({ couponId: null });
    expect(stripe.subscriptionCoupons).to.eql([{ subscriptionId: 'sub_1', couponId: 'friends' }, { subscriptionId: 'sub_1', couponId: null }]);
  });

  test('nobody is asked for a payment that cannot be made', async () => {
    const { request, activate, stripe } = await setup();
    expect((await activate({ priceId: 'price_other' })).body.error.code).to.eql('billing.price_invalid');
    expect((await activate({ couponId: 'expired' })).body.error.code).to.eql('billing.coupon_invalid');
    expect((await request('usr_owner', 'GET', workspacePath)).status).to.eql(200);

    // The discount expired after agreeing it: no payment at the full price
    await activate({ couponId: 'friends' });
    stripe.validCoupons = [];
    expect((await request('usr_owner', 'POST', `${billingPath}/checkout-session`, {})).body.error.code).to.eql('billing.coupon_invalid');
    expect(stripe.checkouts).to.eql([]);

    const withoutStripe = await setup({ isStripeConfigured: false });
    expect((await withoutStripe.activate()).body.error.code).to.eql('billing.not_configured');
    expect((await withoutStripe.request('usr_admin', 'GET', '/api/admin/billing/catalog')).body).to.eql({ isConfigured: false, prices: [], coupons: [] });
  });

  test('only the owner pays and sees the invoices, and only an admin decides', async () => {
    const { request, activate } = await setup();
    await activate();

    expect((await request('usr_member', 'POST', `${billingPath}/checkout-session`, {})).status).to.eql(403);
    expect((await request('usr_member', 'GET', `${billingPath}/details`)).status).to.eql(403);
    expect((await request('usr_other', 'GET', billingPath)).status).to.eql(403);
    expect((await request('usr_owner', 'PUT', adminPath, { isPaymentRequired: false, priceId: null, couponId: null })).status).to.eql(401);
    expect((await request('usr_owner', 'GET', adminPath)).status).to.eql(401);
    expect((await request('usr_owner', 'GET', '/api/admin/billing/catalog')).status).to.eql(401);
  });

  test('a payment signed with the default webhook secret, which is public, is refused', async () => {
    const { db } = await createInMemoryDatabase();
    const config = overrideConfig({ env: 'test', subscriptions: { stripeApiSecretKey: 'sk_test_1', stripePublishableKey: 'pk_test_1' } });
    const { app } = createServer(createTestServerDependencies({ db, config }));
    const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'customer.created', data: { object: { id: 'cus_1' } } });
    const send = async (secret: string, target = app) => target.request('/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload, secret }) } });

    expect((await send('change-me')).status).to.eql(400);

    const { app: configuredApp } = createServer(createTestServerDependencies({ db, config: { ...config, subscriptions: { ...config.subscriptions, stripeWebhookSecret: 'whsec_test' } } }));
    expect((await send('whsec_test', configuredApp)).status).to.eql(204);
    expect((await send('change-me', configuredApp)).status).to.not.eql(204);
  });
});
