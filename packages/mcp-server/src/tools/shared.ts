import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { PaquiApiError } from '../api.js';

export function toolResult(data: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: normalizeStructuredContent(data),
  };
}

export function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

export async function runTool({ operation, isRead }: { operation: () => Promise<unknown>; isRead: boolean }): Promise<CallToolResult> {
  try {
    return toolResult(await operation());
  }
  catch (error) {
    if (error instanceof PaquiApiError) {
      return errorResult(`Paqui API error (${error.status}): ${error.message}`);
    }

    if (error instanceof Error && error.name === 'TimeoutError') {
      // It may have got there, so a change is not repeated blindly: it could be a second invoice
      return errorResult(isRead ? 'Paqui took too long to answer. Try again.' : 'Paqui took too long to answer, and the change may have been made. Check it before trying again.');
    }

    return errorResult(error instanceof Error ? error.message : 'Unknown Paqui MCP error');
  }
}

export function apiPathSegment(value: string): string {
  return encodeURIComponent(value);
}

function normalizeStructuredContent(data: unknown): Record<string, unknown> {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }

  return { result: data };
}
