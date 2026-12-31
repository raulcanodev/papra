import type { PAYMENT_METHODS } from '../due-dates/due-dates.constants';
import type { InvoiceTemplateId } from './invoicing.constants';
import type { InvoiceDraftInput } from './invoicing.models';
import { Buffer } from 'node:buffer';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { getEquivalenceSurchargeRateBps, getInvoicePayableMinor, getLineAmounts, getLineEquivalenceSurchargeMinor } from './invoicing.models';

type PartySnapshot = {
  legalName?: string;
  name?: string;
  taxId?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  locale?: string;
};

type BrandingSnapshot = { accentColor?: string; footerText?: string | null; paymentDetails?: string | null; showPaymentMethod?: boolean };

export type PdfInvoice = {
  instalments?: InvoiceDraftInput['instalments'];
  locale?: string;
  number: string | null;
  issueDate: Date;
  dueDate: Date | null;
  /** A code of PAYMENT_METHODS or the words of the user, printed if the design says so */
  paymentMethod?: string | null;
  currency: string;
  subtotalMinor: number;
  taxMinor: number;
  equivalenceSurcharge?: boolean;
  equivalenceSurchargeMinor?: number;
  totalMinor: number;
  withholdingRateBps: number;
  withholdingMinor: number;
  notes: string | null;
  terms: string | null;
  templateId: string;
  verifactuQrUrl?: string | null;
  /** Printed big across every page of a preview, so it is never taken for the real invoice */
  watermark?: string | null;
  /** Titled as a proforma, without a number and saying it has no tax value */
  isProforma?: boolean;
  sellerSnapshot: string | null;
  customerSnapshot: string | null;
  salesRepresentativeSnapshot?: string | null;
  brandingSnapshot?: string | null;
  items: Array<{
    description: string;
    quantityMillis: number;
    unitPriceMinor: number;
    taxRateBps: number;
    discountRateBps: number;
    discountMinor?: number;
  }>;
};

const PAGE = { width: 595.28, height: 841.89, margin: 48 };

// What marks a proforma, in the language of the issuer
export function getProformaLabels({ locale }: { locale: string | null | undefined }) {
  return (locale ?? '').toLowerCase().startsWith('es')
    ? { title: 'FACTURA PROFORMA', legend: 'Documento sin validez fiscal. No es una factura.', watermark: 'PROFORMA', netTotal: 'Total neto' }
    : { title: 'PROFORMA INVOICE', legend: 'This document has no tax value. It is not an invoice.', watermark: 'PROFORMA', netTotal: 'Net total' };
}

export function getInvoiceLabels(locale: string) {
  return locale.toLowerCase().startsWith('es')
    ? { title: 'FACTURA', invoice: 'Factura', draft: 'BORRADOR', issued: 'Emisión', due: 'Vencimiento', from: 'EMISOR', billTo: 'CLIENTE', description: 'DESCRIPCIÓN', quantity: 'CANT.', price: 'PRECIO', taxHeader: 'IVA', discount: 'Descuento', tax: 'IVA', surcharge: 'Rec. equivalencia', withholding: 'Retención IRPF', amountDue: 'Total a pagar', notes: 'NOTAS', terms: 'CONDICIONES', representative: 'Comercial', payment: 'PAGO Y CONTACTO' }
    : { title: 'INVOICE', invoice: 'Invoice', draft: 'DRAFT', issued: 'Issued', due: 'Due', from: 'FROM', billTo: 'BILL TO', description: 'DESCRIPTION', quantity: 'QTY', price: 'PRICE', taxHeader: 'TAX', discount: 'Discount', tax: 'Tax', surcharge: 'Equivalence surcharge', withholding: 'IRPF withholding', amountDue: 'Amount due', notes: 'NOTES', terms: 'TERMS', representative: 'Sales representative', payment: 'PAYMENT & CONTACT' };
}

// "other" says nothing to the customer, so it is not printed
const PAYMENT_METHOD_LABELS: Record<Exclude<typeof PAYMENT_METHODS[number], 'other'>, { es: string; en: string }> = {
  transfer: { es: 'Transferencia', en: 'Bank transfer' },
  direct_debit: { es: 'Domiciliación / giro', en: 'Direct debit' },
  promissory_note: { es: 'Pagaré', en: 'Promissory note' },
  card: { es: 'Tarjeta', en: 'Card' },
  cash: { es: 'Efectivo', en: 'Cash' },
};

