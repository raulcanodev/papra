import type { BillingCoupon, BillingPrice } from './billing.models';
import { describe, expect, test } from 'vitest';
import { applyCoupon, formatPrice } from './billing.models';

const price: BillingPrice = { id: 'price_1', name: 'Paqui', amount: 4_000, currency: 'EUR', interval: 'month', intervalCount: 1 };
const coupon: BillingCoupon = { id: 'c', name: 'Amigos', percentOff: null, amountOff: null, currency: null, duration: 'forever', durationInMonths: null };
const t = (key: string, args?: Record<string, string | number>) => args ? `[${key} ${Object.values(args).join()}]` : `[${key}]`;

describe('billing models', () => {
  test('the discount lowers the price by an amount or a percentage', () => {
    expect(applyCoupon({ price })).to.eql(4_000);
    expect(applyCoupon({ price, coupon: { ...coupon, percentOff: 25 } })).to.eql(3_000);
    expect(applyCoupon({ price, coupon: { ...coupon, amountOff: 1_000, currency: 'EUR' } })).to.eql(3_000);
    expect(applyCoupon({ price, coupon: { ...coupon, amountOff: 9_000, currency: 'EUR' } })).to.eql(0);
    expect(applyCoupon({ price, coupon: { ...coupon, amountOff: 1_000, currency: 'USD' } })).to.eql(4_000);
  });

  test('the price says how often it is paid', () => {
    expect(formatPrice({ price, locale: 'en', t })).to.eql('€40.00 [billing.interval.month]');
    expect(formatPrice({ price: { ...price, intervalCount: 3 }, amount: 11_000, locale: 'en', t })).to.eql('€110.00 [billing.interval.several 3 months]');
  });
});
