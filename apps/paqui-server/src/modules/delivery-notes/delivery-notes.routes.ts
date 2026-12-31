import type { Context, RouteDefinitionContext } from '../app/server.types';
import { z } from 'zod';
import { requireAuthentication } from '../app/auth/auth.middleware';
import { getUser } from '../app/auth/auth.models';
import { getServerBaseUrl } from '../config/config.models';
import { organizationIdSchema } from '../organizations/organization.schemas.legacy';
import { createOrganizationsRepository } from '../organizations/organizations.repository';
import { ensureUserIsInOrganization } from '../organizations/organizations.usecases';
import { createDownloadToken, readDownloadToken } from '../shared/download-links/download-links.models';
import { legacyValidateJsonBody, legacyValidateParams, legacyValidateQuery } from '../shared/validation/validation.legacy';
import { createDeliveryNoteDownloadLinkInvalidError, createDeliveryNoteNotFoundError } from './delivery-notes.errors';
import { readDeliveryNote } from './delivery-notes.reading';
import { createDeliveryNotesRepository } from './delivery-notes.repository';
import { deliveryNoteDraftSchema, deliveryNoteIdSchema, deliveryNoteListQuerySchema, deliveryNoteReadingBodySchema, deliveryNotesInvoiceBodySchema } from './delivery-notes.schemas';
import { invoiceDeliveryNotes, renderDeliveryNote } from './delivery-notes.usecases';

const DELIVERY_NOTE_DOWNLOAD_PATH = '/api/delivery-note-downloads';

const organizationParamsSchema = z.object({ organizationId: organizationIdSchema });
const deliveryNoteParamsSchema = z.object({ organizationId: organizationIdSchema, deliveryNoteId: deliveryNoteIdSchema });

// Delivery notes come before the invoice they end up on: they share the invoices permissions
export function registerDeliveryNotesRoutes(context: RouteDefinitionContext) {
  setupListDeliveryNotesRoute(context);
  // Before the delivery note routes: "read" and "invoice" are not ids
  setupReadDeliveryNoteRoute(context);
  setupInvoiceDeliveryNotesRoute(context);
  setupGetDeliveryNoteRoute(context);
  setupDeliveryNotePdfRoute(context);
  setupDeliveryNoteDownloadLinkRoutes(context);
  setupCreateDeliveryNoteRoute(context);
  setupUpdateDeliveryNoteRoute(context);
  setupDeleteDeliveryNoteRoute(context);
}

async function authorizeMember({ db, userId, organizationId }: { db: RouteDefinitionContext['db']; userId: string; organizationId: string }) {
  await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository: createOrganizationsRepository({ db }) });
}

function setupListDeliveryNotesRoute({ app, db }: RouteDefinitionContext) {
  app.get(
    '/api/organizations/:organizationId/delivery-notes',
    requireAuthentication({ apiKeyPermissions: ['invoices:read'] }),
    legacyValidateParams(organizationParamsSchema),
    legacyValidateQuery(deliveryNoteListQuerySchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const { status, customerId } = context.req.valid('query');

      await authorizeMember({ db, userId, organizationId });

      return context.json(await createDeliveryNotesRepository({ db }).listDeliveryNotes({ organizationId, status, customerId }));
    },
  );
}

function setupGetDeliveryNoteRoute({ app, db }: RouteDefinitionContext) {
  app.get(
    '/api/organizations/:organizationId/delivery-notes/:deliveryNoteId',
    requireAuthentication({ apiKeyPermissions: ['invoices:read'] }),
    legacyValidateParams(deliveryNoteParamsSchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, deliveryNoteId } = context.req.valid('param');

      await authorizeMember({ db, userId, organizationId });

      const { deliveryNote } = await createDeliveryNotesRepository({ db }).getDeliveryNote({ organizationId, deliveryNoteId });

      if (!deliveryNote) {
        throw createDeliveryNoteNotFoundError();
      }

      return context.json({ deliveryNote });
    },
  );
}

// The paper to print and hand with the goods, for the carrier and the customer to sign
function setupDeliveryNotePdfRoute({ app, db }: RouteDefinitionContext) {
  app.get(
    '/api/organizations/:organizationId/delivery-notes/:deliveryNoteId/pdf',
    requireAuthentication({ apiKeyPermissions: ['invoices:read'] }),
    legacyValidateParams(deliveryNoteParamsSchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, deliveryNoteId } = context.req.valid('param');

      await authorizeMember({ db, userId, organizationId });

      return respondWithPdf({ context, ...await renderDeliveryNote({ db, organizationId, deliveryNoteId }) });
    },
  );
}

