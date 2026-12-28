import type { Migration } from '../migrations.types';
import { sql } from 'drizzle-orm';

export const oauthConnectionsMigration = {
  name: 'oauth-connections',
  description: 'Apps such as ChatGPT or Claude can be connected to Paqui by signing in, without copying an API key',
  up: async ({ db }) => {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS "oauth_clients" (
        "id" text PRIMARY KEY NOT NULL,
        "created_at" timestamp (3) with time zone NOT NULL,
        "updated_at" timestamp (3) with time zone NOT NULL,
        "name" text NOT NULL,
        "redirect_uris" jsonb NOT NULL,
        "last_used_at" timestamp (3) with time zone
      )
    `));

    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS "oauth_authorization_codes" (
        "id" text PRIMARY KEY NOT NULL,
        "created_at" timestamp (3) with time zone NOT NULL,
        "updated_at" timestamp (3) with time zone NOT NULL,
        "code_hash" text NOT NULL UNIQUE,
        "client_id" text NOT NULL REFERENCES "oauth_clients"("id") ON DELETE cascade ON UPDATE cascade,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade ON UPDATE cascade,
        "redirect_uri" text NOT NULL,
        "code_challenge" text NOT NULL,
        "permissions" jsonb NOT NULL,
        "expires_at" timestamp (3) with time zone NOT NULL,
        "used_at" timestamp (3) with time zone
      )
    `));

    await db.execute(sql.raw(`CREATE INDEX IF NOT EXISTS "oauth_authorization_codes_expires_at_index" ON "oauth_authorization_codes" ("expires_at")`));
    await db.execute(sql.raw(`ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "oauth_client_id" text REFERENCES "oauth_clients"("id") ON DELETE cascade ON UPDATE cascade`));
  },
  down: async ({ db }) => {
    await db.execute(sql.raw(`ALTER TABLE "api_keys" DROP COLUMN IF EXISTS "oauth_client_id"`));
    await db.execute(sql.raw(`DROP TABLE IF EXISTS "oauth_authorization_codes"`));
    await db.execute(sql.raw(`DROP TABLE IF EXISTS "oauth_clients"`));
  },
} satisfies Migration;
