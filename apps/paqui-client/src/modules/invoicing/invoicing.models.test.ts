import { describe, expect, test } from 'vitest';
import { getLineNetMinor, getLineTaxMinor } from './components/invoice-preview';
import { isInvoiceItemReady } from './invoicing.models';

describe('invoice advance quantities', () => {
  test('allows 20 sofas and minus 6 sofas and subtracts their amounts and VAT', () => {
    const items = [20_000, -6_000].map(quantityMillis => ({ description: 'Sofá', quantityMillis, unitPriceMinor: 100_000, taxRateBps: 2_100, discountRateBps: 0 }));
    expect(items.every(isInvoiceItemReady)).toBe(true);
    expect(items.reduce((sum, item) => sum + getLineNetMinor(item), 0)).toBe(1_400_000);
    expect(items.reduce((sum, item) => sum + getLineTaxMinor(item), 0)).toBe(294_000);
  });

  test.each([0, Number.NaN, Number.POSITIVE_INFINITY, 0.5, 1_000_000_001, -1_000_000_001])('rejects invalid quantity %s', (quantityMillis) => {
    expect(isInvoiceItemReady({ description: 'Sofá', quantityMillis })).toBe(false);
  });

  test('still requires a description for the advance line', () => {
    expect(isInvoiceItemReady({ description: ' ', quantityMillis: -6_000 })).toBe(false);
  });
});
