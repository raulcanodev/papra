import { IN_MS } from '../shared/units';

// One scope: what the app can do is chosen by the user in the consent page, not by the app
export const OAUTH_SCOPE = 'paqui';

export const OAUTH_CONNECTION_ACCESSES = ['full', 'read'] as const;

export const AUTHORIZATION_CODE_TTL_MS = 5 * IN_MS.MINUTE;

// Anyone can register an app (that is how ChatGPT and Claude introduce themselves), so the ones nobody ends up connecting are forgotten
export const UNUSED_CLIENT_TTL_MS = 7 * IN_MS.DAY;

export const MAX_REDIRECT_URIS = 10;

// Desktop apps that come back through their own URL scheme. A closed list: javascript: or data: must never get here
export const NATIVE_APP_REDIRECT_PROTOCOLS = ['cursor:', 'vscode:', 'vscode-insiders:', 'windsurf:', 'claude:'];
