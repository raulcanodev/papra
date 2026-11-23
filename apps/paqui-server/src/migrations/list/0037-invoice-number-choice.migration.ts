import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const invoiceNumberChoiceMigration = {
  name: 'invoice-number-choice',
  description: 'Keep the chosen draft number and whether to continue its series from there',
  up: async ({ db }) => {
    await db.execute(sql`ALTER TABLE invoices ADD COLUMN requested_number integer, ADD COLUMN restart_numbering boolean NOT NULL DEFAULT false`);
  },
  down: async ({ db }) => {
    await db.execute(sql`ALTER TABLE invoices DROP COLUMN requested_number, DROP COLUMN restart_numbering`);
  },
} satisfies Migration;
