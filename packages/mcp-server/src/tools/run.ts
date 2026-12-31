import type { ToolRisk } from '@paqui/tool-catalog';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { PaquiApiClient } from '../api.js';
import type { Action } from './actions.js';
import { z } from 'zod';
import { getInputSchema } from './find.js';
import { FIND_TOOL, RUN_TOOLS } from './names.js';
import { errorResult, runTool } from './shared.js';

/** What came and is not in what the action takes, at any depth: `items.0.price`. Zod drops it without a word. */
function findUnknownFields({ input, parsed, path = '' }: { input: unknown; parsed: unknown; path?: string }): string[] {
  if (typeof input !== 'object' || input === null || typeof parsed !== 'object' || parsed === null) {
    return [];
  }

  return Object.entries(input).flatMap(([key, value]) => {
    const field = path === '' ? key : `${path}.${key}`;
    return Object.hasOwn(parsed, key) ? findUnknownFields({ input: value, parsed: (parsed as Record<string, unknown>)[key], path: field }) : [field];
  });
}

/**
 * Runs an action. Everything that can be wrong is said before anything is done, with how to do it right.
 * With `risk`, the action has to be of that one: what people allowed for reading is never a way to change something.
 */
export async function runAction({ actions, name, risk, input, client }: { actions: readonly Action[]; name: string; risk?: ToolRisk; input: Record<string, unknown>; client: PaquiApiClient }): Promise<CallToolResult> {
  const action = actions.find(candidate => candidate.name === name);

  if (!action) {
    return errorResult(`There is no action called ${name}. Find it with ${FIND_TOOL}.`);
  }

  if (risk !== undefined && action.risk !== risk) {
    return errorResult(`Nothing was done: ${name} only runs with ${RUN_TOOLS[action.risk]}.`);
  }

  const parsed = z.object(action.input).safeParse(input);
  const issues = parsed.success ? [] : parsed.error.issues.map(({ path, message }) => `${path.join('.') || 'input'}: ${message}`);
  const unknownFields = parsed.success ? findUnknownFields({ input, parsed: parsed.data }) : Object.keys(input).filter(key => !Object.hasOwn(action.input, key));
  const problems = [...issues, ...unknownFields.map(field => `${field}: it does not exist`)];

  if (!parsed.success || problems.length > 0) {
    return errorResult(`Nothing was done: the input of ${name} is not right. ${problems.join('; ')}\n\nIt takes: ${JSON.stringify(getInputSchema(action))}`);
  }

  return runTool({ operation: async () => action.run(parsed.data, client), isRead: action.risk === 'read' });
}
