import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath } from '../request';
import { defineOrganizationTool } from '../tool-definition';

export const teamTools = [
  defineOrganizationTool({
    name: 'list_team_members',
    title: 'List team members',
    description: 'List who has access to the organization, with their role (owner, admin or member).',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.READ,
    run: (_input, { api, organizationId }) => api.request('GET', organizationPath(organizationId, '/members')),
  }),
  defineOrganizationTool({
    name: 'list_team_invitations',
    title: 'List team invitations',
    description: 'List the people invited to the organization and whether they accepted. Only for owners and admins.',
    risk: 'read',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.READ,
    run: (_input, { api, organizationId }) => api.request('GET', organizationPath(organizationId, '/members/invitations')),
  }),
  defineOrganizationTool({
    name: 'invite_team_member',
    title: 'Invite team member',
    description: 'Invite someone to the organization by email. They get a real email and, once they accept, ACCESS TO ALL the data of the business: confirm the address and the role with the user.',
    risk: 'destructive',
    permission: API_KEY_PERMISSIONS.ORGANIZATIONS.UPDATE,
    input: {
      email: z.string().trim().email(),
      role: z.enum(['admin', 'member']).default('member').describe('admin can also manage the team and the settings'),
    },
    run: ({ email, role }, { api, organizationId }) => api.request('POST', organizationPath(organizationId, '/members/invitations'), { email, role }),
  }),
];
