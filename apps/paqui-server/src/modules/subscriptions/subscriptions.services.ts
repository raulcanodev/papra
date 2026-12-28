import type { Logger } from '@crowlog/logger';
import type { Buffer } from 'node:buffer';
import type { Config } from '../config/config.types';
import { buildUrl, injectArguments, safely } from '@corentinth/chisels';
import Stripe from 'stripe';
import { getClientBaseUrl } from '../config/config.models';
import { createLogger } from '../shared/logger/logger';
import { isNil, isNonEmptyString } from '../shared/utils';

export type SubscriptionsServices = ReturnType<typeof createSubscriptionsServices>;

export function createSubscriptionsServices({ config }: { config: Config }) {
  const stripeClient = new Stripe(config.subscriptions.stripeApiSecretKey || 'change-me'); // Stripe refuses to start with an empty key

  return injectArguments(
    {
      createCustomer,
      createCheckoutUrl,
      parseWebhookEvent,
      getCustomerPortalUrl,
      getCheckoutSession,
      getCoupon,
      cancelSubscription,
      expireActiveCheckoutSessions,
      getSubscription,
      createEmbeddedCheckoutSession,
      listCustomerSubscriptions,
      setSubscriptionCoupon,
      getSubscriptionPrice,
      getNextPayment,
      listInvoices,
      listPrices,
      listCoupons,
    },
    { stripeClient, config },
  );
}

async function createCustomer({ stripeClient, email, ownerId, organizationId }: { stripeClient: Stripe; email: string; ownerId: string; organizationId: string }) {
  const customer = await stripeClient.customers.create({
    email,
    metadata: {
      ownerId,
      organizationId,
    },
  });

  const customerId = customer.id;

  return { customerId };
}

export async function createCheckoutUrl({
  stripeClient,
  customerId,
  priceId,
  organizationId,
  config,
}: {
  stripeClient: Stripe;
  customerId: string;
  priceId: string;
  organizationId: string;
  config: Config;
}) {
  const { clientBaseUrl } = getClientBaseUrl({ config });

  const successUrl = buildUrl({ baseUrl: clientBaseUrl, path: '/checkout-success?sessionId={CHECKOUT_SESSION_ID}' });
  const cancelUrl = buildUrl({ baseUrl: clientBaseUrl, path: '/checkout-cancel' });

  const { globalCouponId } = config.subscriptions;

  const { coupon } = await getCoupon({ stripeClient, couponId: globalCouponId });

  // If there's no coupon or if the coupon is invalid (expired), we just don't apply any discount but allow promotion codes
  // to be used at checkout, can't do both at the same time
  const discountDetails = isNil(coupon)
    ? { allow_promotion_codes: true }
    : { discounts: [{ coupon: coupon.id }] };

  const session = await stripeClient.checkout.sessions.create({
    customer: customerId,
    payment_method_types: ['card'],
    line_items: [
      {
        price: priceId,
        quantity: 1,
        adjustable_quantity: {
          enabled: false,
        },
      },
    ],
    mode: 'subscription',
    success_url: successUrl,
    cancel_url: cancelUrl,
    subscription_data: {
      metadata: {
        organizationId,
      },
    },
    ...discountDetails,
  });

  return { checkoutUrl: session.url };
}

async function parseWebhookEvent({ stripeClient, payload, signature, config }: { stripeClient: Stripe; payload: string | Buffer; signature: string; config: Config }) {
  const event = await stripeClient.webhooks.constructEventAsync(payload, signature, config.subscriptions.stripeWebhookSecret);

  return { event };
}

async function getCustomerPortalUrl({
  stripeClient,
  customerId,
  config,
  returnUrl,
}: {
  stripeClient: Stripe;
  customerId: string;
  returnUrl?: string;
  config: Config;
}) {
  const { clientBaseUrl } = getClientBaseUrl({ config });

  const session = await stripeClient.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl ?? clientBaseUrl,
  });

  return { customerPortalUrl: session.url };
}

