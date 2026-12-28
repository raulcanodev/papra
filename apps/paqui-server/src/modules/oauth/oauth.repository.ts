import type { ApiKeyPermissions } from '../api-keys/api-keys.types';
import type { Database } from '../app/database/database.types';
import { injectArguments } from '@corentinth/chisels';
import { and, desc, eq, gt, isNull, lt } from 'drizzle-orm';
import { apiKeysTable } from '../api-keys/api-keys.tables';
import { oauthAuthorizationCodesTable, oauthClientsTable } from './oauth.tables';

export type OauthRepository = ReturnType<typeof createOauthRepository>;

export function createOauthRepository({ db }: { db: Database }) {
  return injectArguments(
    {
      createClient,
      getClient,
      deleteUnusedClients,
      saveAuthorizationCode,
      consumeAuthorizationCode,
      saveConnection,
      listUserConnections,
      deleteUserConnection,
    },
    { db },
  );
}

async function createClient({ db, name, redirectUris }: { db: Database; name: string; redirectUris: string[] }) {
  const [client] = await db.insert(oauthClientsTable).values({ name, redirectUris }).returning();

  return { client: client! };
}

async function getClient({ db, clientId }: { db: Database; clientId: string }) {
  const [client] = await db.select().from(oauthClientsTable).where(eq(oauthClientsTable.id, clientId));

  return { client };
}

async function deleteUnusedClients({ db, createdBefore }: { db: Database; createdBefore: Date }) {
  await db.delete(oauthClientsTable).where(and(isNull(oauthClientsTable.lastUsedAt), lt(oauthClientsTable.createdAt, createdBefore)));
}

async function saveAuthorizationCode({ db, now, ...code }: {
  db: Database;
  codeHash: string;
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  permissions: ApiKeyPermissions[];
  expiresAt: Date;
  now: Date;
}) {
  await db.delete(oauthAuthorizationCodesTable).where(lt(oauthAuthorizationCodesTable.expiresAt, now));
  await db.insert(oauthAuthorizationCodesTable).values(code);
}

// Marks the code as used and returns it in one statement, so two requests with the same code never both get it
async function consumeAuthorizationCode({ db, codeHash, now }: { db: Database; codeHash: string; now: Date }) {
  const [authorizationCode] = await db
    .update(oauthAuthorizationCodesTable)
    .set({ usedAt: now })
    .where(and(
      eq(oauthAuthorizationCodesTable.codeHash, codeHash),
      isNull(oauthAuthorizationCodesTable.usedAt),
      gt(oauthAuthorizationCodesTable.expiresAt, now),
    ))
    .returning();

  return { authorizationCode };
}

// Connecting an app again replaces its previous access instead of leaving a forgotten key behind
async function saveConnection({ db, apiKeyId, clientId, userId, now }: { db: Database; apiKeyId: string; clientId: string; userId: string; now: Date }) {
  await db.transaction(async (tx) => {
    await tx.delete(apiKeysTable).where(and(eq(apiKeysTable.userId, userId), eq(apiKeysTable.oauthClientId, clientId)));
    await tx.update(apiKeysTable).set({ oauthClientId: clientId }).where(and(eq(apiKeysTable.id, apiKeyId), eq(apiKeysTable.userId, userId)));
    await tx.update(oauthClientsTable).set({ lastUsedAt: now }).where(eq(oauthClientsTable.id, clientId));
  });
}

async function listUserConnections({ db, userId }: { db: Database; userId: string }) {
  const connections = await db
    .select({
      id: apiKeysTable.id,
      name: oauthClientsTable.name,
      permissions: apiKeysTable.permissions,
      createdAt: apiKeysTable.createdAt,
      lastUsedAt: apiKeysTable.lastUsedAt,
    })
    .from(apiKeysTable)
    .innerJoin(oauthClientsTable, eq(apiKeysTable.oauthClientId, oauthClientsTable.id))
    .where(eq(apiKeysTable.userId, userId))
    .orderBy(desc(apiKeysTable.createdAt));

  return { connections };
}

async function deleteUserConnection({ db, connectionId, userId }: { db: Database; connectionId: string; userId: string }) {
  await db.delete(apiKeysTable).where(and(eq(apiKeysTable.id, connectionId), eq(apiKeysTable.userId, userId)));
}
