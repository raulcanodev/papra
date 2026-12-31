import { inspectRoutes } from 'hono/dev';
import { describe, expect, test } from 'vitest';
import { overrideConfig } from '../config/config.test-utils';
import { createInMemoryDatabase } from './database/database.test-utils';
import { createServer } from './server';
import { createTestServerDependencies } from './server.test-utils';

function setValidParams(path: string) {
  const newPath = path
    .replaceAll(':organizationId', 'org_111111111111111111111111')
    .replaceAll(':userId', 'user_222222222222222222222222')
    .replaceAll(':documentId', 'doc_333333333333333333333333')
    .replaceAll(':folderId', 'fld_333333333333333333333333')
    .replaceAll(':tagId', 'tag_444444444444444444444444')
    .replaceAll(':taggingRuleId', 'rule_555555555555555555555555')
    .replaceAll(':intakeEmailId', 'email_666666666666666666666666')
    .replaceAll(':apiKeyId', 'api_key_777777777777777777777777')
    .replaceAll(':webhookId', 'wbh_888888888888888888888888')
    .replaceAll(':memberId', 'org_mem_999999999999999999999999')
    .replaceAll(':invitationId', 'inv_101010101010101010101010')
    .replaceAll(':propertyDefinitionId', 'cpd_111111111111111111111111')
    .replaceAll(':optionId', 'cpso_222222222222222222222222')
    .replaceAll(':captureSessionId', 'cap_333333333333333333333333')
    .replaceAll(':entryId', 'flag_333333333333333333333333')
    .replaceAll(':bankConnectionId', 'bank_333333333333333333333333')
    .replaceAll(':transactionId', 'txn_333333333333333333333333')
    .replaceAll(':ruleId', 'rule_333333333333333333333333')
    .replaceAll(':subscriptionId', 'sub_333333333333333333333333')
    .replaceAll(':goalId', 'goal_333333333333333333333333')
    .replaceAll(':bucketId', 'bucket_333333333333333333333333')
    .replaceAll(':versionId', 'version_333333333333333333333333')
    .replaceAll(':sessionId', 'session_333333333333333333333333')
    .replaceAll(':messageId', 'message_333333333333333333333333')
    .replaceAll(':key', 'profile-key')
    .replaceAll(':contactId', 'ctc_333333333333333333333333')
    .replaceAll(':purchaseInvoiceId', 'pinv_333333333333333333333333')
    .replaceAll(':deliveryNoteId', 'dln_333333333333333333333333')
    .replaceAll(':instalmentId', 'pins_333333333333333333333333')
    .replaceAll(':gestoriaId', 'gst_333333333333333333333333')
    .replaceAll(':invoiceId', 'inv_333333333333333333333333')
    .replaceAll(':year', '2026')
    .replaceAll(':quarter', '3')
    .replaceAll(':entityType', 'customer')
    .replaceAll(':entityId', 'cus_333333333333333333333333')
    .replaceAll(':connectionId', 'api_key_777777777777777777777777')
    .replaceAll(':resourceId', 'resource_333333333333333333333333');

  // throw if there are any remaining params
  if (newPath.match(/:\w+/g)) {
    throw new Error(`Add a dummy value for the params in ${path}`);
  }

  return newPath;
}

describe('server routes', () => {
  test('all routes should respond with a 401 when non-authenticated, except for public and auth-related routes', async () => {
    const { db } = await createInMemoryDatabase();
    const { app } = createServer(createTestServerDependencies({ db, config: overrideConfig() }));

    const publicRoutes = [
      'GET /api/ping',
      'GET /api/health',
      'GET /api/config',

      // Authentication is handled by payload signature verification
      'POST /api/intake-emails/ingest',

      // How an app discovers where to sign in, registers and exchanges its code: it has no session yet
      'GET /.well-known/oauth-protected-resource',
      'GET /.well-known/oauth-protected-resource/mcp',
      'GET /.well-known/oauth-authorization-server',
      'GET /.well-known/oauth-authorization-server/mcp',
      'POST /api/oauth/register',
      'POST /api/oauth/token',

      // Asks for authentication with the 401 of the MCP protocol, tested in mcp.e2e.test.ts
      'ALL /mcp',

      // The PDF link an agent gives to the user: authorized by its signed token, which expires
      'GET /api/delivery-note-downloads/:token',
      'GET /api/invoice-downloads/:token',

      // Stripe stuff
      'POST /api/stripe/webhook',

      // The phone that scanned the QR code of a capture: authorized by the secret token of the link
      'GET /api/captures/:token',
      'POST /api/captures/:token/files',
      'POST /api/captures/:token/complete',
    ];

    // Excluding auth routes that are managed by better-auth
    const authRoutesPrefix = '/api/auth';

    const routes = inspectRoutes(app)
      .filter(route => !route.isMiddleware)
      .filter(route => !publicRoutes.includes(`${route.method} ${route.path}`))
      .filter(route => !route.path.startsWith(authRoutesPrefix));

    for (const route of routes) {
      const response = await app.request(
        setValidParams(route.path),
        {
          method: route.method,
        },
      );

      expect(response.status).to.eql(
        401,
        `Route ${route.method} ${route.path} did not return 401 when not authenticated`,
      );
      expect(await response.json()).to.eql({
        error: {
          message: 'Unauthorized',
          code: 'auth.unauthorized',
        },
      });
    }
  });
});
