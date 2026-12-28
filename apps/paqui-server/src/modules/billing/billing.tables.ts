import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { organizationsTable } from '../organizations/organizations.table';
import { createTimestampColumns } from '../shared/db/columns.helpers';

// What an admin agreed with an organization. No row: it uses Paqui for free.
export const organizationBillingTable = pgTable('organization_billing', {
  organizationId: text('organization_id').primaryKey().references(() => organizationsTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  ...createTimestampColumns(),

  // Since when it has to pay to keep using Paqui, null while it is free
  paymentRequiredAt: timestamp('payment_required_at', { mode: 'date', withTimezone: true, precision: 3 }),
  // The Stripe price it subscribes to, and the Stripe coupon that lowers it
  priceId: text('price_id'),
  couponId: text('coupon_id'),
});
