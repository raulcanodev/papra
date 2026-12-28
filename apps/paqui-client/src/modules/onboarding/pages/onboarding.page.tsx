import type { Component } from 'solid-js';
import type { SetupMode } from '../components/setup-choice.component';
import type { OnboardingStatus } from '../onboarding.services';
import { Navigate, useParams, useSearchParams } from '@solidjs/router';
import { useQuery } from '@tanstack/solid-query';
import { createEffect, createSignal, Match, Switch } from 'solid-js';
import { fetchConnections } from '@/modules/connections/connections.services';
import { AgentSetup } from '../components/agent-setup.component';
import { OnboardingFlow } from '../components/onboarding-flow.component';
import { SetupChoice } from '../components/setup-choice.component';
import { fetchOnboardingStatus } from '../onboarding.services';
import { isOnboardingFlow } from '../onboarding.steps';

const Loading: Component = () => (
  <div class="min-h-screen grid place-items-center">
    <div class="size-6 i-tabler-loader-2 animate-spin text-primary" />
  </div>
);

/** The onboarding status when the page opened: later refetches must not restart or close a flow in progress. */
function useInitialOnboardingStatus({ enabled = () => true }: { enabled?: () => boolean } = {}) {
  const query = useQuery(() => ({
    queryKey: ['onboarding'],
    queryFn: fetchOnboardingStatus,
    enabled: enabled(),
  }));
  const [getStatus, setStatus] = createSignal<OnboardingStatus>();

  createEffect(() => {
    if (query.data && !getStatus()) {
      setStatus(query.data);
    }
  });

  return { getStatus };
}

/**
 * Someone setting up their company for the first time chooses how: with their own agent or step by step.
 * Whoever already took a step, or connected their agent, goes straight back to what they were doing.
 */
const NewUserSetup: Component<{ status: OnboardingStatus }> = (props) => {
  const [getChosenMode, setChosenMode] = createSignal<SetupMode>();
  // The agent may have done part of it before the user went on by hand
  const [getLatestStatus, setLatestStatus] = createSignal(props.status);
  const connectionsQuery = useQuery(() => ({ queryKey: ['connections'], queryFn: fetchConnections }));

  const getMode = () => getChosenMode()
    ?? (props.status.user.step !== null ? 'guided' : undefined)
    ?? ((connectionsQuery.data?.connections.length ?? 0) > 0 ? 'agent' : undefined);

  return (
    <Switch fallback={<Loading />}>
      <Match when={getMode() === 'guided'}>
        <OnboardingFlow flow="new-user" initialStep={getLatestStatus().user.step} initialOrganizationId={getLatestStatus().pendingOrganizations[0]?.id ?? null} />
      </Match>
      <Match when={getMode() === 'agent'}>
        <AgentSetup
          onChooseGuided={(status) => {
            setLatestStatus(current => status ?? current);
            setChosenMode('guided');
          }}
        />
      </Match>
      <Match when={!connectionsQuery.isLoading}>
        <SetupChoice onChoose={setChosenMode} />
      </Match>
    </Switch>
  );
};

/** First-run onboarding: setting up the user's company, or joining the one they were invited to. */
export const OnboardingPage: Component = () => {
  const { getStatus } = useInitialOnboardingStatus();
  const [searchParams] = useSearchParams();
  // Local development only: `?flow=invited-user` previews a flow the account would not get (see dev tools).
  const getPreviewFlow = () => (import.meta.env.DEV && isOnboardingFlow(searchParams.flow) ? searchParams.flow : null);
  const getFlow = () => getPreviewFlow() ?? getStatus()?.flow;

  return (
    <Switch fallback={<Loading />}>
      <Match when={getStatus() && !getFlow()}>
        <Navigate href="/" />
      </Match>
      <Match when={getFlow() === 'new-organization'}>
        <OnboardingFlow flow="new-organization" />
      </Match>
      <Match when={getFlow() === 'invited-user' && getStatus()}>
        {status => <OnboardingFlow flow="invited-user" initialStep={status().user.step} />}
      </Match>
      <Match when={getFlow() === 'new-user' && getStatus()}>
        {status => <NewUserSetup status={status()} />}
      </Match>
    </Switch>
  );
};

/** Setting up another company: `/organizations/create`, or resuming one at `/organizations/:organizationId/setup`. */
export const OrganizationSetupPage: Component = () => {
  const params = useParams();
  const { getStatus } = useInitialOnboardingStatus({ enabled: () => Boolean(params.organizationId) });
  const getPending = () => getStatus()?.pendingOrganizations.find(organization => organization.id === params.organizationId);

  return (
    <Switch fallback={<Loading />}>
      <Match when={!params.organizationId}>
        <OnboardingFlow flow="new-organization" />
      </Match>
      <Match when={getPending()}>
        {pending => <OnboardingFlow flow="new-organization" initialOrganizationId={pending().id} initialStep={pending().step} />}
      </Match>
      {/* Already set up, or not theirs to set up */}
      <Match when={getStatus()}>
        <Navigate href={`/organizations/${params.organizationId}`} />
      </Match>
    </Switch>
  );
};
