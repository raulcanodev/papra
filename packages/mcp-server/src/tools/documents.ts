import type { Action } from './actions.js';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import { apiPathSegment } from './shared.js';

const input = {
  organizationId: z.string().min(1),
  filePath: z.string().min(1).describe('Absolute or working-directory-relative local file path'),
  fileName: z.string().min(1).optional().describe('Optional name sent to Paqui'),
  mimeType: z.string().min(1).optional(),
};

// The only action that is not in the shared catalog: it reads a path on the machine running the server,
// so it exists for the local (stdio) transport only.
export const uploadDocumentAction: Action = {
  name: 'upload_document',
  title: 'Upload local document',
  description: 'Upload a file from the local machine to a Paqui organization. Confirm the file and organization first.',
  risk: 'write',
  input,
  run: async (values, client) => {
    const { organizationId, filePath, fileName, mimeType } = z.object(input).parse(values);
    const bytes = await readFile(filePath);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: mimeType ?? 'application/octet-stream' }), fileName ?? basename(filePath));
    return client.requestForm('POST', `/api/organizations/${apiPathSegment(organizationId)}/documents`, form);
  },
};