// How the invoice is paid, in its language: the name of a known way, or what the user typed
export function getPaymentMethodLine({ paymentMethod, locale }: { paymentMethod: string | null | undefined; locale: string }) {
  if (paymentMethod === null || paymentMethod === undefined || paymentMethod === '' || paymentMethod === 'other') {
    return null;
  }

  const language = locale.toLowerCase().startsWith('es') ? 'es' : 'en';
  const label = Object.hasOwn(PAYMENT_METHOD_LABELS, paymentMethod)
    ? PAYMENT_METHOD_LABELS[paymentMethod as keyof typeof PAYMENT_METHOD_LABELS][language]
    : paymentMethod;

  return `${language === 'es' ? 'Forma de pago' : 'Payment method'}: ${label}`;
}

export async function renderInvoicePdf(invoice: PdfInvoice): Promise<Buffer> {
  const seller = parseSnapshot(invoice.sellerSnapshot);
  const customer = parseSnapshot(invoice.customerSnapshot);
  const representative = parseSnapshot(invoice.salesRepresentativeSnapshot ?? null);
  const branding = parseBrandingSnapshot(invoice.brandingSnapshot ?? null);
  const templateId: InvoiceTemplateId = invoice.templateId === 'classic' ? 'classic' : 'minimal';
  const accent = branding.accentColor ?? (templateId === 'classic' ? '#1e3a5f' : '#111827');
  const muted = '#6b7280';
  const line = '#e5e7eb';
  const locale = invoice.locale ?? seller.locale ?? 'es-ES';
  seller.locale = locale;
  const labels = getInvoiceLabels(locale);
  const doc = new PDFDocument({
    size: 'A4',
    margin: PAGE.margin,
    bufferPages: true,
    info: {
      Title: invoice.isProforma === true ? getProformaLabels({ locale }).title : `${labels.invoice} ${invoice.number ?? ''}`,
      Author: seller.legalName ?? seller.name ?? 'Paqui',
      Creator: 'Paqui',
      Producer: 'Paqui',
      CreationDate: invoice.issueDate,
      ModDate: invoice.issueDate,
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Uint8Array) => chunks.push(Buffer.from(chunk)));
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const verifactuQr = invoice.verifactuQrUrl !== null && invoice.verifactuQrUrl !== undefined && invoice.verifactuQrUrl !== ''
    ? await QRCode.toBuffer(invoice.verifactuQrUrl, { errorCorrectionLevel: 'M', margin: 2, type: 'png', width: 128 })
    : null;

  drawHeader({ doc, invoice, seller, customer, accent, muted, line, verifactuQr });
  let y = 310;
  y = drawItemsHeader(doc, y, accent, line, locale);

  // Room kept at the bottom of a page for the totals and notes, taller when a withholding or the surcharge add rows
  const extraTotalsHeight = (invoice.withholdingMinor > 0 ? 60 : 0) + getEquivalenceSurchargeRows(invoice).length * 22;
  const reservedFooterHeight = 170 + extraTotalsHeight;
  for (const item of invoice.items) {
    const rowHeight = Math.max(28, doc.heightOfString(item.description, { width: 230 }) + 12) + (getLineDiscountMinor(item) !== 0 ? 12 : 0);
    if (y + rowHeight > PAGE.height - reservedFooterHeight) {
      doc.addPage();
      y = drawItemsHeader(doc, PAGE.margin, accent, line, locale);
    }
    drawItemRow({ doc, invoice, item, y, height: rowHeight, muted, line, locale });
    y += rowHeight;
  }

  if (y > PAGE.height - 220 - extraTotalsHeight) {
    doc.addPage();
    y = PAGE.margin;
  }
  const { bottom } = drawTotals({ doc, invoice, y: y + 16, accent, muted, line, locale });
  const paymentsBottom = drawPayments({ doc, invoice, y: bottom + 26, muted, line, locale });
  let notesY = paymentsBottom + 24;
  if (notesY > PAGE.height - 180) {
    doc.addPage();
    notesY = PAGE.margin;
  }
  drawNotes({ doc, invoice, branding, representative, y: notesY, muted, locale });

  const range = doc.bufferedPageRange();
  for (let page = range.start; page < range.start + range.count; page += 1) {
    doc.switchToPage(page);
    doc.font('Helvetica').fontSize(8).fillColor(muted).text(`${page + 1} / ${range.count}`, PAGE.margin, PAGE.height - PAGE.margin - 10, { width: PAGE.width - PAGE.margin * 2, align: 'right', lineBreak: false });
    if (branding.footerText !== null && branding.footerText !== undefined && branding.footerText !== '') {
      doc.font('Helvetica').fontSize(8).fillColor(muted).text(branding.footerText, PAGE.margin, PAGE.height - PAGE.margin - 10, { width: PAGE.width - PAGE.margin * 2 - 55, lineBreak: false });
    }
    // A proforma always carries its own, so it never passes for an invoice
    const watermark = invoice.isProforma === true ? getProformaLabels({ locale }).watermark : invoice.watermark;
    if (watermark !== null && watermark !== undefined && watermark !== '') {
      drawWatermark(doc, watermark);
    }
  }

  doc.end();
  return completed;
}

function drawHeader({ doc, invoice, seller, customer, accent, muted, line, verifactuQr }: { doc: PDFKit.PDFDocument; invoice: PdfInvoice; seller: PartySnapshot; customer: PartySnapshot; accent: string; muted: string; line: string; verifactuQr: Buffer | null }) {
  const labels = getInvoiceLabels(seller.locale ?? 'es-ES');
  const proformaLabels = invoice.isProforma === true ? getProformaLabels({ locale: seller.locale }) : null;
  doc.font('Helvetica-Bold').fontSize(25).fillColor(accent).text(proformaLabels?.title ?? labels.title, PAGE.margin, PAGE.margin);
  if (proformaLabels !== null) {
    doc.font('Helvetica').fontSize(9).fillColor(muted).text(proformaLabels.legend, PAGE.margin, PAGE.margin + 32);
  }
  const detailsX = verifactuQr === null ? 350 : 245;
  const detailsWidth = verifactuQr === null ? 197 : 170;
  if (proformaLabels === null) {
    doc.font('Helvetica-Bold').fontSize(11).fillColor(accent).text(invoice.number ?? labels.draft, detailsX, PAGE.margin + 3, { width: detailsWidth, align: 'right' });
  }
  doc.font('Helvetica').fontSize(9).fillColor(muted).text(`${labels.issued} ${formatDate(invoice.issueDate, seller.locale)}`, detailsX, PAGE.margin + 23, { width: detailsWidth, align: 'right' });
  if (proformaLabels === null && invoice.dueDate !== null) {
    doc.text(`${labels.due} ${formatDate(invoice.dueDate, seller.locale)}`, detailsX, PAGE.margin + 38, { width: detailsWidth, align: 'right' });
  }
  if (verifactuQr !== null) {
    doc.font('Helvetica-Bold').fontSize(7).fillColor(muted).text('QR tributario:', 431, 20, { width: 116, align: 'center' });
    doc.image(verifactuQr, 445, 29, { fit: [88, 88] });
    doc.font('Helvetica-Bold').fontSize(7).fillColor(accent).text('VERI*FACTU', 431, 119, { width: 116, align: 'center' });
  }
  doc.moveTo(PAGE.margin, 132).lineTo(PAGE.width - PAGE.margin, 132).strokeColor(line).stroke();

  drawParty(doc, { title: labels.from, party: seller, x: PAGE.margin, y: 150, width: 220, accent, muted });
  drawParty(doc, { title: labels.billTo, party: customer, x: 326, y: 150, width: 221, accent, muted });
}

function drawParty(doc: PDFKit.PDFDocument, { title, party, x, y, width, accent, muted }: { title: string; party: PartySnapshot; x: number; y: number; width: number; accent: string; muted: string }) {
  doc.font('Helvetica-Bold').fontSize(8).fillColor(muted).text(title, x, y, { width });
  doc.font('Helvetica-Bold').fontSize(11).fillColor(accent).text(party.legalName ?? party.name ?? '—', x, y + 18, { width });
  const lines = [party.taxId, party.addressLine1, party.addressLine2, [party.postalCode, party.city].filter(Boolean).join(' '), party.region, party.country, party.email].filter(Boolean);
  doc.font('Helvetica').fontSize(9).fillColor(muted).text(lines.join('\n'), x, y + 36, { width, lineGap: 2 });
}

function drawItemsHeader(doc: PDFKit.PDFDocument, y: number, accent: string, line: string, locale: string) {
  const labels = getInvoiceLabels(locale);
  doc.rect(PAGE.margin, y, PAGE.width - PAGE.margin * 2, 25).fill(accent);
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
  doc.text(labels.description, PAGE.margin + 8, y + 8, { width: 225 });
  doc.text(labels.quantity, 285, y + 8, { width: 45, align: 'right' });
  doc.text(labels.price, 340, y + 8, { width: 65, align: 'right' });
  doc.text(labels.taxHeader, 415, y + 8, { width: 45, align: 'right' });
  doc.text('TOTAL', 470, y + 8, { width: 69, align: 'right' });
  doc.strokeColor(line);
  return y + 25;
}

function drawItemRow({ doc, invoice, item, y, height, muted, line, locale }: { doc: PDFKit.PDFDocument; invoice: PdfInvoice; item: PdfInvoice['items'][number]; y: number; height: number; muted: string; line: string; locale: string }) {
  const { netMinor, taxMinor } = getLineAmounts(item);
  const total = netMinor + taxMinor;
  doc.font('Helvetica').fontSize(9).fillColor('#111827');
  doc.text(item.description, PAGE.margin + 8, y + 9, { width: 225 });
  const discountMinor = getLineDiscountMinor(item);
  if (discountMinor !== 0) {
    doc.fontSize(8).fillColor(muted).text([getInvoiceLabels(locale).discount, item.discountRateBps > 0 ? `${item.discountRateBps / 100}%` : null, formatMoney(-discountMinor, invoice.currency, locale)].filter(Boolean).join(' '), PAGE.margin + 8, doc.y + 2, { width: 225 });
    doc.fontSize(9);
  }
  doc.fillColor(muted).text(formatQuantity(item.quantityMillis, locale), 285, y + 9, { width: 45, align: 'right' });
  doc.text(formatMoney(item.unitPriceMinor, invoice.currency, locale), 340, y + 9, { width: 65, align: 'right' });
  doc.text(`${item.taxRateBps / 100}%`, 415, y + 9, { width: 45, align: 'right' });
  doc.font('Helvetica-Bold').fillColor('#111827').text(formatMoney(total, invoice.currency, locale), 470, y + 9, { width: 69, align: 'right' });
  doc.moveTo(PAGE.margin, y + height).lineTo(PAGE.width - PAGE.margin, y + height).strokeColor(line).stroke();
}

// Everything taken off the line, the percentage and the fixed amount
function getLineDiscountMinor(item: PdfInvoice['items'][number]) {
  return Math.round(item.quantityMillis * item.unitPriceMinor / 1_000) - getLineAmounts(item).netMinor;
}

// The surcharge by rate, as the invoice must show each rate and its amount (RD 1619/2012, art. 6)
function getEquivalenceSurchargeRows(invoice: PdfInvoice) {
  if (invoice.equivalenceSurcharge !== true) {
    return [];
  }

  const byRate = new Map<number, number>();
  for (const item of invoice.items) {
    const rateBps = getEquivalenceSurchargeRateBps(item);
    if (rateBps > 0) {
      byRate.set(rateBps, (byRate.get(rateBps) ?? 0) + getLineEquivalenceSurchargeMinor({ netMinor: getLineAmounts(item).netMinor, taxRateBps: item.taxRateBps }));
    }
  }

  return [...byRate.entries()].toSorted(([a], [b]) => b - a).map(([rateBps, amountMinor]) => ({ rateBps, amountMinor }));
}

function drawTotals({ doc, invoice, y, accent, muted, line, locale }: { doc: PDFKit.PDFDocument; invoice: PdfInvoice; y: number; accent: string; muted: string; line: string; locale: string }) {
  const labelX = 345;
  const valueX = 445;
  doc.font('Helvetica').fontSize(9).fillColor(muted).text('Subtotal', labelX, y, { width: 90 });
  doc.text(formatMoney(invoice.subtotalMinor, invoice.currency, locale), valueX, y, { width: 94, align: 'right' });
  doc.text(getInvoiceLabels(locale).tax, labelX, y + 22, { width: 90 });
  doc.text(formatMoney(invoice.taxMinor, invoice.currency, locale), valueX, y + 22, { width: 94, align: 'right' });
  let rowY = y + 22;
  for (const { rateBps, amountMinor } of getEquivalenceSurchargeRows(invoice)) {
    rowY += 22;
    doc.text(`${getInvoiceLabels(locale).surcharge} (${rateBps / 100}%)`, labelX, rowY, { width: 100 });
    doc.text(formatMoney(amountMinor, invoice.currency, locale), valueX, rowY, { width: 94, align: 'right' });
  }
  const totalsY = rowY + 25;
  doc.moveTo(labelX, totalsY).lineTo(539, totalsY).strokeColor(line).stroke();

  if (invoice.withholdingMinor <= 0) {
    doc.font('Helvetica-Bold').fontSize(12).fillColor(accent).text('Total', labelX, totalsY + 12, { width: 90 });
    doc.text(formatMoney(invoice.totalMinor, invoice.currency, locale), valueX, totalsY + 12, { width: 94, align: 'right' });

    return { bottom: totalsY + 28 };
  }

  // With a withholding: invoice total (taxes included), the withholding, then what the customer actually pays
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827').text('Total', labelX, totalsY + 12, { width: 90 });
  doc.text(formatMoney(invoice.totalMinor, invoice.currency, locale), valueX, totalsY + 12, { width: 94, align: 'right' });
  doc.font('Helvetica').fillColor(muted).text(`${getInvoiceLabels(locale).withholding} (${invoice.withholdingRateBps / 100}%)`, labelX, totalsY + 34, { width: 100 });
  doc.text(`-${formatMoney(invoice.withholdingMinor, invoice.currency, locale)}`, valueX, totalsY + 34, { width: 94, align: 'right' });
  doc.moveTo(labelX, totalsY + 59).lineTo(539, totalsY + 59).strokeColor(line).stroke();
  doc.font('Helvetica-Bold').fontSize(12).fillColor(accent).text(invoice.isProforma === true ? getProformaLabels({ locale }).netTotal : getInvoiceLabels(locale).amountDue, labelX, totalsY + 71, { width: 90 });
  doc.text(formatMoney(getInvoicePayableMinor(invoice), invoice.currency, locale), valueX, totalsY + 71, { width: 94, align: 'right' });

  return { bottom: totalsY + 87 };
}

function drawPayments({ doc, invoice, y, muted, line, locale }: { doc: PDFKit.PDFDocument; invoice: PdfInvoice; y: number; muted: string; line: string; locale: string }) {
  if (invoice.isProforma === true || invoice.instalments === undefined || invoice.instalments.length === 0) {
    return y - 9;
  }
  const es = locale.toLowerCase().startsWith('es');
  const heading = () => {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(muted).text(es ? 'COBROS Y VENCIMIENTOS' : 'PAYMENTS AND DUE DATES', PAGE.margin, y);
    y += 22;
  };
  if (y > PAGE.height - 180) {
    doc.addPage();
    y = PAGE.margin;
  }
  heading();
  for (const row of invoice.instalments) {
    if (y > PAGE.height - 120) {
      doc.addPage();
      y = PAGE.margin;
      heading();
    }
    const paid = row.status === 'paid';
    const label = paid ? (es ? 'Cobrado' : 'Received') : (es ? 'Pendiente' : 'Pending');
    const date = paid ? row.paidAt ?? row.dueDate : row.dueDate;
    doc.font('Helvetica').fontSize(9).fillColor('#374151').text(`${label} · ${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)}`, PAGE.margin, y, { width: 350 });
    doc.text(formatMoney(row.amountMinor, invoice.currency, locale), 420, y, { width: 119, align: 'right' });
    y += 21;
  }
  const receivedMinor = invoice.instalments.reduce((sum, row) => sum + (row.status === 'paid' ? row.amountMinor : 0), 0);
  doc.moveTo(PAGE.margin, y).lineTo(539, y).strokeColor(line).stroke();
  y += 12;
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#111827').text(es ? 'Pendiente de cobro' : 'Outstanding balance', PAGE.margin, y, { width: 300 });
  doc.text(formatMoney(getInvoicePayableMinor(invoice) - receivedMinor, invoice.currency, locale), 420, y, { width: 119, align: 'right' });
  return y + 16;
}

function drawNotes({ doc, invoice, branding, representative, y, muted, locale }: { doc: PDFKit.PDFDocument; invoice: PdfInvoice; branding: BrandingSnapshot; representative: PartySnapshot; y: number; muted: string; locale: string }) {
  if (invoice.notes !== null && invoice.notes !== '') {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(muted).text(getInvoiceLabels(locale).notes, PAGE.margin, y);
    doc.font('Helvetica').fontSize(9).fillColor('#374151').text(invoice.notes, PAGE.margin, y + 15, { width: 255 });
  }
  const representativeDetails = representative.name !== null && representative.name !== undefined && representative.name !== ''
    ? `${getInvoiceLabels(locale).representative}: ${representative.name}${representative.email !== null && representative.email !== undefined && representative.email !== '' ? ` · ${representative.email}` : ''}`
    : null;
  const paymentMethodLine = branding.showPaymentMethod === true ? getPaymentMethodLine({ paymentMethod: invoice.paymentMethod, locale }) : null;
  const details = [paymentMethodLine, branding.paymentDetails, representativeDetails].filter((value): value is string => value !== null && value !== undefined && value !== '').join('\n');
  let termsY = y + 65;
  if (details !== '') {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(muted).text(getInvoiceLabels(locale).payment, 325, y);
    doc.font('Helvetica').fontSize(8).fillColor(muted).text(details, 325, y + 15, { width: 214 });
    // The terms take the whole width: below the payment details when these are long
    termsY = Math.max(termsY, doc.y + 12);
  }
  if (invoice.terms !== null && invoice.terms !== '') {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(muted).text(getInvoiceLabels(locale).terms, PAGE.margin, termsY);
    doc.font('Helvetica').fontSize(8).fillColor(muted).text(invoice.terms, PAGE.margin, termsY + 15, { width: PAGE.width - PAGE.margin * 2 });
  }
}

function parseSnapshot(value: string | null): PartySnapshot {
  if (value === null || value === '') {
    return {};
  }
  try {
    return JSON.parse(value) as PartySnapshot;
  } catch {
    return {};
  }
}

function parseBrandingSnapshot(value: string | null): BrandingSnapshot {
  if (value === null || value === '') {
    return {};
  }
  try {
    const parsed = JSON.parse(value) as BrandingSnapshot;
    return { ...parsed, accentColor: parsed.accentColor !== null && parsed.accentColor !== undefined && parsed.accentColor !== '' && /^#[0-9a-f]{6}$/i.test(parsed.accentColor) ? parsed.accentColor : undefined };
  } catch {
    return {};
  }
}

// Big, horizontal and half transparent across the middle of the page, over the content but letting it be read
function drawWatermark(doc: PDFKit.PDFDocument, text: string) {
  const width = PAGE.width - PAGE.margin * 2;
  let fontSize = 120;
  doc.font('Helvetica-Bold');
  while (fontSize > 24 && doc.fontSize(fontSize).widthOfString(text) > width) {
    fontSize -= 4;
  }
  doc.save();
  doc.fillColor('#9ca3af').fillOpacity(0.22).fontSize(fontSize).text(text, PAGE.margin, (PAGE.height - fontSize) / 2, { width, align: 'center', lineBreak: false });
  doc.restore();
}

export function formatDate(date: Date, locale = 'en') {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

function formatMoney(valueMinor: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(valueMinor / 100);
}

export function formatQuantity(valueMillis: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(valueMillis / 1_000);
}
