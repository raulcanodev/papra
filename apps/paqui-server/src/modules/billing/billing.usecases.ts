import type { Config } from '../config/config.types';
import type { OrganizationsRepository } from '../organizations/organizations.repository';
import type { SubscriptionsRepository } from '../subscriptions/subscriptions.repository';
import type { SubscriptionsServices } from '../subscriptions/subscriptions.services';
import type { BillingRepository } from './billing.repository';
import { createOrganizationNotFoundError } from '../organizations/organizations.errors';
import { getOrCreateOrganizationCustomerId } from '../organizations/organizations.usecases';
import { isDefined, isNil } from '../shared/utils';
import { saveStripeSubscription } from '../subscriptions/subscriptions.usecases';
import { createBillingCouponInvalidError, createBillingNotConfiguredError, createBillingPriceInvalidError } from './billing.errors';
import { getBillingStatus, isStripeConfigured } from './billing.models';

/** Brings the subscriptions of an organization from Stripe, so nothing depends on a webhook having arrived. */
export async function syncOrganizationSubscriptions({ organizationId, config, organizationsRepository, subscriptionsRepository, subscriptionsServices }: {
  organizationId: string;
  config: Config;
  organizationsRepository: OrganizationsRepository;
  subscriptionsRepository: SubscriptionsRepository;
  subscriptionsServices: SubscriptionsServices;
}) {
  const { organization } = await organizationsRepository.getOrganizationById({ organizationId });

  if (!organization) {
    throw createOrganizationNotFoundError();
  }

  if (isNil(organization.customerId)) {
    return;
  }

  // The customer belongs to this organization alone: a subscription made by hand in Stripe counts too
  const { subscriptions } = await subscriptionsServices.listCustomerSubscriptions({ customerId: organization.customerId });

  for (const stripeSubscription of subscriptions) {
    await saveStripeSubscription({ stripeSubscription, organizationId, config, subscriptionsRepository });
  }
}

export async function getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository }: {
  organizationId: string;
  billingRepository: BillingRepository;
  subscriptionsRepository: SubscriptionsRepository;
}) {
  const [{ billing }, { subscription }] = await Promise.all([
    billingRepository.getOrganizationBilling({ organizationId }),
    subscriptionsRepository.getActiveOrganizationSubscription({ organizationId }),
  ]);

  return {
    billing,
    subscription,
    status: getBillingStatus({ paymentRequiredAt: billing?.paymentRequiredAt, subscriptionStatus: subscription?.status }),
  };
}

/** The payment form of the subscription agreed with the organization. No secret means it is already paid. */
export async function createBillingCheckout({ organizationId, locale, config, billingRepository, organizationsRepository, subscriptionsRepository, subscriptionsServices }: {
  organizationId: string;
  locale: 'es' | 'en';
  config: Config;
  billingRepository: BillingRepository;
  organizationsRepository: OrganizationsRepository;
  subscriptionsRepository: SubscriptionsRepository;
  subscriptionsServices: SubscriptionsServices;
}) {
  if (!isStripeConfigured({ config })) {
    throw createBillingNotConfiguredError();
  }

  // They may have paid in another tab, or closed this one before we were told: never charge twice
  await syncOrganizationSubscriptions({ organizationId, config, organizationsRepository, subscriptionsRepository, subscriptionsServices });
  const { billing, subscription } = await getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository });

  if (isDefined(subscription)) {
    return { clientSecret: null };
  }

  if (isNil(billing?.paymentRequiredAt) || isNil(billing.priceId)) {
    throw createBillingPriceInvalidError();
  }

  if (isDefined(billing.couponId)) {
    const { coupon } = await subscriptionsServices.getCoupon({ couponId: billing.couponId });

    // Better no payment than charging more than agreed
    if (isNil(coupon)) {
      throw createBillingCouponInvalidError();
    }
  }

  const { customerId } = await getOrCreateOrganizationCustomerId({ organizationId, subscriptionsServices, organizationsRepository });
  await subscriptionsServices.expireActiveCheckoutSessions({ customerId });

  return subscriptionsServices.createEmbeddedCheckoutSession({ customerId, organizationId, priceId: billing.priceId, couponId: billing.couponId, locale });
}

/** What an admin decides: whether the organization pays, the price, and the discount (also of a running subscription). */
export async function updateOrganizationBilling({ organizationId, isPaymentRequired, priceId, couponId, now = new Date(), config, billingRepository, subscriptionsRepository, subscriptionsServices }: {
  organizationId: string;
  isPaymentRequired: boolean;
  priceId: string | null;
  couponId: string | null;
  now?: Date;
  config: Config;
  billingRepository: BillingRepository;
  subscriptionsRepository: SubscriptionsRepository;
  subscriptionsServices: SubscriptionsServices;
}) {
  const { billing, subscription } = await getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository });
  const hasCouponChanged = couponId !== (billing?.couponId ?? null);

  // Asking for a payment that cannot be made would lock the organization out
  if (isPaymentRequired && !isStripeConfigured({ config })) {
    throw createBillingNotConfiguredError();
  }

  if (isPaymentRequired && isNil(subscription)) {
    const { prices } = await subscriptionsServices.listPrices();

    if (!prices.some(({ id }) => id === priceId)) {
      throw createBillingPriceInvalidError();
    }
  }

  if (hasCouponChanged && isDefined(couponId)) {
    const { coupon } = await subscriptionsServices.getCoupon({ couponId });

    if (isNil(coupon)) {
      throw createBillingCouponInvalidError();
    }
  }

  if (hasCouponChanged && isDefined(subscription)) {
    await subscriptionsServices.setSubscriptionCoupon({ subscriptionId: subscription.id, couponId });
  }

  await billingRepository.saveOrganizationBilling({
    organizationId,
    paymentRequiredAt: isPaymentRequired ? billing?.paymentRequiredAt ?? now : null,
    // The price of a running subscription is changed in Stripe
    priceId: isDefined(subscription) ? billing?.priceId ?? null : priceId,
    couponId,
  });
}
