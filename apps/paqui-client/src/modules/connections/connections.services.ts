import { apiClient } from '../shared/http/api-client';

export type ConnectionAccess = 'full' | 'read';

/** An app the user signed in to Paqui from, such as ChatGPT or Claude. */
export type Connection = {
  id: string;
  name: string;
  access: ConnectionAccess;
  createdAt: string;
  lastUsedAt: string | null;
};

/** The parameters of the consent page, as the app wrote them in the address. */
export type AuthorizationRequest = Record<string, string>;

export async function fetchConnections() {
  return apiClient<{ connections: Connection[] }>({ path: '/api/oauth/connections', method: 'GET' });
}

export async function deleteConnection({ connectionId }: { connectionId: string }) {
  await apiClient({ path: `/api/oauth/connections/${connectionId}`, method: 'DELETE' });
}

export async function fetchAuthorizationRequest({ request }: { request: AuthorizationRequest }) {
  return apiClient<{ client: { name: string; redirectHost: string } }>({
    path: '/api/oauth/authorization',
    method: 'GET',
    query: request,
  });
}

export async function answerAuthorizationRequest({ request, decision }: {
  request: AuthorizationRequest;
  decision: { approved: true; access: ConnectionAccess } | { approved: false };
}) {
  return apiClient<{ redirectUrl: string }>({
    path: '/api/oauth/authorization',
    method: 'POST',
    body: { request, decision },
  });
}
