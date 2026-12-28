import type { Database } from '../app/database/database.types';
import type { BillingStatus } from './billing.models';
import { injectArguments } from '@corentinth/chisels';
import { and, eq, inArray } from 'drizzle-orm';
import { organizationSubscriptionsTable } from '../subscriptions/subscriptions.tables';
import { getBillingStatus } from './billing.models';
import { organizationBillingTable } from './billing.tables';

export type BillingRepository = ReturnType<typeof createBillingRepository>;

export function createBillingRepository({ db }: { db: Database }) {
  return injectArguments({ getOrganizationBilling, saveOrganizationBilling, getBillingStatuses }, { db });
}

async function getOrganizationBilling({ db, organizationId }: { db: Database; organizationId: string }) {
  const [billing] = await db.select().from(organizationBillingTable).where(eq(organizationBillingTable.organizationId, organizationId));

  return { billing };
}

async function saveOrganizationBilling({ db, organizationId, ...values }: {
  db: Database;
  organizationId: string;
  paymentRequiredAt: Date | null;
  priceId: string | null;
  couponId: string | null;
}) {
  const [billing] = await db
    .insert(organizationBillingTable)
    .values({ organizationId, ...values })
    .onConflictDoUpdate({ target: organizationBillingTable.organizationId, set: { ...values, updatedAt: new Date() } })
    .returning();

  return { billing };
}

async function getBillingStatuses({ db, organizationIds }: { db: Database; organizationIds: string[] }) {
  if (organizationIds.length === 0) {
    return { billingStatuses: new Map<string, BillingStatus>() };
  }

  const [billings, subscriptions] = await Promise.all([
    db.select().from(organizationBillingTable).where(inArray(organizationBillingTable.organizationId, organizationIds)),
    db
      .select({ organizationId: organizationSubscriptionsTable.organizationId, status: organizationSubscriptionsTable.status })
      .from(organizationSubscriptionsTable)
      .where(and(
        inArray(organizationSubscriptionsTable.organizationId, organizationIds),
        inArray(organizationSubscriptionsTable.status, ['active', 'trialing', 'past_due']),
      )),
  ]);

  const paymentRequiredAts = new Map(billings.map(({ organizationId, paymentRequiredAt }) => [organizationId, paymentRequiredAt]));
  const subscriptionStatuses = new Map(subscriptions.map(({ organizationId, status }) => [organizationId, status]));

  return {
    billingStatuses: new Map(organizationIds.map(id => [id, getBillingStatus({
      paymentRequiredAt: paymentRequiredAts.get(id),
      subscriptionStatus: subscriptionStatuses.get(id),
    })])),
  };
}
