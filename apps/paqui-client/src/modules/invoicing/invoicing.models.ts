import type { InvoiceItemInput } from './invoicing.types';

// Negative quantities deduct previously invoiced units; zero is still an incomplete line.
export function isInvoiceItemReady(item: Pick<InvoiceItemInput, 'description' | 'quantityMillis'>) {
  return Boolean(item.description.trim()) && Number.isInteger(item.quantityMillis) && item.quantityMillis !== 0 && Math.abs(item.quantityMillis) <= 1_000_000_000;
}

// Equivalence surcharge charged on top of each VAT rate to a retailer under that regime, same table as the server
const EQUIVALENCE_SURCHARGE_RATES_BPS: Record<number, number> = { 2_100: 520, 1_000: 140, 500: 62, 400: 50, 200: 26 };

export function getEquivalenceSurchargeRateBps({ taxRateBps }: { taxRateBps: number }) {
  return EQUIVALENCE_SURCHARGE_RATES_BPS[taxRateBps] ?? 0;
}

// What the customer actually pays the issuer: the total minus the IRPF withholding it pays to the tax agency instead
export function getInvoicePayableMinor({ totalMinor, withholdingMinor }: { totalMinor: number; withholdingMinor?: number }) {
  return totalMinor - (withholdingMinor ?? 0);
}
