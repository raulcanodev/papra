import type { ToolDefinition } from './tool-definition';
import { businessTools } from './domains/business';
import { calendarTools } from './domains/calendar';
import { contactTools } from './domains/contacts';
import { deliveryNoteTools } from './domains/delivery-notes';
import { documentTools } from './domains/documents';
import { dueDateTools } from './domains/due-dates';
import { fiscalProfileTools } from './domains/fiscal-profile';
import { invoiceSettingsTools } from './domains/invoice-settings';
import { invoiceTools } from './domains/invoices';
import { organizationTools } from './domains/organizations';
import { priceListTools } from './domains/price-lists';
import { productTools } from './domains/products';
import { purchaseTools } from './domains/purchases';
import { searchTools } from './domains/search';
import { setupTools } from './domains/setup';
import { tagTools } from './domains/tags';
import { taxKnowledgeTools } from './domains/tax-knowledge';
import { taxRateTools } from './domains/tax-rates';
import { taxTools } from './domains/taxes';
import { teamTools } from './domains/team';

export const toolCatalog: readonly ToolDefinition[] = [
  ...organizationTools,
  ...setupTools,
  ...searchTools,
  ...businessTools,
  ...documentTools,
  ...tagTools,
  ...contactTools,
  ...productTools,
  ...priceListTools,
  ...taxRateTools,
  ...invoiceTools,
  ...invoiceSettingsTools,
  ...deliveryNoteTools,
  ...dueDateTools,
  ...purchaseTools,
  ...fiscalProfileTools,
  ...taxTools,
  ...calendarTools,
  ...teamTools,
  ...taxKnowledgeTools,
];

export function getToolByName({ name }: { name: string }): ToolDefinition | undefined {
  return toolCatalog.find(tool => tool.name === name);
}
