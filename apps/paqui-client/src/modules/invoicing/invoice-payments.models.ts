import type { InstalmentInput, InstalmentStatus, PaymentMethod } from '../due-dates/due-dates.types';

export type InvoicePaymentRow = { dueDate: string; amountMinor: number; status: InstalmentStatus; paidAt?: string | null; paymentMethod?: PaymentMethod | null };

export const toInvoicePaymentRows = (rows: InstalmentInput[] = []): InvoicePaymentRow[] => rows.map(row => ({ ...row, dueDate: row.dueDate.toISOString().slice(0, 10), paidAt: row.paidAt?.toISOString().slice(0, 10), status: row.status ?? 'pending' }));
export const fromInvoicePaymentRows = (rows: InvoicePaymentRow[]): InstalmentInput[] => rows.map(row => ({ ...row, dueDate: new Date(`${row.dueDate}T00:00:00.000Z`), paidAt: row.status === 'paid' ? new Date(`${row.paidAt || row.dueDate}T00:00:00.000Z`) : null }));

export function getPaymentSummary(rows: Pick<InvoicePaymentRow, 'amountMinor' | 'status'>[], payableMinor: number) {
  const receivedMinor = rows.reduce((sum, row) => sum + (row.status === 'paid' ? row.amountMinor : 0), 0);
  const scheduledMinor = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  return { receivedMinor, outstandingMinor: payableMinor - receivedMinor, unassignedMinor: payableMinor - scheduledMinor };
}

export function isInvoicePaymentScheduleValid(rows: InvoicePaymentRow[], payableMinor: number) {
  return rows.length === 0 || (rows.length <= 24 && getPaymentSummary(rows, payableMinor).unassignedMinor === 0 && rows.every(row => Number.isInteger(row.amountMinor) && row.amountMinor > 0 && row.amountMinor <= 1_000_000_000 && /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate) && Number.isFinite(Date.parse(row.dueDate))));
}

// With one pending payment, changing a receipt adjusts the remaining balance automatically.
export function updateInvoicePayment(rows: InvoicePaymentRow[], index: number, changes: Partial<InvoicePaymentRow>, payableMinor: number) {
  const next = rows.map((row, i) => i === index ? { ...row, ...changes } : row);
  const pending = next.map((row, i) => ({ row, i })).filter(({ row }) => row.status !== 'paid');
  if (next[index]?.status === 'paid' && pending.length === 1 && changes.amountMinor !== undefined) {
    const remainder = pending[0]!;
    next[remainder.i] = { ...remainder.row, amountMinor: Math.max(0, payableMinor - next.reduce((sum, row, i) => sum + (i === remainder.i ? 0 : row.amountMinor), 0)) };
  }
  return next;
}
