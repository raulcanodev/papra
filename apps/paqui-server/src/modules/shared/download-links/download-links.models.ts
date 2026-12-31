import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { IN_MS } from '../units';

const LINK_DURATION_MS = 15 * IN_MS.MINUTE;

// What the link is for is part of what is signed: one of an invoice is worthless for a delivery note, and a signature
// made with the same secret for anything else is worthless here
export type DownloadPurpose = 'invoice-download' | 'delivery-note-download';

const sign = ({ payload, purpose, secret }: { payload: string; purpose: DownloadPurpose; secret: string }) => createHmac('sha256', secret).update(`${purpose}:${payload}`).digest('base64url');

/** A signed, self-contained token giving access to the PDF of one invoice or delivery note for a few minutes. */
export function createDownloadToken({ purpose, organizationId, resourceId, secret, now = new Date() }: { purpose: DownloadPurpose; organizationId: string; resourceId: string; secret: string; now?: Date }) {
  const expiresAt = new Date(now.getTime() + LINK_DURATION_MS);
  const payload = Buffer.from(JSON.stringify([organizationId, resourceId, expiresAt.getTime()])).toString('base64url');

  return { token: `${payload}.${sign({ payload, purpose, secret })}`, expiresAt };
}

/** What a token gives access to, null when it was tampered with, is for something else or has expired. */
export function readDownloadToken({ token, purpose, secret, now = new Date() }: { token: string; purpose: DownloadPurpose; secret: string; now?: Date }) {
  const [payload = '', signature = ''] = token.split('.');
  const expected = Buffer.from(sign({ payload, purpose, secret }));
  const received = Buffer.from(signature);

  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return null;
  }

  const [organizationId, resourceId, expiresAt] = JSON.parse(Buffer.from(payload, 'base64url').toString()) as [string, string, number];

  return expiresAt > now.getTime() ? { organizationId, resourceId } : null;
}
