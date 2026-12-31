import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { ToolRisk } from '@paqui/tool-catalog';
import type { PaquiApiClient } from '../api.js';
import type { Action } from './actions.js';
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { TOOL_RISKS } from '@paqui/tool-catalog';
import { z } from 'zod';
import { findActions } from './find.js';
import { FIND_TOOL, RUN_TOOLS } from './names.js';
import { runAction } from './run.js';
import { errorResult } from './shared.js';

const findInput = z.object({
  query: z.string().max(500).optional().describe('A few words, better in English, or exact names of actions'),
});

// Some programs send an object inside an object as text
const parseJsonText = (value: unknown) => {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    return JSON.parse(value) as unknown;
  }
  catch {
    return value;
  }
};

const runInput = z.object({
  action: z.string().min(1).max(100).describe(`Its exact name, from ${FIND_TOOL}`),
  input: z.preprocess(parseJsonText, z.record(z.unknown())).optional().describe(`What that action takes, as ${FIND_TOOL} says`),
});

// The programs show it when they ask for approval: without it people would approve an identifier
const changeInput = runInput.extend({
  summary: z.string().min(1).max(500).describe('What this will do, in one sentence and in the language of the user, with names, numbers and amounts instead of ids. The user reads it to decide whether to approve it, so it has to be exact: "Emitir la factura de Bar Pepe por 121,00 €".'),
});

const RUNNERS = {
  read: {
    title: 'Consult Paqui',
    description: `Runs an action that only reads: invoices, customers, figures, taxes, documents. Get its name and what it takes from ${FIND_TOOL}.`,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  write: {
    title: 'Create or change something in Paqui',
    description: `Runs an action that creates or changes something that can be changed back, such as a draft invoice, a customer or a price. Get its name and what it takes from ${FIND_TOOL}, and tell the user what will change first.`,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  send: {
    title: 'Issue, send or share from Paqui',
    description: `Runs an action that is final or that reaches other people: issuing an invoice, emailing it, inviting someone. It cannot be taken back. Get its name and what it takes from ${FIND_TOOL}, show the user exactly what will go out and to whom, and wait for their approval.`,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  delete: {
    title: 'Delete from Paqui',
    description: `Runs an action that removes something. Get its name and what it takes from ${FIND_TOOL}, tell the user what will be lost and wait for their approval.`,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
} as const satisfies Record<ToolRisk, Omit<Tool, 'name' | 'inputSchema'>>;

const toInputSchema = (schema: z.ZodObject<z.ZodRawShape>) => toJsonSchemaCompat(schema, { strictUnions: true, pipeStrategy: 'input' }) as Tool['inputSchema'];

const TOOLS: Tool[] = [
  {
    name: FIND_TOOL,
    title: 'Find what can be done in Paqui',
    description: 'Call this first. Finds what can be done in Paqui, the invoicing and back office app of the user (invoices, quotes, expenses, customers, suppliers, products, prices, delivery notes, due dates, taxes, documents, team, settings), with what each action takes and which tool runs it. Search with a few words, better in English, such as `email invoice`, or by exact names, several at once. Without a query, the names of everything. New actions appear at any time, so search before saying that something cannot be done.',
    inputSchema: toInputSchema(findInput),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  ...TOOL_RISKS.map(risk => ({ name: RUN_TOOLS[risk], ...RUNNERS[risk], inputSchema: toInputSchema(risk === 'read' ? runInput : changeInput) })),
];

const describeIssues = ({ issues }: z.ZodError) => issues.map(({ path, message }) => `${path.join('.') || 'arguments'}: ${message}`).join('; ');

export function registerTools({ server, client, actions }: { server: McpServer; client: PaquiApiClient; actions: readonly Action[] }): void {
  // The handlers of the protocol itself: `registerTool` would list every name that can be called
  server.server.registerCapabilities({ tools: {} });
  server.server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOLS }));

  server.server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const { name, arguments: args = {} } = params;

    if (name === FIND_TOOL) {
      const parsed = findInput.safeParse(args);
      return parsed.success
        ? { content: [{ type: 'text' as const, text: findActions({ actions, query: parsed.data.query }) }] }
        : errorResult(describeIssues(parsed.error));
    }

    const risk = TOOL_RISKS.find(candidate => RUN_TOOLS[candidate] === name);

    if (risk === undefined) {
      // Before these few names every action was a tool, and who connected then still calls them so
      return runAction({ actions, name, input: args, client });
    }

    const parsed = (risk === 'read' ? runInput : changeInput).safeParse(args);
    return parsed.success
      ? runAction({ actions, name: parsed.data.action, risk, input: parsed.data.input ?? {}, client })
      : errorResult(`Nothing was done. ${describeIssues(parsed.error)}`);
  });
}
