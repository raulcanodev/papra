import type { RouteDefinitionContext } from '../app/server.types';
import { z } from 'zod';
import { createRoleMiddleware, requireAuthentication } from '../app/auth/auth.middleware';
import { getUser } from '../app/auth/auth.models';
import { organizationIdSchema } from '../organizations/organization.schemas.legacy';
import { createOrganizationNotFoundError } from '../organizations/organizations.errors';
import { createOrganizationsRepository } from '../organizations/organizations.repository';
import { ensureUserIsInOrganization, ensureUserIsOwnerOfOrganization } from '../organizations/organizations.usecases';
import { PERMISSIONS } from '../roles/roles.constants';
import { isDefined, isNil } from '../shared/utils';
import { legacyValidateJsonBody, legacyValidateParams } from '../shared/validation/validation.legacy';
import { createSubscriptionsRepository } from '../subscriptions/subscriptions.repository';
import { getStripeCustomerUrl, isStripeConfigured } from './billing.models';
import { createBillingRepository } from './billing.repository';
import { createBillingCheckout, getOrganizationBillingState, syncOrganizationSubscriptions, updateOrganizationBilling } from './billing.usecases';

const organizationParams = z.object({ organizationId: organizationIdSchema });

export function registerBillingRoutes({ app, db, config, subscriptionsServices }: RouteDefinitionContext) {
  const organizationsRepository = createOrganizationsRepository({ db });
  const subscriptionsRepository = createSubscriptionsRepository({ db });
  const billingRepository = createBillingRepository({ db });
  const dependencies = { config, billingRepository, organizationsRepository, subscriptionsRepository, subscriptionsServices };

  const getMemberBilling = async ({ organizationId, userId }: { organizationId: string; userId: string }) => {
    const [{ status, subscription }, { organizationOwner }] = await Promise.all([
      getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository }),
      organizationsRepository.getOrganizationOwner({ organizationId }),
    ]);

    return {
      status,
      isOwner: organizationOwner.id === userId,
      owner: { name: organizationOwner.name, email: organizationOwner.email },
      subscription: subscription
        ? { status: subscription.status, currentPeriodEnd: subscription.currentPeriodEnd, cancelAtPeriodEnd: subscription.cancelAtPeriodEnd }
        : null,
    };
  };

  app.get('/api/organizations/:organizationId/billing', requireAuthentication(), legacyValidateParams(organizationParams), async (context) => {
    const { userId } = getUser({ context });
    const { organizationId } = context.req.valid('param');
    await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository });

    return context.json({ billing: await getMemberBilling({ organizationId, userId }) });
  });

  // Right after paying: the subscription is read from Stripe instead of waiting for its webhook
  app.post('/api/organizations/:organizationId/billing/sync', requireAuthentication(), legacyValidateParams(organizationParams), async (context) => {
    const { userId } = getUser({ context });
    const { organizationId } = context.req.valid('param');
    await ensureUserIsOwnerOfOrganization({ userId, organizationId, organizationsRepository });

    if (isStripeConfigured({ config })) {
      await syncOrganizationSubscriptions({ organizationId, ...dependencies });
    }

    return context.json({ billing: await getMemberBilling({ organizationId, userId }) });
  });

  app.post(
    '/api/organizations/:organizationId/billing/checkout-session',
    requireAuthentication(),
    legacyValidateParams(organizationParams),
    legacyValidateJsonBody(z.object({ locale: z.enum(['es', 'en']).default('es') })),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const { locale } = context.req.valid('json');
      await ensureUserIsOwnerOfOrganization({ userId, organizationId, organizationsRepository });

      const { clientSecret } = await createBillingCheckout({ organizationId, locale, ...dependencies });

      return context.json({ clientSecret, publishableKey: config.subscriptions.stripePublishableKey ?? null });
    },
  );

  // What Stripe knows: what they pay, when the next charge is, and the invoices to download
  app.get('/api/organizations/:organizationId/billing/details', requireAuthentication(), legacyValidateParams(organizationParams), async (context) => {
    const { userId } = getUser({ context });
    const { organizationId } = context.req.valid('param');
    await ensureUserIsOwnerOfOrganization({ userId, organizationId, organizationsRepository });

    const [{ organization }, { subscription }] = await Promise.all([
      organizationsRepository.getOrganizationById({ organizationId }),
      subscriptionsRepository.getActiveOrganizationSubscription({ organizationId }),
    ]);

    if (isNil(organization?.customerId) || !isStripeConfigured({ config })) {
      return context.json({ price: null, nextPayment: null, invoices: [] });
    }

    const [{ price }, { nextPayment }, { invoices }] = await Promise.all([
      isDefined(subscription) ? subscriptionsServices.getSubscriptionPrice({ subscriptionId: subscription.id }) : { price: null },
      isDefined(subscription) && !subscription.cancelAtPeriodEnd ? subscriptionsServices.getNextPayment({ subscriptionId: subscription.id }) : { nextPayment: null },
      subscriptionsServices.listInvoices({ customerId: organization.customerId }),
    ]);

    return context.json({ price, nextPayment, invoices });
  });
}

