import { describe, expect, test } from 'vitest';
import { createInvoiceDownloadToken, readInvoiceDownloadToken } from './invoice-download-links.models';

const secret = 'a-secret';
const now = new Date('2026-12-23T10:00:00.000Z');

describe('invoice download links', () => {
  test('a link gives access to its invoice until it expires', () => {
    const { token, expiresAt } = createInvoiceDownloadToken({ organizationId: 'org_1', invoiceId: 'inv_1', secret, now });

    expect(readInvoiceDownloadToken({ token, secret, now })).to.eql({ organizationId: 'org_1', invoiceId: 'inv_1' });
    expect(readInvoiceDownloadToken({ token, secret, now: expiresAt })).to.eql(null);
  });

  test('a link cannot be pointed at another invoice nor signed with another secret', () => {
    const { token } = createInvoiceDownloadToken({ organizationId: 'org_1', invoiceId: 'inv_1', secret, now });
    const { token: otherToken } = createInvoiceDownloadToken({ organizationId: 'org_1', invoiceId: 'inv_2', secret: 'other', now });
    const [, signature] = token.split('.');
    const [otherPayload] = otherToken.split('.');

    expect(readInvoiceDownloadToken({ token: `${otherPayload}.${signature}`, secret, now })).to.eql(null);
    expect(readInvoiceDownloadToken({ token: otherToken, secret, now })).to.eql(null);
    expect(readInvoiceDownloadToken({ token: 'garbage', secret, now })).to.eql(null);
  });
});
