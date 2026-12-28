import { createErrorFactory } from '../shared/errors/errors';

export const createPaymentRequiredError = createErrorFactory({
  message: 'This organization needs an active subscription to keep using Paqui. Its owner can start it by opening Paqui in the browser.',
  code: 'billing.payment_required',
  statusCode: 402,
});

export const createBillingNotConfiguredError = createErrorFactory({
  message: 'Stripe is not configured: set STRIPE_API_SECRET_KEY and STRIPE_PUBLISHABLE_KEY',
  code: 'billing.not_configured',
  statusCode: 400,
});

export const createBillingPriceInvalidError = createErrorFactory({
  message: 'Choose an active recurring price from Stripe',
  code: 'billing.price_invalid',
  statusCode: 400,
});

export const createBillingCouponInvalidError = createErrorFactory({
  message: 'The discount does not exist in Stripe or is no longer valid',
  code: 'billing.coupon_invalid',
  statusCode: 400,
});
