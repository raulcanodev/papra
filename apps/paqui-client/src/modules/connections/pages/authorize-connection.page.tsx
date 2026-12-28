import type { Component } from 'solid-js';
import type { AuthorizationRequest, ConnectionAccess } from '../connections.services';
import { A, useSearchParams } from '@solidjs/router';
import { useMutation, useQuery } from '@tanstack/solid-query';
import { createSignal, Match, Show, Switch } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { ChoiceCards } from '@/modules/onboarding/components/onboarding-fields';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { Button } from '@/modules/ui/components/button';
import { useCurrentUser } from '@/modules/users/composables/useCurrentUser';
import { answerAuthorizationRequest, fetchAuthorizationRequest } from '../connections.services';

/** Where ChatGPT, Claude and the like send the user to ask for access to their Paqui. */
export const AuthorizeConnectionPage: Component = () => {
  const { t } = useI18n();
  const { user } = useCurrentUser();
  const { getErrorMessage } = useI18nApiErrors({ t });
  const [searchParams] = useSearchParams();
  const [getAccess, setAccess] = createSignal<ConnectionAccess>('full');

  const getRequest = (): AuthorizationRequest => Object.fromEntries(
    Object.entries(searchParams).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );

  const query = useQuery(() => ({
    queryKey: ['oauth-authorization', getRequest()],
    queryFn: () => fetchAuthorizationRequest({ request: getRequest() }),
    retry: false,
  }));

  const answerMutation = useMutation(() => ({
    mutationFn: (decision: { approved: true; access: ConnectionAccess } | { approved: false }) => answerAuthorizationRequest({ request: getRequest(), decision }),
    onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl),
  }));

  // Stays busy while the browser goes back to the app
  const isAnswering = () => answerMutation.isPending || answerMutation.isSuccess;

  return (
    <div class="min-h-svh flex items-center justify-center bg-background px-4 py-12">
      <div class="w-full max-w-md">
        <img src="/logo.svg" alt="" width="48" height="48" class="size-12 [image-rendering:pixelated]" />

        <Switch fallback={<div class="mt-6 i-tabler-loader-2 size-5 animate-spin text-muted-foreground" />}>
          <Match when={query.error}>
            {error => (
              <div class="mt-6">
                <h1 class="text-2xl font-semibold tracking-tight">{t('connections.authorize.invalid.title')}</h1>
                <p class="mt-2 text-sm text-muted-foreground">{getErrorMessage({ error: error() })}</p>
                <Button as={A} href="/" variant="outline" class="mt-6">{t('connections.authorize.invalid.cta')}</Button>
              </div>
            )}
          </Match>

          <Match when={query.data?.client}>
            {client => (
              <div class="mt-6">
                <h1 class="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{t('connections.authorize.title', { name: client().name })}</h1>
                <p class="mt-2 text-sm text-muted-foreground">{t('connections.authorize.description', { email: user.email })}</p>

                <div class="mt-6">
                  <ChoiceCards
                    value={getAccess()}
                    onChange={setAccess}
                    disabled={isAnswering()}
                    options={[
                      { id: 'full', icon: 'i-tabler-wand', title: t('connections.authorize.full.title'), description: t('connections.authorize.full.description') },
                      { id: 'read', icon: 'i-tabler-eye', title: t('connections.authorize.read.title'), description: t('connections.authorize.read.description') },
                    ]}
                  />
                </div>

                <p class="mt-6 text-sm text-muted-foreground">
                  {t('connections.authorize.destination')}
                  {' '}
                  <span class="font-medium text-foreground [overflow-wrap:anywhere]">{client().redirectHost}</span>
                  {'. '}
                  {t('connections.authorize.warning')}
                </p>

                <Show when={answerMutation.error}>
                  {error => <p role="alert" class="mt-4 text-sm text-destructive">{getErrorMessage({ error: error() })}</p>}
                </Show>

                <div class="mt-6 flex justify-end gap-2">
                  <Button variant="ghost" disabled={isAnswering()} onClick={() => answerMutation.mutate({ approved: false })}>
                    {t('connections.authorize.deny')}
                  </Button>
                  <Button variant="primary" isLoading={isAnswering()} onClick={() => answerMutation.mutate({ approved: true, access: getAccess() })}>
                    {t('connections.authorize.approve')}
                  </Button>
                </div>
              </div>
            )}
          </Match>
        </Switch>
      </div>
    </div>
  );
};
