import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const invoicePaymentMethodChoiceMigration = {
  name: 'invoice-payment-method-choice',
  description: 'Whether the invoices of an organization print how they are paid',

  up: async ({ db }) => {
    await db.execute(sql.raw(`ALTER TABLE "invoicing_branding" ADD COLUMN IF NOT EXISTS "show_payment_method" boolean DEFAULT true NOT NULL`));
  },

  down: async ({ db }) => {
    await db.execute(sql.raw(`ALTER TABLE "invoicing_branding" DROP COLUMN IF EXISTS "show_payment_method"`));
  },
} satisfies Migration;
