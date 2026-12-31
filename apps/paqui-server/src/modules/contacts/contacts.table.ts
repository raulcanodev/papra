import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { organizationsTable } from '../organizations/organizations.table';
import { ENTITY_ICON_COLORS } from '../shared/appearance/appearance.constants';
import { createPrimaryKeyField, createTimestampColumns } from '../shared/db/columns.helpers';
import { CONTACT_ID_PREFIX, CONTACT_KINDS } from './contacts.constants';

// The organization address book: one row per person or company, whatever the roles it plays.
// Former customers kept their `cus_` ids and former sales representatives their `rep_` ids when merged in here.
export const contactsTable = pgTable('contacts', {
  ...createPrimaryKeyField({ prefix: CONTACT_ID_PREFIX }),
  ...createTimestampColumns(),
  organizationId: text('organization_id').notNull().references(() => organizationsTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  kind: text('kind', { enum: CONTACT_KINDS }).notNull().default('company'),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  taxId: text('tax_id'),
  addressLine1: text('address_line_1'),
  addressLine2: text('address_line_2'),
  postalCode: text('postal_code'),
  city: text('city'),
  region: text('region'),
  country: text('country'),
  // IBAN or any other account number the transfers to or from the contact go through
  bankAccount: text('bank_account'),
  currency: text('currency').notNull().default('EUR'),
  paymentTermsDays: integer('payment_terms_days'),
  // Paid in several parts: the due dates after the first one, so 30/60/90 is 30 above and [60, 90] here
  laterPaymentTermsDays: jsonb('later_payment_terms_days').notNull().$type<number[]>().default([]),
  // The days of the month the contact pays on: a due date waits for the next one. Empty when it pays any day
  paymentDays: jsonb('payment_days').notNull().$type<number[]>().default([]),
  paymentMethod: text('payment_method'),
  notes: text('notes'),
  icon: text('icon'),
  iconColor: text('icon_color', { enum: ENTITY_ICON_COLORS }),
  isCustomer: boolean('is_customer').notNull().default(false),
  isSupplier: boolean('is_supplier').notNull().default(false),
  isSalesRepresentative: boolean('is_sales_representative').notNull().default(false),
  // A retailer under the equivalence surcharge: its invoices carry the surcharge on top of the VAT
  equivalenceSurcharge: boolean('equivalence_surcharge').notNull().default(false),
  archivedAt: timestamp('archived_at', { mode: 'date', withTimezone: true, precision: 3 }),
}, table => [
  index('contacts_organization_id_index').on(table.organizationId),
  // Duplicate detection when creating or importing contacts goes through the tax id
  index('contacts_organization_id_tax_id_index').on(table.organizationId, table.taxId),
  check('contacts_kind_check', sql`${table.kind} IN ('company', 'person')`),
]);