export function registerAdminBillingRoutes({ app, db, config, subscriptionsServices }: RouteDefinitionContext) {
  const { requirePermissions } = createRoleMiddleware({ db });
  const authorize = requirePermissions({ requiredPermissions: [PERMISSIONS.MANAGE_BILLING] });
  const organizationsRepository = createOrganizationsRepository({ db });
  const subscriptionsRepository = createSubscriptionsRepository({ db });
  const billingRepository = createBillingRepository({ db });
  const dependencies = { config, billingRepository, subscriptionsRepository, subscriptionsServices };

  const getAdminBilling = async ({ organizationId }: { organizationId: string }) => {
    const { organization } = await organizationsRepository.getOrganizationById({ organizationId });

    if (!organization) {
      throw createOrganizationNotFoundError();
    }

    const { billing, status, subscription } = await getOrganizationBillingState({ organizationId, billingRepository, subscriptionsRepository });

    return {
      status,
      paymentRequiredAt: billing?.paymentRequiredAt ?? null,
      priceId: billing?.priceId ?? null,
      couponId: billing?.couponId ?? null,
      subscription: subscription ? { currentPeriodEnd: subscription.currentPeriodEnd, cancelAtPeriodEnd: subscription.cancelAtPeriodEnd } : null,
      stripeCustomerUrl: isDefined(organization.customerId) ? getStripeCustomerUrl({ config, customerId: organization.customerId }) : null,
    };
  };

  // The prices and discounts are created in Stripe, here they are only chosen
  app.get('/api/admin/billing/catalog', requireAuthentication(), authorize, async (context) => {
    if (!isStripeConfigured({ config })) {
      return context.json({ isConfigured: false, prices: [], coupons: [] });
    }

    const [{ prices }, { coupons }] = await Promise.all([subscriptionsServices.listPrices(), subscriptionsServices.listCoupons()]);

    return context.json({ isConfigured: true, prices, coupons });
  });

  app.get('/api/admin/organizations/:organizationId/billing', requireAuthentication(), authorize, legacyValidateParams(organizationParams), async (context) => {
    return context.json({ billing: await getAdminBilling({ organizationId: context.req.valid('param').organizationId }) });
  });

  app.put(
    '/api/admin/organizations/:organizationId/billing',
    requireAuthentication(),
    authorize,
    legacyValidateParams(organizationParams),
    legacyValidateJsonBody(z.object({
      isPaymentRequired: z.boolean(),
      priceId: z.string().min(1).nullable(),
      couponId: z.string().min(1).nullable(),
    })),
    async (context) => {
      const { organizationId } = context.req.valid('param');
      await getAdminBilling({ organizationId });
      await updateOrganizationBilling({ organizationId, ...context.req.valid('json'), ...dependencies });

      return context.json({ billing: await getAdminBilling({ organizationId }) });
    },
  );
}
