import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const organizationBillingMigration = {
  name: 'organization-billing',
  description: 'An admin decides when an organization starts paying, the price and the discount',
  up: async ({ db }) => {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS "organization_billing" (
        "organization_id" text PRIMARY KEY NOT NULL REFERENCES "organizations"("id") ON DELETE cascade ON UPDATE cascade,
        "created_at" timestamp (3) with time zone NOT NULL,
        "updated_at" timestamp (3) with time zone NOT NULL,
        "payment_required_at" timestamp (3) with time zone,
        "price_id" text,
        "coupon_id" text
      )
    `));
  },
  down: async ({ db }) => {
    await db.execute(sql.raw(`DROP TABLE IF EXISTS "organization_billing"`));
  },
} satisfies Migration;
