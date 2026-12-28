import type { Database } from '../app/database/database.types';
import { and, desc, eq, gte, inArray, lt, notInArray, sql } from 'drizzle-orm';
import { contactsTable } from '../contacts/contacts.table';
import { paymentInstalmentsTable } from '../due-dates/due-dates.tables';
import { invoicesTable, invoicingProfilesTable } from '../invoicing/invoicing.tables';
import { NON_TAXABLE_PURCHASE_DOCUMENT_KINDS } from '../purchases/purchases.constants';
import { purchaseInvoicesTable } from '../purchases/purchases.tables';
import { getIsoDateRange } from '../shared/date';
import { buildRanking } from './dashboard.models';
import { BILLED_INVOICE_STATUSES, UNPAID_INVOICE_STATUSES } from './dashboard.repository';

const RANKING_LIMIT = 10;

export function createBusinessSummaryRepository({ db }: { db: Database }) {
  return {
    getBusinessSummary: async (args: { organizationId: string; from: string; to: string; contactId?: string }) => getBusinessSummary({ db, ...args }),
  };
}

// What was sold, collected and spent in a period, for the whole business or with a single contact.
// Sales and expenses count on their invoice date, collections on the day they were paid.
async function getBusinessSummary({ db, organizationId, from, to, contactId }: { db: Database; organizationId: string; from: string; to: string; contactId?: string }) {
  const period = getIsoDateRange({ from, to });
  const start = period.from!;
  const end = period.until!;

  const [profile] = await db.select({ currency: invoicingProfilesTable.currency }).from(invoicingProfilesTable).where(eq(invoicingProfilesTable.organizationId, organizationId)).limit(1);
  // Amounts in different currencies cannot be added up, the summary uses the organization invoicing currency
  const currency = profile?.currency ?? 'EUR';

  const sales = and(
    eq(invoicesTable.organizationId, organizationId),
    inArray(invoicesTable.status, BILLED_INVOICE_STATUSES),
    eq(invoicesTable.currency, currency),
    contactId === undefined ? undefined : eq(invoicesTable.customerId, contactId),
  );
  const salesInPeriod = and(sales, gte(invoicesTable.issueDate, start), lt(invoicesTable.issueDate, end));

  const purchasesInPeriod = and(
    eq(purchaseInvoicesTable.organizationId, organizationId),
    eq(purchaseInvoicesTable.currency, currency),
    notInArray(purchaseInvoicesTable.kind, NON_TAXABLE_PURCHASE_DOCUMENT_KINDS),
    gte(purchaseInvoicesTable.issueDate, start),
    lt(purchaseInvoicesTable.issueDate, end),
    contactId === undefined ? undefined : eq(purchaseInvoicesTable.supplierId, contactId),
  );

  const sum = (expression: ReturnType<typeof sql>) => sql<number>`coalesce(sum(${expression}), 0)::double precision`;
  const count = sql<number>`count(*)::int`;
  // What the customer pays: the withholding goes to the tax agency instead
  const payable = sql`${invoicesTable.totalMinor} - ${invoicesTable.withholdingMinor}`;
  const isUnpaid = inArray(invoicesTable.status, UNPAID_INVOICE_STATUSES);
  const salesBase = sum(sql`${invoicesTable.subtotalMinor}`);
  const purchasesBase = sum(sql`${purchaseInvoicesTable.subtotalMinor}`);

  const [[billed], [collectedInstalments], [collectedWithoutDueDate], [expenses], customers, suppliers, categories] = await Promise.all([
    db.select({
      count,
      baseMinor: salesBase,
      taxMinor: sum(sql`${invoicesTable.taxMinor}`),
      totalMinor: sum(sql`${invoicesTable.totalMinor}`),
      withholdingMinor: sum(sql`${invoicesTable.withholdingMinor}`),
      unpaidMinor: sql<number>`coalesce(sum(${payable}) filter (where ${isUnpaid}), 0)::double precision`,
      unpaidCount: sql<number>`(count(*) filter (where ${isUnpaid}))::int`,
    }).from(invoicesTable).where(salesInPeriod),

    db.select({ totalMinor: sum(sql`${paymentInstalmentsTable.amountMinor}`) })
      .from(paymentInstalmentsTable)
      .innerJoin(invoicesTable, eq(paymentInstalmentsTable.invoiceId, invoicesTable.id))
      .where(and(sales, eq(paymentInstalmentsTable.status, 'paid'), gte(paymentInstalmentsTable.paidAt, start), lt(paymentInstalmentsTable.paidAt, end))),

    // An invoice without due date has no instalments: it was paid at once
    db.select({ totalMinor: sum(payable) })
      .from(invoicesTable)
      .where(and(
        sales,
        eq(invoicesTable.status, 'paid'),
        gte(invoicesTable.paidAt, start),
        lt(invoicesTable.paidAt, end),
        sql`not exists (select 1 from ${paymentInstalmentsTable} where ${paymentInstalmentsTable.invoiceId} = ${invoicesTable.id})`,
      )),

    db.select({
      count,
      baseMinor: purchasesBase,
      taxMinor: sum(sql`${purchaseInvoicesTable.taxMinor}`),
      totalMinor: sum(sql`${purchaseInvoicesTable.totalMinor}`),
    }).from(purchaseInvoicesTable).where(purchasesInPeriod),

    db.select({ id: contactsTable.id, name: contactsTable.name, totalMinor: salesBase, count })
      .from(invoicesTable)
      .innerJoin(contactsTable, eq(invoicesTable.customerId, contactsTable.id))
      .where(salesInPeriod)
      .groupBy(contactsTable.id, contactsTable.name)
      .orderBy(desc(salesBase)),

    db.select({ id: contactsTable.id, name: contactsTable.name, totalMinor: purchasesBase, count })
      .from(purchaseInvoicesTable)
      .innerJoin(contactsTable, eq(purchaseInvoicesTable.supplierId, contactsTable.id))
      .where(purchasesInPeriod)
      .groupBy(contactsTable.id, contactsTable.name)
      .orderBy(desc(purchasesBase)),

    db.select({ category: purchaseInvoicesTable.category, baseMinor: purchasesBase, count })
      .from(purchaseInvoicesTable)
      .where(purchasesInPeriod)
      .groupBy(purchaseInvoicesTable.category)
      .orderBy(desc(purchasesBase)),
  ]);

  return {
    summary: {
      period: { from, to },
      contactId: contactId ?? null,
      currency,
      sales: {
        ...billed!,
        collectedMinor: collectedInstalments!.totalMinor + collectedWithoutDueDate!.totalMinor,
        topCustomers: buildRanking({ rows: customers, limit: RANKING_LIMIT }).entries,
      },
      expenses: {
        ...expenses!,
        byCategory: categories,
        topSuppliers: buildRanking({ rows: suppliers, limit: RANKING_LIMIT }).entries,
      },
      // Without VAT, before income or corporate tax
      profitMinor: billed!.baseMinor - expenses!.baseMinor,
    },
  };
}