async function getCheckoutSession({ stripeClient, sessionId }: { stripeClient: Stripe; sessionId: string }) {
  const checkoutSession = await stripeClient.checkout.sessions.retrieve(sessionId);

  return { checkoutSession };
}

async function getCoupon({ stripeClient, couponId, logger = createLogger({ namespace: 'subscriptions:services:getCoupon' }) }: { stripeClient: Stripe; couponId?: string; logger?: Logger }) {
  if (isNil(couponId)) {
    return { coupon: null };
  }

  const [coupon, error] = await safely(stripeClient.coupons.retrieve(couponId));

  if (!isNil(error)) {
    logger.error({ error }, 'Error while retrieving coupon');
    return { coupon: null };
  }

  if (isNil(coupon)) {
    logger.error({ couponId }, 'Failed to retrieve coupon');
    return { coupon: null };
  }

  if (!coupon.valid) {
    logger.warn({ couponId, couponName: coupon.name }, 'Coupon is not valid');
    return { coupon: null };
  }

  return {
    coupon: {
      id: coupon.id,
      name: coupon.name ?? undefined,
      percentOff: coupon.percent_off ?? undefined,
    },
  };
}

async function cancelSubscription({ stripeClient, subscriptionId }: { stripeClient: Stripe; subscriptionId: string }) {
  await stripeClient.subscriptions.cancel(subscriptionId);

  return { success: true };
}

async function expireActiveCheckoutSessions({ stripeClient, customerId, logger = createLogger({ namespace: 'subscriptions:services:expireActiveCheckoutSessions' }) }: { stripeClient: Stripe; customerId: string; logger?: Logger }) {
  // List all open checkout sessions for this customer
  // Note: Checkout sessions auto-expire after 24h, so 100 limit is typically sufficient
  // For edge cases with 100+ sessions, we paginate through all results
  let hasMore = true;
  let startingAfter: string | undefined;
  const sessionsIds = new Set<string>();

  while (hasMore) {
    const sessions = await stripeClient.checkout.sessions.list({
      customer: customerId,
      status: 'open',
      limit: 100,
      ...(isNonEmptyString(startingAfter) ? { starting_after: startingAfter } : {}),
    });

    sessions.data.forEach(({ id }) => sessionsIds.add(id));
    hasMore = sessions.has_more;

    const lastSession = sessions.data[sessions.data.length - 1];
    if (lastSession) {
      startingAfter = lastSession.id;
    }
  }

  // Expire each open session
  await Promise.allSettled(
    Array.from(sessionsIds).map(async (sessionId) => {
      try {
        await stripeClient.checkout.sessions.expire(sessionId);
        logger.info({ customerId, sessionId }, 'Expired checkout session');
      } catch (error) {
        logger.warn({ customerId, sessionId, error }, 'Failed to expire checkout session');
      }
    }),
  );

  logger.info({ customerId, totalSessions: sessionsIds.size }, 'Expired active checkout sessions');
}

async function getSubscription({ stripeClient, subscriptionId }: { stripeClient: Stripe; subscriptionId: string }) {
  const subscription = await stripeClient.subscriptions.retrieve(subscriptionId);

  return { subscription };
}

/** The payment form shown inside Paqui. It never leaves the page: the app is told when the payment is done. */
async function createEmbeddedCheckoutSession({ stripeClient, config, customerId, organizationId, priceId, couponId, locale }: {
  stripeClient: Stripe;
  config: Config;
  customerId: string;
  organizationId: string;
  priceId: string;
  couponId?: string | null;
  locale: 'es' | 'en';
}) {
  const { stripeTaxRateId } = config.subscriptions;

  const session = await stripeClient.checkout.sessions.create({
    ui_mode: 'embedded',
    redirect_on_completion: 'never',
    mode: 'subscription',
    customer: customerId,
    payment_method_types: ['card'],
    line_items: [{ price: priceId, quantity: 1, ...(isNonEmptyString(stripeTaxRateId) ? { tax_rates: [stripeTaxRateId] } : {}) }],
    subscription_data: { metadata: { organizationId } },
    locale,
    // The invoices of a company need its tax id and address
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    customer_update: { name: 'auto', address: 'auto' },
    ...(isNonEmptyString(couponId) ? { discounts: [{ coupon: couponId }] } : {}),
  });

  return { clientSecret: session.client_secret };
}

