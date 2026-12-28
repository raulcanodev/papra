import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath, withQuery } from '../request';
import { defineOrganizationTool } from '../tool-definition';
import { dayFilterSchema } from './schemas';

export const businessTools = [
  defineOrganizationTool({
    name: 'get_business_summary',
    title: 'Get business summary',
    description: 'How the business did in ANY period: billed (base, VAT, total), collected, still unpaid, expenses by category, profit, best customers and suppliers. Answers "how much did we bill last month?", "how much did we spend in March?" or, with contactId, "how much has this customer bought this year?". Work out the dates from today and call it twice to compare two periods. Never add up invoices by hand. Amounts are in minor units (cents); base amounts have no VAT.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: {
      from: dayFilterSchema('First day of the period, included'),
      to: dayFilterSchema('Last day of the period, included'),
      contactId: z.string().trim().min(1).optional().describe('Only what was sold to, or bought from, this contact'),
    },
    run: ({ from, to, contactId }, { api, organizationId }) => api.request('GET', withQuery(organizationPath(organizationId, '/dashboard/summary'), { from, to, contactId })),
  }),
  defineOrganizationTool({
    name: 'get_yearly_metrics',
    title: 'Get yearly metrics',
    description: 'The figures of a whole year month by month against the previous one: revenue, number of invoices, profit, what customers still owe and how much of it is overdue, best customers and sales by representative. Use it for trends; use get_business_summary for a precise period. Amounts are in minor units (cents).',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.INVOICES.READ,
    input: { year: z.number().int().min(2000).max(2100).optional().describe('The current year when omitted') },
    run: ({ year }, { api, organizationId }) => api.request('GET', withQuery(organizationPath(organizationId, '/dashboard/metrics'), { year })),
  }),
];
