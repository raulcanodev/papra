import type { RouteDefinitionContext } from '../app/server.types';
import { createMiddleware } from 'hono/factory';
import { createOrganizationsRepository } from '../organizations/organizations.repository';
import { createLogger } from '../shared/logger/logger';
import { isNil } from '../shared/utils';
import { createSubscriptionsRepository } from '../subscriptions/subscriptions.repository';
import { createPaymentRequiredError } from './billing.errors';
import { isPathAllowedWithoutPayment, isStripeConfigured, shouldRefreshSubscription } from './billing.models';
import { createBillingRepository } from './billing.repository';
import { getOrganizationBillingState, syncOrganizationSubscriptions } from './billing.usecases';

const REFRESH_INTERVAL_MS = 60 * 60 * 1_000;

/** Closes the workspace of an organization that has to pay and has not: the web, the API, and the agents that use it. */
export function registerPaymentRequiredMiddleware({ app, db, config, subscriptionsServices }: RouteDefinitionContext) {
  const logger = createLogger({ namespace: 'billing' });
  const billingRepository = createBillingRepository({ db });
  const subscriptionsRepository = createSubscriptionsRepository({ db });
  const lastRefreshes = new Map<string, number>();

  app.use('/api/organizations/:organizationId/*', createMiddleware(async (context, next) => {
    const organizationId = context.req.param('organizationId') as string;

    if (isNil(context.get('userId')) || isPathAllowedWithoutPayment({ path: context.req.path, organizationId })) {
      return next();
    }

    const state = await getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository });
    let { status } = state;

    if (
      shouldRefreshSubscription({ subscription: state.subscription })
      && isStripeConfigured({ config })
      && Date.now() - (lastRefreshes.get(organizationId) ?? 0) > REFRESH_INTERVAL_MS
    ) {
      lastRefreshes.set(organizationId, Date.now());

      try {
        await syncOrganizationSubscriptions({ organizationId, config, organizationsRepository: createOrganizationsRepository({ db }), subscriptionsRepository, subscriptionsServices });
        ({ status } = await getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository }));
      } catch (error) {
        // Stripe being down must not close anyone's workspace
        logger.error({ error, organizationId }, 'Failed to refresh the subscription from Stripe');
      }
    }

    if (status === 'pending') {
      throw createPaymentRequiredError();
    }

    return next();
  }));
}