async function listCustomerSubscriptions({ stripeClient, customerId }: { stripeClient: Stripe; customerId: string }) {
  const { data: subscriptions } = await stripeClient.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });

  return { subscriptions };
}

async function setSubscriptionCoupon({ stripeClient, subscriptionId, couponId }: { stripeClient: Stripe; subscriptionId: string; couponId: string | null }) {
  await stripeClient.subscriptions.update(subscriptionId, { discounts: isNonEmptyString(couponId) ? [{ coupon: couponId }] : '' });
}

function toPrice(price: Stripe.Price) {
  return {
    id: price.id,
    name: typeof price.product === 'object' && !price.product.deleted ? price.product.name : price.nickname ?? price.id,
    amount: price.unit_amount ?? 0,
    currency: price.currency.toUpperCase(),
    interval: price.recurring?.interval ?? 'month',
    intervalCount: price.recurring?.interval_count ?? 1,
  };
}

async function getSubscriptionPrice({ stripeClient, subscriptionId }: { stripeClient: Stripe; subscriptionId: string }) {
  const subscription = await stripeClient.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price.product'] });
  const [item] = subscription.items.data;

  return { price: item ? toPrice(item.price) : null };
}

/** The amount of the next charge, with the discount and the taxes it will have. */
async function getNextPayment({ stripeClient, subscriptionId, logger = createLogger({ namespace: 'subscriptions:services:getNextPayment' }) }: { stripeClient: Stripe; subscriptionId: string; logger?: Logger }) {
  const [invoice, error] = await safely(stripeClient.invoices.createPreview({ subscription: subscriptionId }));

  if (!isNil(error) || isNil(invoice)) {
    logger.warn({ error, subscriptionId }, 'Failed to preview the next invoice');
    return { nextPayment: null };
  }

  return {
    nextPayment: {
      amount: invoice.amount_due,
      currency: invoice.currency.toUpperCase(),
      date: new Date((invoice.next_payment_attempt ?? invoice.period_end) * 1_000),
    },
  };
}

async function listInvoices({ stripeClient, customerId }: { stripeClient: Stripe; customerId: string }) {
  const { data } = await stripeClient.invoices.list({ customer: customerId, limit: 100 });

  return {
    invoices: data
      .filter(({ status }) => status !== 'draft')
      .map(invoice => ({
        id: invoice.id,
        number: invoice.number,
        date: new Date(invoice.created * 1_000),
        total: invoice.total,
        currency: invoice.currency.toUpperCase(),
        status: invoice.status,
        pdfUrl: invoice.invoice_pdf ?? null,
        // Where an unpaid one can be paid
        paymentUrl: invoice.status === 'open' ? invoice.hosted_invoice_url ?? null : null,
      })),
  };
}

async function listPrices({ stripeClient }: { stripeClient: Stripe }) {
  const { data } = await stripeClient.prices.list({ active: true, type: 'recurring', limit: 100, expand: ['data.product'] });

  return {
    prices: data
      .filter(({ product }) => typeof product === 'object' && !product.deleted && product.active)
      .map(toPrice),
  };
}

async function listCoupons({ stripeClient }: { stripeClient: Stripe }) {
  const { data } = await stripeClient.coupons.list({ limit: 100 });

  return {
    coupons: data
      .filter(({ valid }) => valid)
      .map(coupon => ({
        id: coupon.id,
        name: coupon.name ?? coupon.id,
        percentOff: coupon.percent_off,
        amountOff: coupon.amount_off,
        currency: coupon.currency?.toUpperCase() ?? null,
        duration: coupon.duration,
        durationInMonths: coupon.duration_in_months,
      })),
  };
}
