import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath, segment, withoutUndefined, withQuery } from '../request';
import { defineOrganizationTool } from '../tool-definition';
import { quantityToMillis } from '../units';
import { idSchema, isoDateSchema, optionalText } from './schemas';

const lineSchema = z.object({
  productId: z.string().trim().min(1).nullable().optional().describe('Catalog product: its price is used when the note is invoiced'),
  description: z.string().trim().min(1).max(500),
  quantity: z.number().positive().max(1_000_000).default(1),
});

const fields = {
  customerId: idSchema('Contact ID of the customer'),
  number: z.string().trim().max(60).nullable().optional().describe('Number of the delivery note, when it has one'),
  date: isoDateSchema('Day of the delivery'),
  notes: optionalText(5_000),
  items: z.array(lineSchema).min(1).max(200),
};

type Line = z.infer<typeof lineSchema>;
type DeliveryNote = { customerId: string; number: string | null; date: string; notes: string | null; documentId: string | null; items: { productId: string | null; writtenText?: string | null; description: string; quantityMillis: number }[] };

const toApiItem = ({ productId, description, quantity }: Line) => ({ productId: productId ?? null, description, quantityMillis: quantityToMillis(quantity) });
const notePath = (organizationId: string, deliveryNoteId: string) => organizationPath(organizationId, `/delivery-notes/${segment(deliveryNoteId)}`);
const noteIdInput = { deliveryNoteId: idSchema('Delivery note ID') };

export const deliveryNoteTools = [
  defineOrganizationTool({
    name: 'list_delivery_notes',
    title: 'List delivery notes',
    description: 'List what was delivered to customers (albaranes). pending = still to be invoiced, invoiced = already on an invoice.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: {
      status: z.enum(['pending', 'invoiced']).optional(),
      customerId: z.string().trim().min(1).optional(),
    },
    run: ({ status, customerId }, { api, organizationId }) => api.request('GET', withQuery(organizationPath(organizationId, '/delivery-notes'), { status, customerId })),
  }),
  defineOrganizationTool({
    name: 'get_delivery_note',
    title: 'Get delivery note',
    description: 'Get one delivery note (albarán) with its lines and customer. Quantities are in thousandths (1000 = 1).',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: noteIdInput,
    run: ({ deliveryNoteId }, { api, organizationId }) => api.request('GET', notePath(organizationId, deliveryNoteId)),
  }),
  defineOrganizationTool({
    name: 'get_delivery_note_download_link',
    title: 'Get delivery note PDF link to print',
    description: 'Get a link to the PDF of a delivery note (albarán), to print it or keep it: no prices, and the boxes for the carrier and the customer to sign. It works for 15 minutes without signing in, for whoever has it: give it to the user, not to anyone else. Nothing here reaches a printer: tell the user to open the link and print it from there.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: noteIdInput,
    run: ({ deliveryNoteId }, { api, organizationId }) => api.request('POST', `${notePath(organizationId, deliveryNoteId)}/download-link`),
  }),
  defineOrganizationTool({
    name: 'create_delivery_note',
    title: 'Create delivery note',
    description: 'Record a delivery to a customer (albarán). It carries no prices: they come from the catalog or the customer price list when it is invoiced.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.CREATE,
    input: fields,
    run: ({ items, ...note }, { api, organizationId }) => api.request('POST', organizationPath(organizationId, '/delivery-notes'), { ...note, items: items.map(toApiItem) }),
  }),
  defineOrganizationTool({
    name: 'update_delivery_note',
    title: 'Update delivery note',
    description: 'Change a delivery note that is not invoiced yet. Only the fields you pass change; items REPLACE all the lines.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: {
      ...noteIdInput,
      customerId: fields.customerId.optional(),
      number: fields.number,
      date: fields.date.optional(),
      notes: fields.notes,
      items: fields.items.optional(),
    },
    run: async ({ deliveryNoteId, items, ...changes }, { api, organizationId }) => {
      const path = notePath(organizationId, deliveryNoteId);
      const { deliveryNote } = await api.request<{ deliveryNote: DeliveryNote }>('GET', path);

      return api.request('PUT', path, {
        customerId: deliveryNote.customerId,
        number: deliveryNote.number,
        date: deliveryNote.date,
        notes: deliveryNote.notes,
        documentId: deliveryNote.documentId,
        ...withoutUndefined(changes),
        items: items === undefined
          ? deliveryNote.items.map(({ productId, writtenText, description, quantityMillis }) => ({ productId, writtenText, description, quantityMillis }))
          : items.map(toApiItem),
      });
    },
  }),
  defineOrganizationTool({
    name: 'delete_delivery_note',
    title: 'Delete delivery note',
    description: 'Delete a delivery note that is not on an invoice.',
    risk: 'delete',
    permission: API_KEY_PERMISSIONS.INVOICES.DELETE,
    input: noteIdInput,
    run: ({ deliveryNoteId }, { api, organizationId }) => api.request('DELETE', notePath(organizationId, deliveryNoteId)),
  }),
  defineOrganizationTool({
    name: 'invoice_delivery_notes',
    title: 'Invoice delivery notes',
    description: 'Turn pending delivery notes into DRAFT invoices, one per customer, with the prices of the catalog or of the customer price list. Typical at the end of the month. Review the drafts with the user before issuing them.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.CREATE,
    input: { deliveryNoteIds: z.array(idSchema('Delivery note ID')).min(1).max(100) },
    run: ({ deliveryNoteIds }, { api, organizationId }) => api.request('POST', organizationPath(organizationId, '/delivery-notes/invoice'), { deliveryNoteIds }),
  }),
];
