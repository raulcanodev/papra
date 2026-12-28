// An app sent the user here to connect it, but they have to sign in (or sign up) first. The address is kept meanwhile:
// signing in with Google or confirming the email leaves the page, and may even come back in another tab.
const STORAGE_KEY = 'paqui:pending-authorization';
const TTL_MS = 30 * 60 * 1_000;

export const AUTHORIZE_PATH = '/connect/authorize';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function savePendingAuthorization({ search, storage = localStorage, now = Date.now() }: { search: string; storage?: Storage; now?: number }) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ search, expiresAt: now + TTL_MS }));
  } catch {
    // Storage blocked: after signing in, the user has to start again from the app
  }
}

/** The page to go back to, once: undefined when nothing was pending or it is too old. */
export function takePendingAuthorizationHref({ storage = localStorage, now = Date.now() }: { storage?: Storage; now?: number } = {}) {
  try {
    const value = storage.getItem(STORAGE_KEY);

    if (value === null) {
      return undefined;
    }

    storage.removeItem(STORAGE_KEY);
    const { search, expiresAt } = JSON.parse(value) as { search?: unknown; expiresAt?: unknown };

    return typeof search === 'string' && typeof expiresAt === 'number' && expiresAt > now ? `${AUTHORIZE_PATH}${search}` : undefined;
  } catch {
    return undefined;
  }
}
