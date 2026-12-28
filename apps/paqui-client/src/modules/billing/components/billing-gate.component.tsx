import type { Component, ParentComponent } from 'solid-js';
import type { OrganizationBilling } from '../billing.services';
import { useQuery } from '@tanstack/solid-query';
import { Match, onCleanup, onMount, Show, Switch } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { OrganizationSwitcher } from '@/modules/organizations/components/organization-switcher.component';
import { queryClient } from '@/modules/shared/query/query-client';
import { getErrorStatus } from '@/modules/shared/utils/errors';
import { AppLoader } from '@/modules/ui/components/app-loader';
import { Button } from '@/modules/ui/components/button';
import { UserSettingsDropdown } from '@/modules/users/components/user-settings.component';
import { useCurrentUser } from '@/modules/users/composables/useCurrentUser';
import { fetchOrganizationBilling } from '../billing.services';
import { EmbeddedCheckout } from './embedded-checkout.component';

const CHECK_INTERVAL_MS = 5 * 60 * 1_000;

// Not a Dialog of Kobalte: it would keep the focus and block the clicks on the window where the bank confirms the payment
const PaymentRequired: Component<{ organizationId: string; billing: OrganizationBilling; isChecking: boolean; onCheck: () => void }> = (props) => {
  const { t } = useI18n();
  const { user } = useCurrentUser();

  return (
    <div class="min-h-svh bg-muted/60">
      <header class="flex items-center justify-between gap-3 p-4">
        <OrganizationSwitcher class="min-w-0" triggerClass="max-w-full gap-1 hover:bg-accent data-[expanded]:bg-accent" />
        <UserSettingsDropdown compact userId={user.id} userName={user.name} userEmail={user.email} />
      </header>

      <main class="flex justify-center px-4 pb-16 pt-2 sm:pt-8">
        <div role="dialog" aria-labelledby="payment-required-title" class="w-full max-w-xl rounded-xl border bg-card p-5 shadow-xl shadow-black/10 sm:p-6">
          <img src="/logo.svg" alt="" width="40" height="40" class="size-10 [image-rendering:pixelated]" />

          <Show
            when={props.billing.isOwner}
            fallback={(
              <>
                <h1 id="payment-required-title" class="mt-4 text-lg font-semibold">{t('billing.required.member.title')}</h1>
                <p class="mt-1 text-sm text-muted-foreground">{t('billing.required.member.description', { owner: props.billing.owner.name ?? props.billing.owner.email })}</p>
                <Button variant="outline" class="mt-5" isLoading={props.isChecking} onClick={() => props.onCheck()}>{t('billing.checkout.check-again')}</Button>
              </>
            )}
          >
            <h1 id="payment-required-title" class="mt-4 text-lg font-semibold">{t('billing.required.owner.title')}</h1>
            <p class="mb-5 mt-1 text-sm text-muted-foreground">{t('billing.required.owner.description')}</p>
            <EmbeddedCheckout organizationId={props.organizationId} />
          </Show>
        </div>
      </main>
    </div>
  );
};

/** Closes the workspace of an organization that has to pay and has not, until it does. The server refuses its requests too. */
export const BillingGate: ParentComponent<{ organizationId: string }> = (props) => {
  const { t } = useI18n();
  const query = useQuery(() => ({
    queryKey: ['organizations', props.organizationId, 'billing'],
    queryFn: () => fetchOrganizationBilling({ organizationId: props.organizationId }),
    refetchInterval: CHECK_INTERVAL_MS,
    refetchOnWindowFocus: true,
  }));

  // `isSuccess` first: reading the data of a pending query would suspend the whole app until it arrives
  const pendingBilling = () => query.isSuccess && query.data?.billing.status === 'pending' ? query.data.billing : undefined;

  onMount(() => {
    // Asked to pay while using the app: the first refused request tells
    const onError = (error: unknown) => {
      if (getErrorStatus(error) === 402 && !pendingBilling()) {
        void query.refetch();
      }
    };

    onCleanup(queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') {
        onError(event.action.error);
      }
    }));
    onCleanup(queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') {
        onError(event.action.error);
      }
    }));
  });

  return (
    // The workspace waits for the answer: shown before, it would flash, ask for data the server refuses and open its dialogs over the payment
    <Switch fallback={props.children}>
      <Match when={query.isLoading}>
        <AppLoader label={t('app.loading')} />
      </Match>
      <Match when={pendingBilling()}>
        {billing => <PaymentRequired organizationId={props.organizationId} billing={billing()} isChecking={query.isFetching} onCheck={() => void query.refetch()} />}
      </Match>
    </Switch>
  );
};
