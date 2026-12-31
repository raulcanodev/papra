import type { ToolDefinition, ToolRisk } from '@paqui/tool-catalog';
import type { PaquiApiClient } from '../api.js';
import { toolCatalog } from '@paqui/tool-catalog';
import { z } from 'zod';
import { uploadDocumentAction } from './documents.js';

/** Something that can be done in Paqui. Programs never see this list: they find each action with `paqui_find`. */
export interface Action {
  name: string;
  title: string;
  description: string;
  risk: ToolRisk;
  input: z.ZodRawShape;
  run: (input: Record<string, unknown>, client: PaquiApiClient) => Promise<unknown>;
}

const organizationIdShape = {
  organizationId: z.string().min(1).describe('Paqui organization ID. Use list_organizations when it is not known.'),
};

/** The catalog is shared with the in-app assistant. Here the organization is one more thing to fill in. */
function toAction(tool: ToolDefinition): Action {
  const { name, title, description, risk } = tool;

  if (tool.scope === 'global') {
    return { name, title, description, risk, input: tool.input, run: (input, client) => tool.run(input, { api: client }) };
  }

  return {
    name,
    title,
    description,
    risk,
    input: { ...organizationIdShape, ...tool.input },
    run: ({ organizationId, ...input }, client) => tool.run(input, { api: client, organizationId: organizationId as string }),
  };
}

const connectionContextAction: Action = {
  name: 'get_connection_context',
  title: 'Get Paqui connection context',
  description: 'Verify the access to Paqui and return its name and permissions: whether it can change things or only read.',
  risk: 'read',
  input: {},
  run: async (_input, client) => ({ apiKey: await client.authenticate() }),
};

const remoteActions: readonly Action[] = [connectionContextAction, ...toolCatalog.map(toAction)];
const localActions: readonly Action[] = [...remoteActions, uploadDocumentAction];

export function getActions({ enableLocalFileTools = false }: { enableLocalFileTools?: boolean }): readonly Action[] {
  return enableLocalFileTools ? localActions : remoteActions;
}
