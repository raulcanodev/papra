import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SETUP_GUIDE } from './setup-guide.js';

export function registerPrompts(server: McpServer): void {
  server.registerPrompt('setup', {
    title: 'Set up Paqui',
    description: 'Leave Paqui ready to invoice, with what you know about the business',
  }, () => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Help me set up Paqui. ${SETUP_GUIDE}` } }],
  }));
}
