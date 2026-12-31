import { describe, expect, test } from 'vitest';
import { computeCollectionInstalments, computeInstalments, planInstalmentReminders, splitAmount } from './due-dates.models';

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe('due dates models', () => {
  test('an amount is split in equal parts, the cents left over on the last one', () => {
    expect(splitAmount({ totalMinor: 100_00, count: 3 })).to.eql([33_33, 33_33, 33_34]);
    expect(splitAmount({ totalMinor: 5, count: 0 })).to.eql([]);
  });

  test('printed dates and amounts are kept, the rest of the total is shared by the due dates without an amount', () => {
    const { instalments, source } = computeInstalments({
      issueDate: day('2026-10-01'),
      payableMinor: 1_000_00,
      printedDueDates: [
        { date: null, daysAfterIssue: 60, amountMinor: null },
        { date: day('2026-11-15'), daysAfterIssue: null, amountMinor: 400_00 },
        { date: null, daysAfterIssue: 90, amountMinor: null },
        { date: null, daysAfterIssue: null, amountMinor: 5 },
      ],
    });

    expect(source).to.eql('document');
    expect(instalments).to.eql([
      { dueDate: day('2026-11-15'), amountMinor: 400_00 },
      { dueDate: day('2026-11-30'), amountMinor: 300_00 },
      { dueDate: day('2026-12-30'), amountMinor: 300_00 },
    ]);
  });

  test('without printed terms: the due date, then the contact terms, else nothing', () => {
    expect(computeInstalments({ issueDate: day('2026-10-01'), payableMinor: 10, dueDate: day('2026-10-20'), contactTermsDays: [30] })).to.eql({ instalments: [{ dueDate: day('2026-10-20'), amountMinor: 10 }], source: 'document' });
    expect(computeInstalments({ issueDate: day('2026-10-01'), payableMinor: 10, contactTermsDays: [0] })).to.eql({ instalments: [{ dueDate: day('2026-10-01'), amountMinor: 10 }], source: 'contact_terms' });
    expect(computeInstalments({ issueDate: day('2026-10-01'), payableMinor: 10 })).to.eql({ instalments: [], source: 'none' });
  });

  describe('the due dates of an issued invoice under the terms of its customer', () => {
    const dueDates = (issueDate: string, terms: Parameters<typeof computeCollectionInstalments>[0]['terms']) => computeCollectionInstalments({ issueDate: day(issueDate), payableMinor: 1_000, terms })
      .map(({ dueDate }) => dueDate.toISOString().slice(0, 10));

    test('a customer with a payment day never pays before the agreed days have passed', () => {
      // 30 days are the 28th of January: the 15th of January would be too early
      expect(dueDates('2026-12-29', { paymentTermsDays: 30, paymentDays: [15] })).to.eql(['2027-02-15']);
      expect(dueDates('2026-10-17', { paymentTermsDays: 30, paymentDays: [15] })).to.eql(['2026-12-15']);
      // The agreed day is a payment day
      expect(dueDates('2026-09-15', { paymentTermsDays: 30, paymentDays: [15] })).to.eql(['2026-10-15']);
    });

    test('with several payment days the next one is taken, a day the month does not have is its last one', () => {
      expect(dueDates('2026-10-01', { paymentTermsDays: 30, paymentDays: [10, 25] })).to.eql(['2026-11-10']);
      expect(dueDates('2026-10-12', { paymentTermsDays: 30, paymentDays: [10, 25] })).to.eql(['2026-11-25']);
      expect(dueDates('2026-10-05', { paymentTermsDays: 30, laterPaymentTermsDays: [60], paymentDays: [10, 20] })).to.eql(['2026-11-10', '2026-12-10']);
      expect(dueDates('2028-01-20', { paymentTermsDays: 30, paymentDays: [30, 31] })).to.eql(['2028-02-29']);
    });

    test('a due date on a weekend goes to the next monday, also when it is a payment day', () => {
      expect(dueDates('2026-10-01', { paymentTermsDays: 30 })).to.eql(['2026-11-02']);
      expect(dueDates('2026-10-02', { paymentTermsDays: 30 })).to.eql(['2026-11-02']);
      expect(dueDates('2026-10-05', { paymentTermsDays: 30, paymentDays: [15] })).to.eql(['2026-11-16']);
      expect(dueDates('2026-10-03', { paymentTermsDays: 0 })).to.eql(['2026-10-03']);
    });

    test('two parts never share a payment day', () => {
      // 60 and 90 days are the 16th of December and the 15th of January, both paid on the 15th of January
      expect(dueDates('2026-10-17', { paymentTermsDays: 30, laterPaymentTermsDays: [60, 90], paymentDays: [15] })).to.eql(['2026-12-15', '2027-01-15', '2027-02-15']);
    });

    test('30/60/90 are three due dates in equal parts, and one when there is nothing to split', () => {
      const terms = { paymentTermsDays: 30, laterPaymentTermsDays: [60, 90], paymentDays: [15] };

      expect(computeCollectionInstalments({ issueDate: day('2026-12-29'), payableMinor: 1_000, terms })).to.eql([
        { dueDate: day('2027-02-15'), amountMinor: 333 },
        { dueDate: day('2027-03-15'), amountMinor: 333 },
        { dueDate: day('2027-04-15'), amountMinor: 334 },
      ]);
      expect(computeCollectionInstalments({ issueDate: day('2026-12-29'), payableMinor: 0, terms })).to.eql([{ dueDate: day('2027-02-15'), amountMinor: 0 }]);
      expect(dueDates('2026-12-29', { paymentTermsDays: null })).to.eql([]);
      expect(dueDates('2026-12-29', { paymentTermsDays: null, paymentDays: [15] })).to.eql(['2027-01-15']);
    });
  });

  test('a supplier paid in parts gives one due date per term', () => {
    expect(computeInstalments({ issueDate: day('2026-10-01'), payableMinor: 101, contactTermsDays: [30, 60] })).to.eql({
      instalments: [{ dueDate: day('2026-10-31'), amountMinor: 50 }, { dueDate: day('2026-11-30'), amountMinor: 51 }],
      source: 'contact_terms',
    });
  });

  test('reminders: before and on the day while still ahead, overdue the day after, a returned charge overdue at once, nothing once paid', () => {
    const instalment = { id: 'pins_1', direction: 'receivable' as const, dueDate: day('2026-10-20'), status: 'pending' as const, returnedAt: null };
    const plan = (overrides: Partial<typeof instalment> | { status: 'paid' | 'returned'; returnedAt?: Date }, now: string) => planInstalmentReminders({ instalment: { ...instalment, ...overrides }, daysBefore: 3, now: new Date(now) })
      .map(({ key, type, targetDate }) => `${key.split(':').at(-1)} ${type} ${targetDate.toISOString().slice(0, 10)}`);

    expect(plan({}, '2026-10-10T10:00:00.000Z')).to.eql(['before collection_due 2026-10-17', 'due collection_due 2026-10-20', 'overdue collection_overdue 2026-10-21']);
    expect(plan({}, '2026-10-19T10:00:00.000Z')).to.eql(['due collection_due 2026-10-20', 'overdue collection_overdue 2026-10-21']);
    expect(plan({}, '2026-10-25T10:00:00.000Z')).to.eql(['overdue collection_overdue 2026-10-21']);
    expect(plan({ status: 'paid' }, '2026-10-10T10:00:00.000Z')).to.eql([]);
    expect(plan({ status: 'returned', returnedAt: new Date('2026-10-22T15:00:00.000Z') }, '2026-10-23T10:00:00.000Z')).to.eql(['returned collection_overdue 2026-10-22']);
  });
});
