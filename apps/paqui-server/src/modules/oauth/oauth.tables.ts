import type { ApiKeyPermissions } from '../api-keys/api-keys.types';
import { index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { createPrimaryKeyField, createTimestampColumns } from '../shared/db/columns.helpers';
import { usersTable } from '../users/users.table';

// Apps that connect to Paqui on behalf of a user (ChatGPT, Claude...)
export const oauthClientsTable = pgTable('oauth_clients', {
  ...createPrimaryKeyField({ prefix: 'oac' }),
  ...createTimestampColumns(),

  name: text('name').notNull(),
  redirectUris: jsonb('redirect_uris').notNull().$type<string[]>(),
  lastUsedAt: timestamp('last_used_at', { mode: 'date', withTimezone: true, precision: 3 }),
});

export const oauthAuthorizationCodesTable = pgTable(
  'oauth_authorization_codes',
  {
    ...createPrimaryKeyField({ prefix: 'oacode' }),
    ...createTimestampColumns(),

    codeHash: text('code_hash').notNull().unique(),
    clientId: text('client_id').notNull().references(() => oauthClientsTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    userId: text('user_id').notNull().references(() => usersTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    redirectUri: text('redirect_uri').notNull(),
    codeChallenge: text('code_challenge').notNull(),
    permissions: jsonb('permissions').notNull().$type<ApiKeyPermissions[]>(),
    expiresAt: timestamp('expires_at', { mode: 'date', withTimezone: true, precision: 3 }).notNull(),
    usedAt: timestamp('used_at', { mode: 'date', withTimezone: true, precision: 3 }),
  },
  table => [
    index('oauth_authorization_codes_expires_at_index').on(table.expiresAt),
  ],
);
