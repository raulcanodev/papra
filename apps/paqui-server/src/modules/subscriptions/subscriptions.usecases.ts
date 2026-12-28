import type Stripe from 'stripe';
import type { Config } from '../config/config.types';
import type { OrganizationsRepository } from '../organizations/organizations.repository';
import type { Logger } from '../shared/logger/logger';
import type { SubscriptionsRepository } from './subscriptions.repository';
import type { SubscriptionsServices } from './subscriptions.services';
import { STANDARD_PLAN_ID } from '../plans/plans.constants';
import { getOrganizationPlansRecords } from '../plans/plans.repository';
import { createLogger } from '../shared/logger/logger';
import { isNil } from '../shared/utils';
import { coerceStripeTimestampToDate } from './subscriptions.models';

export async function handleStripeWebhookEvent({
  event,
  config,
  organizationsRepository,
  subscriptionsRepository,
  subscriptionsServices,
  logger = createLogger({ namespace: 'subscriptions' }),
}: {
  event: Stripe.Event;
  subscriptionsRepository: SubscriptionsRepository;
  config: Config;
  organizationsRepository: OrganizationsRepository;
  subscriptionsServices: SubscriptionsServices;
  logger?: Logger;
}) {
  if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated') {
    const subscriptionId = event.data.object.id;
    const { customer } = event.data.object;
    const organizationId = event.data.object.metadata.organizationId
      ?? (await organizationsRepository.getOrganizationByCustomerId({ customerId: typeof customer === 'string' ? customer : customer.id })).organization?.id;

    // The Stripe account may charge for other things than Paqui
    if (isNil(organizationId)) {
      logger.info({ subscriptionId, eventType: event.type }, 'Ignored a subscription that belongs to no organization');
      return;
    }

    // Fetch current state from Stripe (source of truth) to handle out-of-order webhooks
    // This ensures we always have the latest data regardless of webhook arrival order
    let stripeSubscription: Stripe.Subscription;

    try {
      const { subscription } = await subscriptionsServices.getSubscription({ subscriptionId });
      stripeSubscription = subscription;

      logger.info({
        subscriptionId,
        status: subscription.status,
        eventType: event.type,
      }, 'Fetched current subscription state from Stripe');
    } catch (error) {
      // Fallback to webhook data if Stripe API fails
      logger.warn({
        subscriptionId,
        error,
        eventType: event.type,
      }, 'Failed to fetch subscription from Stripe, using webhook data as fallback');

      stripeSubscription = event.data.object;
    }

    const { status } = await saveStripeSubscription({ stripeSubscription, organizationId, config, subscriptionsRepository });

    logger.info({ subscriptionId, status, eventType: event.type }, 'Subscription synced from Stripe current state');

    return;
  }

  if (event.type === 'customer.subscription.deleted') {
    const subscriptionId = event.data.object.id;

    if (isNil(subscriptionId)) {
      return;
    }

    await subscriptionsRepository.updateSubscription({
      subscriptionId,
      status: 'canceled',
    });

    logger.info({ subscriptionId }, 'Subscription canceled');
  }
}

/** Keeps our copy of a Stripe subscription. A price that is not of a known plan is one agreed with an admin. */
export async function saveStripeSubscription({ stripeSubscription, organizationId, config, subscriptionsRepository }: {
  stripeSubscription: Stripe.Subscription;
  organizationId: string;
  config: Config;
  subscriptionsRepository: SubscriptionsRepository;
}) {
  const { id, customer, status } = stripeSubscription;
  const [item] = stripeSubscription.items.data;

  if (!item) {
    throw new Error(`Subscription ${id} has no items`);
  }

  const { organizationPlans } = getOrganizationPlansRecords({ config });
  const plan = Object.values(organizationPlans).find(({ monthlyPriceId, annualPriceId }) => [monthlyPriceId, annualPriceId].includes(item.price.id));

  await subscriptionsRepository.upsertSubscription({
    id,
    organizationId,
    planId: plan?.id ?? STANDARD_PLAN_ID,
    seatsCount: plan?.limits.maxOrganizationsMembersCount ?? item.quantity ?? 1,
    customerId: typeof customer === 'string' ? customer : customer.id,
    status,
    currentPeriodEnd: coerceStripeTimestampToDate(stripeSubscription.current_period_end),
    currentPeriodStart: coerceStripeTimestampToDate(stripeSubscription.current_period_start),
    cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
  });

  return { status };
}
