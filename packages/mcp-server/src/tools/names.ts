import type { ToolRisk } from '@paqui/tool-catalog';

/**
 * What programs see are these few names, which never change. ChatGPT and the like keep the list they read when they
 * connected, so the actions of Paqui stay in the server: a new one is found at once, without connecting again.
 *
 * Do not rename these, add others or change what they take: everybody would have to connect again.
 */
export const FIND_TOOL = 'paqui_find';

/** One for each risk, so people can always allow reading and still be asked before an invoice is issued. */
export const RUN_TOOLS = {
  read: 'paqui_read',
  write: 'paqui_write',
  send: 'paqui_send',
  delete: 'paqui_delete',
} as const satisfies Record<ToolRisk, string>;
