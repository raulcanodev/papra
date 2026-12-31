import type { Contact } from './contacts.types';
import type { useI18n } from '@/modules/i18n/i18n.provider';
import { getTermsDays } from '@/modules/due-dates/due-dates.models';

type PaymentConditions = Pick<Contact, 'paymentTermsDays'> & Partial<Pick<Contact, 'laterPaymentTermsDays' | 'paymentDays'>>;

/** The contact says when it pays: an agreed number of days, fixed days of the month, or both */
export function hasPaymentTerms({ paymentTermsDays, paymentDays = [] }: PaymentConditions) {
  return paymentTermsDays !== null || paymentDays.length > 0;
}

/** "30/60/90 días, los días 10 y 25", null without terms */
export function describePaymentTerms({ contact, t, locale }: { contact: PaymentConditions; t: ReturnType<typeof useI18n>['t']; locale: string }) {
  const { paymentDays = [] } = contact;
  const termsDays = getTermsDays(contact);
  const isOnTheSpot = termsDays.length === 1 && termsDays[0] === 0;
  const parts = [
    ...(termsDays.length === 0 ? [] : [isOnTheSpot ? t('contacts.payment-terms.on-the-spot') : t('contacts.payment-terms.days', { days: termsDays.join('/') })]),
    ...(paymentDays.length === 0 ? [] : [t('contacts.payment-terms.on-days', { count: paymentDays.length, days: new Intl.ListFormat(locale, { type: 'conjunction' }).format(paymentDays.map(String)) })]),
  ];

  return parts.length === 0 ? null : parts.join(', ');
}