// A link anyone can open for a few minutes: agents cannot hand over a file, they hand over where to open it and print it
function setupDeliveryNoteDownloadLinkRoutes({ app, db, config }: RouteDefinitionContext) {
  app.post(
    '/api/organizations/:organizationId/delivery-notes/:deliveryNoteId/download-link',
    requireAuthentication({ apiKeyPermissions: ['invoices:read'] }),
    legacyValidateParams(deliveryNoteParamsSchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, deliveryNoteId } = context.req.valid('param');

      await authorizeMember({ db, userId, organizationId });

      const { deliveryNote } = await createDeliveryNotesRepository({ db }).getDeliveryNote({ organizationId, deliveryNoteId });

      if (!deliveryNote) {
        throw createDeliveryNoteNotFoundError();
      }

      const { token, expiresAt } = createDownloadToken({ purpose: 'delivery-note-download', organizationId, resourceId: deliveryNoteId, secret: config.auth.secret });
      const { serverBaseUrl } = getServerBaseUrl({ config });

      return context.json({ url: `${serverBaseUrl}${DELIVERY_NOTE_DOWNLOAD_PATH}/${token}`, expiresAt });
    },
  );

  app.get(`${DELIVERY_NOTE_DOWNLOAD_PATH}/:token`, async (context) => {
    const link = readDownloadToken({ token: context.req.param('token'), purpose: 'delivery-note-download', secret: config.auth.secret });

    if (link === null) {
      throw createDeliveryNoteDownloadLinkInvalidError();
    }

    return respondWithPdf({ context, ...await renderDeliveryNote({ db, organizationId: link.organizationId, deliveryNoteId: link.resourceId }) });
  });
}

// Shown in the browser, one click away from printing it
function respondWithPdf({ context, pdf, filename }: { context: Context; pdf: Uint8Array; filename: string }) {
  return context.body(new Uint8Array(pdf), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
  });
}

function setupCreateDeliveryNoteRoute({ app, db }: RouteDefinitionContext) {
  app.post(
    '/api/organizations/:organizationId/delivery-notes',
    requireAuthentication({ apiKeyPermissions: ['invoices:create'] }),
    legacyValidateParams(organizationParamsSchema),
    legacyValidateJsonBody(deliveryNoteDraftSchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');

      await authorizeMember({ db, userId, organizationId });

      return context.json(await createDeliveryNotesRepository({ db }).createDeliveryNote({ organizationId, draft: context.req.valid('json') }), 201);
    },
  );
}

function setupUpdateDeliveryNoteRoute({ app, db }: RouteDefinitionContext) {
  app.put(
    '/api/organizations/:organizationId/delivery-notes/:deliveryNoteId',
    requireAuthentication({ apiKeyPermissions: ['invoices:update'] }),
    legacyValidateParams(deliveryNoteParamsSchema),
    legacyValidateJsonBody(deliveryNoteDraftSchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, deliveryNoteId } = context.req.valid('param');

      await authorizeMember({ db, userId, organizationId });

      return context.json(await createDeliveryNotesRepository({ db }).updateDeliveryNote({ organizationId, deliveryNoteId, draft: context.req.valid('json') }));
    },
  );
}

function setupDeleteDeliveryNoteRoute({ app, db }: RouteDefinitionContext) {
  app.delete(
    '/api/organizations/:organizationId/delivery-notes/:deliveryNoteId',
    requireAuthentication({ apiKeyPermissions: ['invoices:delete'] }),
    legacyValidateParams(deliveryNoteParamsSchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, deliveryNoteId } = context.req.valid('param');

      await authorizeMember({ db, userId, organizationId });
      await createDeliveryNotesRepository({ db }).deleteDeliveryNote({ organizationId, deliveryNoteId });

      return context.body(null, 204);
    },
  );
}

// The photo is uploaded first as a document of the organization, then read here: nothing is saved until the user confirms
function setupReadDeliveryNoteRoute({ app, db, config, documentsStorageService }: RouteDefinitionContext) {
  app.post(
    '/api/organizations/:organizationId/delivery-notes/read',
    requireAuthentication({ apiKeyPermissions: ['invoices:create'] }),
    legacyValidateParams(organizationParamsSchema),
    legacyValidateJsonBody(deliveryNoteReadingBodySchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const { documentId } = context.req.valid('json');

      await authorizeMember({ db, userId, organizationId });

      return context.json({ reading: await readDeliveryNote({ db, config, documentsStorageService, organizationId, documentId }) });
    },
  );
}

function setupInvoiceDeliveryNotesRoute({ app, db }: RouteDefinitionContext) {
  app.post(
    '/api/organizations/:organizationId/delivery-notes/invoice',
    requireAuthentication({ apiKeyPermissions: ['invoices:create'] }),
    legacyValidateParams(organizationParamsSchema),
    legacyValidateJsonBody(deliveryNotesInvoiceBodySchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const { deliveryNoteIds } = context.req.valid('json');

      await authorizeMember({ db, userId, organizationId });

      return context.json(await invoiceDeliveryNotes({ db, organizationId, deliveryNoteIds, userId }), 201);
    },
  );
}
