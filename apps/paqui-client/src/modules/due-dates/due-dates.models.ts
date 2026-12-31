import type { DueDateBucket, InstalmentInput, InstalmentStatus } from './due-dates.types';

const DAY_MS = 86_400_000;

// Due dates are days at midnight UTC, like on the server
const toUtcDay = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
const toLocalDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

export function addDays(date: Date, days: number) {
  return new Date(toUtcDay(date) + days * DAY_MS);
}

/** Days from today (local) to the due date: negative when late */
export function getDaysUntil({ dueDate, now = new Date() }: { dueDate: Date; now?: Date }) {
  return Math.round((toUtcDay(dueDate) - toLocalDay(now)) / DAY_MS);
}

// A returned charge is owed now, whatever its date
export function getDueDateBucket({ dueDate, status, now = new Date() }: { dueDate: Date; status: InstalmentStatus; now?: Date }): DueDateBucket {
  const days = getDaysUntil({ dueDate, now });

  if (status === 'returned' || days < 0) {
    return 'overdue';
  }

  return days <= 30 ? 'next_30' : days <= 60 ? 'days_31_60' : days <= 90 ? 'days_61_90' : 'later';
}

/** What is still owed, added up per period: the paid due dates are left out */
export function summarizeDueDates({ instalments, now = new Date() }: { instalments: { dueDate: Date; status: InstalmentStatus; amountMinor: number }[]; now?: Date }) {
  const summary: Record<DueDateBucket, { count: number; amountMinor: number }> = {
    overdue: { count: 0, amountMinor: 0 },
    next_30: { count: 0, amountMinor: 0 },
    days_31_60: { count: 0, amountMinor: 0 },
    days_61_90: { count: 0, amountMinor: 0 },
    later: { count: 0, amountMinor: 0 },
  };

  for (const instalment of instalments) {
    if (instalment.status === 'paid') {
      continue;
    }

    const bucket = summary[getDueDateBucket({ ...instalment, now })];
    bucket.count += 1;
    bucket.amountMinor += instalment.amountMinor;
  }

  return summary;
}

/** "30/60/90", "30, 60 y 90", "a 30 días": the numbers of days after the issue date */
export function parseTermsDays(value: string) {
  return [...value.matchAll(/\d{1,3}/g)].map(([days]) => Number(days)).filter(days => days <= 365);
}

export function splitAmount({ totalMinor, count }: { totalMinor: number; count: number }) {
  if (count <= 0) {
    return [];
  }

  const part = Math.floor(totalMinor / count);

  return Array.from({ length: count }, (_, index) => (index === count - 1 ? totalMinor - part * (count - 1) : part));
}

/** How a contact pays: the first due date, the later ones when it pays in parts (30/60/90) and its payment days */
export type PaymentTerms = { paymentTermsDays: number | null; laterPaymentTermsDays?: number[]; paymentDays?: number[] };

/** The days after the issue date of each due date, none when the contact has no terms */
export function getTermsDays({ paymentTermsDays, laterPaymentTermsDays = [] }: PaymentTerms) {
  return paymentTermsDays === null ? [] : [...new Set([paymentTermsDays, ...laterPaymentTermsDays])].toSorted((a, b) => a - b);
}

// One part per term, the total in equal parts. Nothing to split (an empty draft, a refund): only the first one
function splitByTerms({ termsDays, payableMinor }: { termsDays: number[]; payableMinor: number }) {
  const days = payableMinor < termsDays.length ? termsDays.slice(0, 1) : termsDays;
  const amounts = splitAmount({ totalMinor: payableMinor, count: days.length });

  return days.map((termDays, index) => ({ termDays, amountMinor: amounts[index]! }));
}

/** One due date per term, the total split in equal parts, the cents left over on the last one */
export function buildInstalmentsFromTerms({ issueDate, payableMinor, days }: { issueDate: Date; payableMinor: number; days: number[] }): InstalmentInput[] {
  const amounts = splitAmount({ totalMinor: payableMinor, count: days.length });

  return days.toSorted((a, b) => a - b).map((termDays, index) => ({ dueDate: addDays(issueDate, termDays), amountMinor: amounts[index]! }));
}

// The first payment day on or after a date, that date when the contact pays any day. A day the month does not have
// (the 31st, the 30th of February) is its last one
function getNextPaymentDay({ date, paymentDays }: { date: Date; paymentDays: number[] }) {
  const inMonth = (offset: number) => {
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset + 1, 0)).getUTCDate();
    return paymentDays.map(day => Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, Math.min(day, lastDay)));
  };
  const candidates = [...inMonth(0), ...inMonth(1)].filter(time => time >= date.getTime());

  return candidates.length === 0 ? date : new Date(Math.min(...candidates));
}

function moveWeekendToMonday(date: Date) {
  const weekday = date.getUTCDay();

  return addDays(date, weekday === 6 ? 2 : weekday === 0 ? 1 : 0);
}

/**
 * The due dates of an issued invoice under the terms of its customer, the same rule as on the server: the amount in
 * equal parts, each one never before the agreed days have passed, on the next payment day of the customer (two parts
 * never share one) and not on a weekend. Paid on the spot stays on the issue date.
 */
export function computeCollectionInstalments({ issueDate, payableMinor, terms }: { issueDate: Date; payableMinor: number; terms: PaymentTerms }): { dueDate: Date; amountMinor: number }[] {
  const { paymentDays = [] } = terms;
  let earliestDate = addDays(issueDate, 0);

  // Only payment days, without a number of days agreed: the next one
  const termsDays = terms.paymentTermsDays === null && paymentDays.length > 0 ? [0] : getTermsDays(terms);

  return splitByTerms({ termsDays, payableMinor }).map(({ termDays, amountMinor }) => {
    const agreedDate = addDays(issueDate, termDays);

    if (termDays === 0 && paymentDays.length === 0) {
      return { dueDate: agreedDate, amountMinor };
    }

    const paymentDate = getNextPaymentDay({ date: agreedDate > earliestDate ? agreedDate : earliestDate, paymentDays });
    earliestDate = addDays(paymentDate, 1);

    return { dueDate: moveWeekendToMonday(paymentDate), amountMinor };
  });
}

/** "15", "10 y 25", "29, 30, 31": the days of the month, each once */
export function parsePaymentDays(value: string) {
  return [...new Set([...value.matchAll(/\d+/g)].map(([day]) => Number(day)).filter(day => day >= 1 && day <= 31))].toSorted((a, b) => a - b);
}
