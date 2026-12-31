import { describe, expect, test } from 'vitest';
import { createDownloadToken, readDownloadToken } from './download-links.models';

const secret = 'a-secret';
const now = new Date('2026-12-23T10:00:00.000Z');
const purpose = 'invoice-download';

describe('download links', () => {
  test('a link gives access to its document until it expires', () => {
    const { token, expiresAt } = createDownloadToken({ purpose, organizationId: 'org_1', resourceId: 'inv_1', secret, now });

    expect(readDownloadToken({ token, purpose, secret, now })).to.eql({ organizationId: 'org_1', resourceId: 'inv_1' });
    expect(readDownloadToken({ token, purpose, secret, now: expiresAt })).to.eql(null);
  });

  test('a link cannot be pointed at another document, used for another kind nor signed with another secret', () => {
    const { token } = createDownloadToken({ purpose, organizationId: 'org_1', resourceId: 'inv_1', secret, now });
    const { token: otherToken } = createDownloadToken({ purpose, organizationId: 'org_1', resourceId: 'inv_2', secret: 'other', now });
    const [, signature] = token.split('.');
    const [otherPayload] = otherToken.split('.');

    expect(readDownloadToken({ token: `${otherPayload}.${signature}`, purpose, secret, now })).to.eql(null);
    expect(readDownloadToken({ token, purpose: 'delivery-note-download', secret, now })).to.eql(null);
    expect(readDownloadToken({ token: otherToken, purpose, secret, now })).to.eql(null);
    expect(readDownloadToken({ token: 'garbage', purpose, secret, now })).to.eql(null);
  });
});
