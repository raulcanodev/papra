import { describe, expect, test } from 'vitest';
import { savePendingAuthorization, takePendingAuthorizationHref } from './pending-authorization';

function createStorage() {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe('pending authorization', () => {
  test('after signing in the user goes back to connect the app, only once', () => {
    const storage = createStorage();
    savePendingAuthorization({ search: '?client_id=1', storage, now: 0 });

    expect(takePendingAuthorizationHref({ storage, now: 1_000 })).to.eql('/connect/authorize?client_id=1');
    expect(takePendingAuthorizationHref({ storage, now: 1_000 })).to.eql(undefined);
  });

  test('an old or broken one is forgotten', () => {
    const storage = createStorage();
    savePendingAuthorization({ search: '?client_id=1', storage, now: 0 });
    expect(takePendingAuthorizationHref({ storage, now: 31 * 60 * 1_000 })).to.eql(undefined);

    storage.setItem('paqui:pending-authorization', 'nonsense');
    expect(takePendingAuthorizationHref({ storage })).to.eql(undefined);
  });
});
