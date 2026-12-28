import type { ParentComponent } from 'solid-js';
import { Navigate, useLocation } from '@solidjs/router';
import { createEffect, createSignal, Match, Show, Switch } from 'solid-js';
import { AUTHORIZE_PATH, savePendingAuthorization, takePendingAuthorizationHref } from '@/modules/connections/pending-authorization';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { LandingPage } from '@/modules/shared/pages/landing.page';
import { AppLoader } from '@/modules/ui/components/app-loader';
import { CurrentUserProvider } from '@/modules/users/composables/useCurrentUser';
import { useSession } from '../composables/use-session.composable';
import { readSessionHint } from '../session-hint';

/** Sends whoever had to sign in to connect an app back to where they were connecting it. */
const PendingAuthorizationGate: ParentComponent = (props) => {
  const location = useLocation();
  // Taken even when already there, so it does not come back later
  const [getPendingHref, setPendingHref] = createSignal(takePendingAuthorizationHref());
  const isLeaving = () => getPendingHref() !== undefined && location.pathname !== AUTHORIZE_PATH;

  createEffect(() => {
    if (!isLeaving()) {
      setPendingHref(undefined);
    }
  });

  // Nothing else is rendered on the way: the onboarding would take the user to its own page
  return (
    <Show when={!isLeaving()} fallback={<Navigate href={getPendingHref()!} />}>
      {props.children}
    </Show>
  );
};

function SignInRedirect() {
  const location = useLocation();

  if (location.pathname === AUTHORIZE_PATH) {
    savePendingAuthorization({ search: location.search });
  }

  return <Navigate href="/login" />;
}

export const AppEntryGate: ParentComponent = (props) => {
  const { t } = useI18n();
  const location = useLocation();
  const { getIsAuthenticated, sessionQuery } = useSession();
  // A visitor on the landing gets it instantly: no session to wait for, nothing to load
  const isVisitorOnLanding = () => location.pathname === '/' && !readSessionHint();

  return (
    <Switch>
      <Match when={sessionQuery.isLoading && !isVisitorOnLanding()}>
        <AppLoader label={t('app.loading')} />
      </Match>
      <Match when={getIsAuthenticated()}>
        <PendingAuthorizationGate><CurrentUserProvider>{props.children}</CurrentUserProvider></PendingAuthorizationGate>
      </Match>
      <Match when={location.pathname === '/'}>
        <LandingPage />
      </Match>
      <Match when={!getIsAuthenticated()}>
        <SignInRedirect />
      </Match>
    </Switch>
  );
};
