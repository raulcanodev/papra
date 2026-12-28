import type { ConfigDefinition } from 'figue';
import * as v from 'valibot';

export const subscriptionsConfig = {
  stripeApiSecretKey: {
    doc: 'The API secret key for the Stripe (useless for self-hosting)',
    schema: v.string(),
    default: 'change-me',
    env: 'STRIPE_API_SECRET_KEY',
  },
  stripePublishableKey: {
    doc: 'The publishable key of Stripe, used by the payment form inside the app (useless for self-hosting)',
    schema: v.optional(v.string()),
    default: undefined,
    env: 'STRIPE_PUBLISHABLE_KEY',
  },
  stripeTaxRateId: {
    doc: 'The Stripe tax rate (txr_...) added to the subscriptions, so their invoices show the VAT',
    schema: v.optional(v.string()),
    default: undefined,
    env: 'STRIPE_TAX_RATE_ID',
  },
  stripeWebhookSecret: {
    doc: 'The secret for the Stripe webhook (useless for self-hosting)',
    schema: v.string(),
    default: 'change-me',
    env: 'STRIPE_WEBHOOK_SECRET',
  },
  globalCouponId: {
    doc: 'The Stripe coupon ID to apply globally for launch promotions',
    schema: v.optional(v.string()),
    default: undefined,
    env: 'GLOBAL_COUPON_ID',
  },
} as const satisfies ConfigDefinition;
