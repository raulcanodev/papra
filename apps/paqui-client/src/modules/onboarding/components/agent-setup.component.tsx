import type { Component } from 'solid-js';
import type { OnboardingStatus } from '../onboarding.services';
import { useNavigate } from '@solidjs/router';
import { useQuery } from '@tanstack/solid-query';
import { For, Show } from 'solid-js';
import { ConnectAgentInstructions, CopyableText } from '@/modules/connections/components/connect-agent.component';
import { fetchConnections } from '@/modules/connections/connections.services';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { fetchFiscalProfile } from '@/modules/invoicing/invoicing.services';
import { queryClient } from '@/modules/shared/query/query-client';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { UserSettingsDropdown } from '@/modules/users/components/user-settings.component';
import { useCurrentUser } from '@/modules/users/composables/useCurrentUser';
import { fetchOnboardingStatus } from '../onboarding.services';

const POLL_INTERVAL_MS = 4_000;

/** The setup done by the agent of the user: how to connect it, what to ask it, and how far it is. */
export const AgentSetup: Component<{ onChooseGuided: (status: OnboardingStatus | undefined) => void }> = (props) => {
  const { t } = useI18n();
  const { user } = useCurrentUser();
  const navigate = useNavigate();

  const connectionsQuery = useQuery(() => ({
    queryKey: ['connections'],
    queryFn: fetchConnections,
    refetchInterval: POLL_INTERVAL_MS,
  }));
  // Its own key: the onboarding gate watches ['onboarding'] and would take the user away before seeing it is done
  const statusQuery = useQuery(() => ({
    queryKey: ['onboarding-agent-progress'],
    queryFn: fetchOnboardingStatus,
    refetchInterval: POLL_INTERVAL_MS,
  }));

  const organization = () => statusQuery.data?.pendingOrganizations[0];
  const profileQuery = useQuery(() => ({
    queryKey: ['onboarding-agent-profile', organization()?.id],
    queryFn: () => fetchFiscalProfile({ organizationId: organization()!.id }),
    enabled: organization() !== undefined,
    refetchInterval: POLL_INTERVAL_MS,
  }));

  const isFinished = () => statusQuery.data !== undefined && statusQuery.data.flow === null;
  const isConnected = () => (connectionsQuery.data?.connections.length ?? 0) > 0;
  const hasFiscalData = () => Boolean(profileQuery.data?.profile?.legalName && profileQuery.data.profile.taxId);

  const progress = () => [
    { label: t('onboarding.agent.progress.connected'), isDone: isConnected() },
    { label: organization() ? t('onboarding.agent.progress.company-named', { company: organization()!.name }) : t('onboarding.agent.progress.company'), isDone: isFinished() || organization() !== undefined },
    { label: t('onboarding.agent.progress.fiscal'), isDone: isFinished() || hasFiscalData() },
    { label: t('onboarding.agent.progress.finished'), isDone: isFinished() },
  ];
  const currentIndex = () => progress().findIndex(({ isDone }) => !isDone);

  async function enter() {
    await queryClient.invalidateQueries({ queryKey: ['organizations'] });
    queryClient.setQueryData<OnboardingStatus>(['onboarding'], statusQuery.data);
    navigate('/');
  }

  return (
    <div class="relative min-h-svh flex items-center justify-center bg-background px-4 py-16">
      <div class="absolute top-4 right-4">
        <UserSettingsDropdown userId={user.id} userName={user.name} userEmail={user.email} />
      </div>

      <div class="w-full max-w-lg">
        <Show
          when={!isFinished()}
          fallback={(
            <div class="text-center animate-in fade-in slide-in-from-bottom-4">
              <img src="/logo.svg" alt="" width="56" height="56" class="mx-auto size-14 [image-rendering:pixelated]" />
              <h1 class="mt-6 text-2xl font-semibold tracking-tight">{t('onboarding.done.title')}</h1>
              <p class="mt-2 text-muted-foreground">{t('onboarding.agent.done')}</p>
              <Button variant="primary" size="lg" class="mt-8" onClick={() => void enter()}>
                {t('onboarding.done.cta')}
                <div class="i-tabler-arrow-right size-4" />
              </Button>
            </div>
          )}
        >
          <h1 class="text-2xl font-semibold tracking-tight">{t('onboarding.agent.title')}</h1>
          <p class="mt-1.5 text-sm text-muted-foreground">{t('onboarding.agent.description')}</p>

          <Show when={!isConnected()}>
            <section class="mt-8 grid gap-4">
              <h2 class="text-sm font-medium">{t('onboarding.agent.connect')}</h2>
              <ConnectAgentInstructions />
            </section>
          </Show>

          <section class="mt-8 grid gap-3 border-t pt-6">
            <h2 class="text-sm font-medium">{t('onboarding.agent.prompt')}</h2>
            <CopyableText text={t('connections.setup-prompt')} />
          </section>

          <section class="mt-6 border-t pt-6" aria-live="polite">
            <ul class="grid gap-2.5 text-sm">
              <For each={progress()}>
                {(item, index) => (
                  <li class={cn('flex items-center gap-2.5', !item.isDone && 'text-muted-foreground')}>
                    <div class={cn('size-4.5 shrink-0', item.isDone ? 'i-tabler-circle-check-filled text-primary' : index() === currentIndex() ? 'i-tabler-loader-2 animate-spin' : 'i-tabler-circle')} />
                    {item.label}
                  </li>
                )}
              </For>
            </ul>
          </section>

          <Button variant="ghost" class="mt-8 -ml-3 text-muted-foreground" onClick={() => props.onChooseGuided(statusQuery.data)}>
            {t('onboarding.agent.choose-guided')}
          </Button>
        </Show>
      </div>
    </div>
  );
};
