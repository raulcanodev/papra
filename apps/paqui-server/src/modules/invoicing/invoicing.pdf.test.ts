import PDFDocument from 'pdfkit';
import { describe, expect, test, vi } from 'vitest';
import { toBrandingSnapshot } from './invoicing.models';
import { getPaymentMethodLine, getProformaLabels, renderInvoicePdf } from './invoicing.pdf';

describe('invoice PDF', () => {
  test.each(['minimal', 'classic'])('renders all Spanish labels in %s even when the fiscal profile is English', async (templateId) => {
    const invoice = {
      number: 'INV-0001',
      issueDate: new Date('2026-10-13T00:00:00.000Z'),
      dueDate: new Date('2026-11-12T00:00:00.000Z'),
      currency: 'EUR',
      subtotalMinor: 100_000,
      taxMinor: 21_000,
      totalMinor: 121_000,
      withholdingRateBps: 0,
      withholdingMinor: 0,
      notes: 'Thank you',
      terms: 'Payment by bank transfer',
      templateId: 'minimal',
      verifactuQrUrl: 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=B12345678&numserie=INV-0001&fecha=13-10-2026&importe=1210.00',
      sellerSnapshot: JSON.stringify({ legalName: 'Paqui SL', taxId: 'B12345678', locale: 'es-ES' }),
      customerSnapshot: JSON.stringify({ name: 'Acme SA', email: 'billing@example.com' }),
      items: Array.from({ length: 35 }, (_, index) => ({ description: `Service ${index + 1}`, quantityMillis: 1_000, unitPriceMinor: 2_857, taxRateBps: 2_100, discountRateBps: 0 })),
    };
    const text = vi.spyOn(PDFDocument.prototype, 'text');
    try {
      await renderInvoicePdf({ ...invoice, templateId, locale: 'es', sellerSnapshot: JSON.stringify({ legalName: 'Empresa', locale: 'en' }), withholdingMinor: 15000, withholdingRateBps: 1500, salesRepresentativeSnapshot: JSON.stringify({ name: 'Ana' }), items: invoice.items.map(item => ({ ...item, discountRateBps: 1000 })) });
      const printed = text.mock.calls.map(call => call[0]).join('\n');
      for (const label of ['FACTURA', 'EMISOR', 'CLIENTE', 'Emisión', 'Vencimiento', 'DESCRIPCIÓN', 'CANT.', 'PRECIO', 'IVA', 'Descuento', 'Retención IRPF', 'Total a pagar', 'NOTAS', 'CONDICIONES', 'PAGO Y CONTACTO', 'Comercial']) {
        expect(printed).toContain(label);
      }
      for (const label of ['INVOICE', 'FROM', 'BILL TO', 'Issued', 'Due', 'DESCRIPTION', 'Discount', 'Amount due', 'NOTES', 'TERMS', 'PAYMENT & CONTACT']) {
        expect(printed).not.toContain(label);
      }
    } finally {
      text.mockRestore();
    }
  });

  test('renders a valid PDF and supports multiple line items', async () => {
    const invoice = {
      number: 'INV-0001',
      issueDate: new Date('2026-10-13T00:00:00.000Z'),
      dueDate: new Date('2026-11-12T00:00:00.000Z'),
      currency: 'EUR',
      subtotalMinor: 100_000,
      taxMinor: 21_000,
      totalMinor: 121_000,
      withholdingRateBps: 0,
      withholdingMinor: 0,
      notes: 'Thank you',
      terms: 'Payment by bank transfer',
      templateId: 'minimal',
      verifactuQrUrl: 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=B12345678&numserie=INV-0001&fecha=13-10-2026&importe=1210.00',
      sellerSnapshot: JSON.stringify({ legalName: 'Paqui SL', taxId: 'B12345678', locale: 'es-ES' }),
      customerSnapshot: JSON.stringify({ name: 'Acme SA', email: 'billing@example.com' }),
      items: Array.from({ length: 35 }, (_, index) => ({ description: `Service ${index + 1}`, quantityMillis: 1_000, unitPriceMinor: 2_857, taxRateBps: 2_100, discountRateBps: 0 })),
    };
    const pdf = await renderInvoicePdf(invoice);
    const repeatedPdf = await renderInvoicePdf(invoice);

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(2_000);
    expect(repeatedPdf.equals(pdf)).toBe(true);
  });

  test('a proforma renders without a number, in the language of the issuer', async () => {
    const pdf = await renderInvoicePdf({
      number: null,
      isProforma: true,
      issueDate: new Date('2026-10-13T00:00:00.000Z'),
      dueDate: null,
      currency: 'EUR',
      subtotalMinor: 10_000,
      taxMinor: 2_100,
      totalMinor: 12_100,
      withholdingRateBps: 0,
      withholdingMinor: 0,
      notes: null,
      terms: null,
      templateId: 'minimal',
      sellerSnapshot: JSON.stringify({ legalName: 'Paqui SL', taxId: 'B12345678', locale: 'es-ES' }),
      customerSnapshot: JSON.stringify({ name: 'Acme SA' }),
      items: [{ description: 'Service', quantityMillis: 1_000, unitPriceMinor: 10_000, taxRateBps: 2_100, discountRateBps: 0 }],
    });

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(getProformaLabels({ locale: 'es-ES' }).title).toBe('FACTURA PROFORMA');
    expect(getProformaLabels({ locale: 'es-ES' }).watermark).toBe('PROFORMA');
    expect(getProformaLabels({ locale: 'es-ES' }).netTotal).toBe('Total neto');
    expect(getProformaLabels({ locale: 'en' }).title).toBe('PROFORMA INVOICE');
  });

  test('an invoice without a due date renders too', async () => {
    const pdf = await renderInvoicePdf({
      number: 'INV-0002',
      issueDate: new Date('2026-10-13T00:00:00.000Z'),
      dueDate: null,
      currency: 'EUR',
      subtotalMinor: 10_000,
      taxMinor: 2_100,
      totalMinor: 12_100,
      withholdingRateBps: 0,
      withholdingMinor: 0,
      notes: null,
      terms: null,
      templateId: 'minimal',
      sellerSnapshot: JSON.stringify({ legalName: 'Paqui SL', taxId: 'B12345678', locale: 'es-ES' }),
      customerSnapshot: JSON.stringify({ name: 'Acme SA' }),
      items: [{ description: 'Service', quantityMillis: 1_000, unitPriceMinor: 10_000, taxRateBps: 2_100, discountRateBps: 0 }],
    });

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  test('keeps a short VERI*FACTU invoice with an IRPF withholding on one page', async () => {
    const pdf = await renderInvoicePdf({
      number: 'F-2026-0001',
      issueDate: new Date('2026-10-13T00:00:00.000Z'),
      dueDate: new Date('2026-11-12T00:00:00.000Z'),
      currency: 'EUR',
      subtotalMinor: 10_000,
      taxMinor: 2_100,
      totalMinor: 12_100,
      // A professional invoice: the withholding rows must still fit on the single page
      withholdingRateBps: 1_500,
      withholdingMinor: 1_500,
      notes: 'Gracias',
      terms: 'Transferencia',
      templateId: 'minimal',
      sellerSnapshot: JSON.stringify({ legalName: 'Jocrimar SL', taxId: 'B12345678', locale: 'es-ES' }),
      customerSnapshot: JSON.stringify({ name: 'Cliente SL', taxId: 'B87654321' }),
      salesRepresentativeSnapshot: JSON.stringify({ name: 'Raúl Cano', email: 'raul@jocrimar.es' }),
      brandingSnapshot: JSON.stringify({ accentColor: '#0f766e', footerText: 'Jocrimar SL · Yecla', paymentDetails: 'IBAN ES00 0000 0000 0000' }),
      verifactuQrUrl: 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=B12345678&numserie=F-2026-0001&fecha=13-10-2026&importe=121.00',
      items: [{ description: 'Consultoría', quantityMillis: 1_000, unitPriceMinor: 10_000, taxRateBps: 2_100, discountRateBps: 0 }],
    });

    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  test('keeps an invoice with the equivalence surcharge and a withholding on one page', async () => {
    const pdf = await renderInvoicePdf({
      number: 'F-2026-0002',
      issueDate: new Date('2026-10-13T00:00:00.000Z'),
      dueDate: new Date('2026-11-12T00:00:00.000Z'),
      currency: 'EUR',
      subtotalMinor: 15_000,
      taxMinor: 2_600,
      // One surcharge row per VAT rate: 5,2% of 100 € and 1,4% of 50 €
      equivalenceSurcharge: true,
      equivalenceSurchargeMinor: 590,
      totalMinor: 18_190,
      withholdingRateBps: 1_500,
      withholdingMinor: 2_250,
      notes: 'Gracias',
      terms: 'Transferencia',
      templateId: 'minimal',
      sellerSnapshot: JSON.stringify({ legalName: 'Jocrimar SL', taxId: 'B12345678', locale: 'es-ES' }),
      customerSnapshot: JSON.stringify({ name: 'Zapatería Lola', taxId: '12345678Z' }),
      items: [
        { description: 'Zapatos', quantityMillis: 1_000, unitPriceMinor: 10_000, taxRateBps: 2_100, discountRateBps: 0 },
        { description: 'Plantillas', quantityMillis: 1_000, unitPriceMinor: 5_000, taxRateBps: 1_000, discountRateBps: 0 },
      ],
    });

    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  test('the payment method is named in the language of the invoice, or as the user typed it', () => {
    expect(getPaymentMethodLine({ paymentMethod: 'promissory_note', locale: 'es-ES' })).toBe('Forma de pago: Pagaré');
    expect(getPaymentMethodLine({ paymentMethod: 'transfer', locale: 'en-GB' })).toBe('Payment method: Bank transfer');
    expect(getPaymentMethodLine({ paymentMethod: 'Confirming', locale: 'es' })).toBe('Forma de pago: Confirming');
    // Not a known way, even if every object has it
    expect(getPaymentMethodLine({ paymentMethod: 'toString', locale: 'es' })).toBe('Forma de pago: toString');

    for (const paymentMethod of [null, undefined, '', 'other']) {
      expect(getPaymentMethodLine({ paymentMethod, locale: 'es' })).toBe(null);
    }
  });

  test.each([
    { name: 'the design was never touched', brandingSnapshot: toBrandingSnapshot({ branding: null }), isPrinted: true },
    { name: 'the design shows it', brandingSnapshot: JSON.stringify({ paymentDetails: 'IBAN ES00', showPaymentMethod: true }), isPrinted: true },
    { name: 'the design hides it', brandingSnapshot: JSON.stringify({ paymentDetails: 'IBAN ES00', showPaymentMethod: false }), isPrinted: false },
    { name: 'it was issued before the choice existed', brandingSnapshot: JSON.stringify({ paymentDetails: 'IBAN ES00' }), isPrinted: false },
    { name: 'it was issued before the choice existed, without a design', brandingSnapshot: null, isPrinted: false },
  ])('the payment method is printed or not when $name', async ({ brandingSnapshot, isPrinted }) => {
    const text = vi.spyOn(PDFDocument.prototype, 'text');
    try {
      await renderInvoicePdf({
        number: 'INV-0001',
        issueDate: new Date('2026-12-31T00:00:00.000Z'),
        dueDate: null,
        paymentMethod: 'promissory_note',
        currency: 'EUR',
        subtotalMinor: 10_000,
        taxMinor: 2_100,
        totalMinor: 12_100,
        withholdingRateBps: 0,
        withholdingMinor: 0,
        notes: null,
        terms: null,
        templateId: 'minimal',
        locale: 'es',
        sellerSnapshot: null,
        customerSnapshot: null,
        brandingSnapshot,
        items: [{ description: 'Tomate', quantityMillis: 1_000, unitPriceMinor: 10_000, taxRateBps: 2_100, discountRateBps: 0 }],
      });
      expect(text.mock.calls.some(([value]) => String(value).includes('Forma de pago: Pagaré'))).toBe(isPrinted);
    } finally {
      text.mockRestore();
    }
  });
});
