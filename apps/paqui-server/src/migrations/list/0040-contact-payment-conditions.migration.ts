import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const contactPaymentConditionsMigration = {
  name: 'contact-payment-conditions',
  description: 'How each contact pays: in several parts (30/60/90), on fixed days of the month and with its usual method',

  up: async ({ db }) => {
    await db.transaction(async (tx) => {
      for (const statement of [
        `ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "later_payment_terms_days" jsonb DEFAULT '[]'::jsonb NOT NULL`,
        `ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "payment_days" jsonb DEFAULT '[]'::jsonb NOT NULL`,
        `ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "payment_method" text`,
      ]) {
        await tx.execute(sql.raw(statement));
      }
    });
  },

  down: async ({ db }) => {
    await db.transaction(async (tx) => {
      for (const column of ['later_payment_terms_days', 'payment_days', 'payment_method']) {
        await tx.execute(sql.raw(`ALTER TABLE "contacts" DROP COLUMN IF EXISTS "${column}"`));
      }
    });
  },
} satisfies Migration;
