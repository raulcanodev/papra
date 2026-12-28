import { describe, expect, test } from 'vitest';
import { overrideConfig } from '../config/config.test-utils';
import { getBillingStatus, getStripeCustomerUrl, isPathAllowedWithoutPayment, isStripeConfigured, shouldRefreshSubscription } from './billing.models';

describe('billing models', () => {
  test('an organization that has to pay is pending until its subscription is running', () => {
    const paymentRequiredAt = new Date();

    expect(getBillingStatus({})).to.eql('free');
    expect(getBillingStatus({ paymentRequiredAt })).to.eql('pending');
    expect(getBillingStatus({ paymentRequiredAt, subscriptionStatus: 'canceled' })).to.eql('pending');
    expect(getBillingStatus({ paymentRequiredAt, subscriptionStatus: 'unpaid' })).to.eql('pending');
    expect(getBillingStatus({ paymentRequiredAt, subscriptionStatus: 'active' })).to.eql('active');
    expect(getBillingStatus({ paymentRequiredAt, subscriptionStatus: 'trialing' })).to.eql('active');
    expect(getBillingStatus({ paymentRequiredAt, subscriptionStatus: 'past_due' })).to.eql('past_due');
  });

  test('without paying a member can only pay, leave or see their organization', () => {
    const isAllowed = (subPath: string) => isPathAllowedWithoutPayment({ path: `/api/organizations/org_1${subPath}`, organizationId: 'org_1' });

    for (const subPath of ['', '/', '/billing', '/billing/checkout-session', '/subscription', '/members/me', '/onboarding']) {
      expect(isAllowed(subPath), subPath).to.eql(true);
    }

    for (const subPath of ['/invoicing/invoices', '/documents', '/ai/chat', '/members', '/members/invitations', '/billings', '/onboarding/other', '/documents/billing']) {
      expect(isAllowed(subPath), subPath).to.eql(false);
    }
  });

  test('a subscription is asked again to Stripe when its period is over or a charge is failing', () => {
    const now = new Date('2026-01-31T12:00:00Z');

    expect(shouldRefreshSubscription({ now })).to.eql(false);
    expect(shouldRefreshSubscription({ subscription: { status: 'active', currentPeriodEnd: new Date('2026-02-10') }, now })).to.eql(false);
    expect(shouldRefreshSubscription({ subscription: { status: 'active', currentPeriodEnd: new Date('2026-01-31T11:30:00Z') }, now })).to.eql(false);
    expect(shouldRefreshSubscription({ subscription: { status: 'active', currentPeriodEnd: new Date('2026-01-30') }, now })).to.eql(true);
    expect(shouldRefreshSubscription({ subscription: { status: 'past_due', currentPeriodEnd: new Date('2026-02-10') }, now })).to.eql(true);
  });

  test('both Stripe keys are needed to charge', () => {
    expect(isStripeConfigured({ config: overrideConfig() })).to.eql(false);
    expect(isStripeConfigured({ config: overrideConfig({ subscriptions: { stripeApiSecretKey: 'sk_test_1' } }) })).to.eql(false);
    expect(isStripeConfigured({ config: overrideConfig({ subscriptions: { stripeApiSecretKey: 'sk_test_1', stripePublishableKey: 'pk_test_1' } }) })).to.eql(true);
  });

  test('the link to the customer goes to the test dashboard with a test key', () => {
    expect(getStripeCustomerUrl({ config: overrideConfig({ subscriptions: { stripeApiSecretKey: 'rk_test_1' } }), customerId: 'cus_1' })).to.eql('https://dashboard.stripe.com/test/customers/cus_1');
    expect(getStripeCustomerUrl({ config: overrideConfig({ subscriptions: { stripeApiSecretKey: 'sk_live_1' } }), customerId: 'cus_1' })).to.eql('https://dashboard.stripe.com/customers/cus_1');
  });
});
