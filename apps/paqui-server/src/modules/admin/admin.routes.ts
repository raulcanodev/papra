import type { RouteDefinitionContext } from '../app/server.types';
import { registerAdminAiUsageRoutes } from '../ai-usage/ai-usage.routes';
import { registerAdminBillingRoutes } from '../billing/billing.routes';
import { registerAdminFeatureFlagsRoutes } from '../feature-flags/admin/feature-flags.admin.routes';
import { registerAnalyticsRoutes } from './analytics/analytics.routes';
import { registerAdminGestoriasRoutes } from './gestorias/gestorias.admin.routes';
import { registerOrganizationManagementRoutes } from './organizations/organizations.routes';
import { registerUserManagementRoutes } from './users/users.routes';
import { registerAdminVerifactuRoutes } from './verifactu/verifactu.admin.routes';

export function registerAdminRoutes(context: RouteDefinitionContext) {
  registerAnalyticsRoutes(context);
  registerUserManagementRoutes(context);
  registerOrganizationManagementRoutes(context);
  registerAdminFeatureFlagsRoutes(context);
  registerAdminVerifactuRoutes(context);
  registerAdminGestoriasRoutes(context);
  registerAdminAiUsageRoutes(context);
  registerAdminBillingRoutes(context);
}
