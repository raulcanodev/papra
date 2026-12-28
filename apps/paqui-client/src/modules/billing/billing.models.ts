import type { TranslationKeys } from '@/modules/i18n/locales.types';

export type BillingInterval = 'day' | 'week' | 'month' | 'year';

export type BillingPrice = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  interval: BillingInterval;
  intervalCount: number;
};

export type BillingCoupon = {
  id: string;
  name: string;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  duration: 'forever' | 'once' | 'repeating';
  durationInMonths: number | null;
};

type Translate = (key: TranslationKeys, args?: Record<string, string | number>) => string;

export function formatMoney({ amount, currency, locale }: { amount: number; currency: string; locale: string }) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount / 100);
}

/** What is left to pay with the discount. One in another currency does not apply. */
export function applyCoupon({ price, coupon }: { price: BillingPrice; coupon?: BillingCoupon }) {
  if (coupon?.percentOff != null) {
    return Math.round(price.amount * (1 - coupon.percentOff / 100));
  }

  if (coupon?.amountOff != null && coupon.currency === price.currency) {
    return Math.max(0, price.amount - coupon.amountOff);
  }

  return price.amount;
}

const INTERVAL_KEYS: Record<BillingInterval, TranslationKeys> = {
  day: 'billing.interval.day',
  week: 'billing.interval.week',
  month: 'billing.interval.month',
  year: 'billing.interval.year',
};

/** "40,00 € al mes", or "110,00 € cada 3 meses". */
export function formatPrice({ price, amount = price.amount, locale, t }: { price: BillingPrice; amount?: number; locale: string; t: Translate }) {
  const money = formatMoney({ amount, currency: price.currency, locale });
  const period = price.intervalCount === 1
    ? t(INTERVAL_KEYS[price.interval])
    : t('billing.interval.several', { period: new Intl.NumberFormat(locale, { style: 'unit', unit: price.interval, unitDisplay: 'long' }).format(price.intervalCount) });

  return `${money} ${period}`;
}
