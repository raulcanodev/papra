import type { RouteDefinitionContext } from '../app/server.types';
import { z } from 'zod';
import { requireAuthentication } from '../app/auth/auth.middleware';
import { getUser } from '../app/auth/auth.models';
import { organizationIdSchema } from '../organizations/organization.schemas.legacy';
import { createOrganizationsRepository } from '../organizations/organizations.repository';
import { ensureUserIsInOrganization } from '../organizations/organizations.usecases';
import { legacyValidateParams, legacyValidateQuery } from '../shared/validation/validation.legacy';
import { createBusinessSummaryRepository } from './business-summary.repository';
import { createDashboardRepository } from './dashboard.repository';

export function registerDashboardRoutes(context: RouteDefinitionContext) {
  setupGetDashboardMetricsRoute(context);
  setupGetBusinessSummaryRoute(context);
}

function setupGetDashboardMetricsRoute({ app, db }: RouteDefinitionContext) {
  app.get(
    '/api/organizations/:organizationId/dashboard/metrics',
    requireAuthentication({ apiKeyPermissions: ['invoices:read', 'purchases:read'] }),
    legacyValidateParams(z.object({ organizationId: organizationIdSchema })),
    legacyValidateQuery(z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() })),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const { year } = context.req.valid('query');

      await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository: createOrganizationsRepository({ db }) });

      const { metrics } = await createDashboardRepository({ db }).getOrganizationMetrics({ organizationId, year });

      return context.json({ metrics });
    },
  );
}

// Any period, any contact: what answers "how much did we bill last month?" or "how much has Acme bought this year?"
function setupGetBusinessSummaryRoute({ app, db }: RouteDefinitionContext) {
  app.get(
    '/api/organizations/:organizationId/dashboard/summary',
    requireAuthentication({ apiKeyPermissions: ['invoices:read', 'purchases:read'] }),
    legacyValidateParams(z.object({ organizationId: organizationIdSchema })),
    legacyValidateQuery(z.object({
      from: z.string().date(),
      to: z.string().date(),
      contactId: z.string().trim().min(1).max(64).optional(),
    }).refine(({ from, to }) => from <= to, { message: 'The period must end after it starts', path: ['to'] })),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const { from, to, contactId } = context.req.valid('query');

      await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository: createOrganizationsRepository({ db }) });

      const { summary } = await createBusinessSummaryRepository({ db }).getBusinessSummary({ organizationId, from, to, contactId });

      return context.json({ summary });
    },
  );
}
