import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { IN_MS } from '../shared/units';

export const INVOICE_DOWNLOAD_PATH = '/api/invoice-downloads';

const LINK_DURATION_MS = 15 * IN_MS.MINUTE;

// The purpose is part of what is signed, so a signature made with the same secret for anything else is worthless here
const sign = ({ payload, secret }: { payload: string; secret: string }) => createHmac('sha256', secret).update(`invoice-download:${payload}`).digest('base64url');

/** A signed, self-contained token giving access to the PDF of one invoice for a few minutes. */
export function createInvoiceDownloadToken({ organizationId, invoiceId, secret, now = new Date() }: { organizationId: string; invoiceId: string; secret: string; now?: Date }) {
  const expiresAt = new Date(now.getTime() + LINK_DURATION_MS);
  const payload = Buffer.from(JSON.stringify([organizationId, invoiceId, expiresAt.getTime()])).toString('base64url');

  return { token: `${payload}.${sign({ payload, secret })}`, expiresAt };
}

/** The invoice a token gives access to, null when it was tampered with or has expired. */
export function readInvoiceDownloadToken({ token, secret, now = new Date() }: { token: string; secret: string; now?: Date }) {
  const [payload = '', signature = ''] = token.split('.');
  const expected = Buffer.from(sign({ payload, secret }));
  const received = Buffer.from(signature);

  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return null;
  }

  const [organizationId, invoiceId, expiresAt] = JSON.parse(Buffer.from(payload, 'base64url').toString()) as [string, string, number];

  return expiresAt > now.getTime() ? { organizationId, invoiceId } : null;
}
