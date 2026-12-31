import { describe, expect, test } from 'vitest';
import { fromInvoicePaymentRows, getPaymentSummary, isInvoicePaymentScheduleValid, toInvoicePaymentRows, updateInvoicePayment } from './invoice-payments.models';

const rows = [{ status: 'paid' as const, amountMinor: 390_000, dueDate: '2026-12-10', paidAt: '2026-12-09' }, { status: 'pending' as const, amountMinor: 610_000, dueDate: '2027-01-10' }];
describe('invoice payments', () => {
  test('keeps the full payable amount and only subtracts receipts from the balance', () => {
    expect(getPaymentSummary(rows, 1_000_000)).toEqual({ receivedMinor: 390_000, outstandingMinor: 610_000, unassignedMinor: 0 });
    expect(isInvoicePaymentScheduleValid(rows, 1_000_000)).toBe(true);
    expect(isInvoicePaymentScheduleValid(rows, 999_999)).toBe(false);
  });
  test('changing a receipt adjusts the single pending payment', () => {
    const next = updateInvoicePayment(rows, 0, { amountMinor: 400_000 }, 1_000_000);
    expect(next[1]?.amountMinor).toBe(600_000);
    expect(isInvoicePaymentScheduleValid(next, 1_000_000)).toBe(true);
  });
  test('preserves actual receipt dates through save and reopen', () => {
    expect(toInvoicePaymentRows(fromInvoicePaymentRows(rows))).toEqual(rows.map(row => ({ ...row, paidAt: row.status === 'paid' ? row.paidAt : undefined })));
  });
  test('rejects overpayment, zero, negative and missing dates', () => {
    expect(isInvoicePaymentScheduleValid(updateInvoicePayment(rows, 0, { amountMinor: 1_100_000 }, 1_000_000), 1_000_000)).toBe(false);
    for (const changes of [{ amountMinor: 0 }, { amountMinor: -1 }, { dueDate: '' }]) {
      expect(isInvoicePaymentScheduleValid(updateInvoicePayment(rows, 0, changes, 1_000_000), 1_000_000)).toBe(false);
    }
  });
  test('allows unscheduled invoices and fully collected invoices', () => {
    expect(isInvoicePaymentScheduleValid([], 1_000_000)).toBe(true);
    expect(isInvoicePaymentScheduleValid([rows[0]!], 390_000)).toBe(true);
  });
});
