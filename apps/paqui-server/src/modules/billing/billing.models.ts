import type { Config } from '../config/config.types';
import { isNonEmptyString } from '../shared/utils';

const HOUR_MS = 60 * 60 * 1_000;

/** free: pays nothing. pending: has to pay and has not, so it cannot use Paqui. past_due: a charge failed and Stripe is retrying. */
export type BillingStatus = 'free' | 'pending' | 'active' | 'past_due';

export function getBillingStatus({ paymentRequiredAt, subscriptionStatus }: { paymentRequiredAt?: Date | null; subscriptionStatus?: string | null }): BillingStatus {
  if (subscriptionStatus === 'past_due') {
    return 'past_due';
  }

  if (subscriptionStatus === 'active' || subscriptionStatus === 'trialing') {
    return 'active';
  }

  return paymentRequiredAt ? 'pending' : 'free';
}

export function isStripeConfigured({ config }: { config: Config }) {
  const { stripeApiSecretKey, stripePublishableKey } = config.subscriptions;

  return isNonEmptyString(stripeApiSecretKey) && stripeApiSecretKey !== 'change-me' && isNonEmptyString(stripePublishableKey);
}

/** Where the admin sees the customer in Stripe, in test mode when the key is a test one. */
export function getStripeCustomerUrl({ config, customerId }: { config: Config; customerId: string }) {
  const isTestMode = /^[a-z]+_test_/.test(config.subscriptions.stripeApiSecretKey);

  return `https://dashboard.stripe.com/${isTestMode ? 'test/' : ''}customers/${customerId}`;
}

/** Whether what we know of a subscription may be old because no webhook told us: its period is over, or a charge is being retried. */
export function shouldRefreshSubscription({ subscription, now = new Date() }: { subscription?: { status: string; currentPeriodEnd: Date }; now?: Date }) {
  if (!subscription) {
    return false;
  }

  return subscription.status === 'past_due' || subscription.currentPeriodEnd.getTime() + HOUR_MS < now.getTime();
}

// What a member needs to pay, leave or finish setting up, and the page that tells them so
const PATHS_WITHOUT_PAYMENT = [
  /^$/,
  /^billing(\/|$)/,
  /^(subscription|usage|customer-portal|checkout-session|restore|onboarding|preferences)$/,
  /^members\/me$/,
];

export function isPathAllowedWithoutPayment({ path, organizationId }: { path: string; organizationId: string }) {
  const [, rest = ''] = path.split(`/api/organizations/${organizationId}`);
  const subPath = rest.replace(/^\/+|\/+$/g, '');

  return PATHS_WITHOUT_PAYMENT.some(allowed => allowed.test(subPath));
}
