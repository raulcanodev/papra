import type { PaquiApiClient } from './api.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPrompts } from './prompts.js';
import { SETUP_GUIDE } from './setup-guide.js';
import { registerTools } from './tools/index.js';

export interface PaquiMcpServerOptions {
  enableLocalFileTools?: boolean;
  serverName?: string;
}

export function createPaquiMcpServer(
  client: PaquiApiClient,
  options: PaquiMcpServerOptions = {},
): McpServer {
  const server = new McpServer({
    name: options.serverName ?? 'paqui',
    version: '0.1.0',
  }, {
    instructions: [
      'Paqui is the invoicing and back office app of a small business. You can run all of it from here: setup, invoices, expenses, customers, products, price lists, delivery notes, due dates, taxes, documents and team.',
      SETUP_GUIDE,
      'For questions about money in a period ("how much last month?") call get_business_summary; to find a given invoice call list_invoices with dates, customer or text, and get_invoice_download_link for its PDF.',
      'Tools return money in minor units (cents) unless they say otherwise: show it as euros. Answer in the language of the user.',
      'Use list_organizations before organization-scoped tools when the target is ambiguous.',
      'Use search_workspace to turn names the user mentions (a customer, a supplier, an invoice number) into IDs; never guess identifiers.',
      'Read current data before changing it.',
      'Ask for confirmation before uploads, edits, removals, issuing or emailing invoices, or other write operations.',
      'For Spanish tax or invoicing questions call get_spanish_tax_reference first, then verify rates, thresholds and deadlines on official sources (AEAT, BOE, Seguridad Social) and get_calendar for current deadlines.',
    ].join(' '),
  });

  registerTools(server, client, options);
  registerPrompts(server);
  return server;
}
