import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath, pick, segment, withoutUndefined, withQuery } from '../request';
import { defineOrganizationTool } from '../tool-definition';
import { dayFilterSchema, idSchema } from './schemas';

const DAY_MS = 24 * 60 * 60 * 1_000;

const SETTINGS_KEYS = ['emailRemindersEnabled', 'reminderEmail', 'reminderDaysBefore', 'readIntakeEmailAttachments'] as const;

type Instalment = { status: string; dueDate: string; amountMinor: number };

export const dueDateTools = [
  defineOrganizationTool({
    name: 'list_due_dates',
    title: 'List due dates',
    description: 'What is to be collected (receivable: customers owe us) and to be paid (payable: we owe suppliers), by due date, one row per instalment with the contact and the invoice number. Answers "who owes me money?", "what is overdue?" or "what do I have to pay this week?". Amounts are in minor units (cents).',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: {
      direction: z.enum(['receivable', 'payable']).optional().describe('receivable = cobros, payable = pagos. Both when omitted'),
      status: z.enum(['pending', 'paid', 'returned']).optional().describe('returned = the bank sent the charge back'),
      from: dayFilterSchema('First due day, included').optional(),
      to: dayFilterSchema('Last due day, included. For what is overdue, pass yesterday with status pending').optional(),
    },
    run: async ({ direction, status, from, to }, { api, organizationId }) => {
      // The API excludes the end of the range
      const until = to === undefined ? undefined : new Date(Date.parse(to) + DAY_MS).toISOString();
      const { instalments } = await api.request<{ instalments: Instalment[] }>('GET', withQuery(organizationPath(organizationId, '/due-dates'), { direction, from, to: until }));
      const matching = instalments.filter(instalment => status === undefined || instalment.status === status);

      return { dueDates: matching, count: matching.length, totalMinor: matching.reduce((sum, { amountMinor }) => sum + amountMinor, 0) };
    },
  }),
  defineOrganizationTool({
    name: 'set_due_date_status',
    title: 'Set due date status',
    description: 'Mark ONE instalment as paid, returned by the bank or pending again. The invoice becomes paid once all its instalments are. For an invoice paid at once use mark_invoice_paid.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: {
      dueDateId: idSchema('Instalment ID from list_due_dates'),
      status: z.enum(['pending', 'paid', 'returned']),
    },
    run: ({ dueDateId, status }, { api, organizationId }) => api.request('PATCH', organizationPath(organizationId, `/due-dates/${segment(dueDateId)}/status`), { status }),
  }),
  defineOrganizationTool({
    name: 'get_reminder_settings',
    title: 'Get reminder settings',
    description: 'Get whether due dates are reminded by email, to whom and how many days before.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    run: (_input, { api, organizationId }) => api.request('GET', organizationPath(organizationId, '/due-dates/settings')),
  }),
  defineOrganizationTool({
    name: 'update_reminder_settings',
    title: 'Update reminder settings',
    description: 'Change the reminders of due dates. Only the fields you pass change. They are sent to the business, never to its customers.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.INVOICES.UPDATE,
    input: {
      emailRemindersEnabled: z.boolean().optional(),
      reminderEmail: z.string().trim().email().nullable().optional().describe('null sends them to the owner'),
      reminderDaysBefore: z.number().int().min(0).max(30).optional(),
      readIntakeEmailAttachments: z.boolean().optional().describe('Read automatically the invoices that arrive by email'),
    },
    run: async (changes, { api, organizationId }) => {
      const path = organizationPath(organizationId, '/due-dates/settings');
      const { settings } = await api.request<{ settings: Record<string, unknown> }>('GET', path);

      return api.request('PUT', path, { ...pick(settings, SETTINGS_KEYS), ...withoutUndefined(changes) });
    },
  }),
];
