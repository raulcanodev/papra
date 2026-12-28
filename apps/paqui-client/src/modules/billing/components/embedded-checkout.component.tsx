import type { StripeEmbeddedCheckout } from '@stripe/stripe-js';
import type { Component } from 'solid-js';
import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { queryClient } from '@/modules/shared/query/query-client';
import { Button } from '@/modules/ui/components/button';
import { createBillingCheckoutSession, syncOrganizationBilling } from '../billing.services';

const SYNC_ATTEMPTS = 8;
const SYNC_DELAY_MS = 1_500;

/** The Stripe form to pay the subscription, inside the page. Once paid, the workspace opens by itself. */
export const EmbeddedCheckout: Component<{ organizationId: string }> = (props) => {
  const { t, getLocale } = useI18n();
  const { getErrorMessage } = useI18nApiErrors({ t });
  const [getState, setState] = createSignal<'loading' | 'ready' | 'paid' | 'slow'>('loading');
  const [getError, setError] = createSignal<string>();
  let container: HTMLDivElement | undefined;
  let checkout: StripeEmbeddedCheckout | undefined;
  let isDisposed = false;

  async function openWorkspace(organizationId: string) {
    setError(undefined);
    setState('paid');

    // The subscription can take a moment to be active after the payment
    for (let attempt = 0; attempt < SYNC_ATTEMPTS; attempt++) {
      if (isDisposed) {
        return;
      }

      try {
        const { billing } = await syncOrganizationBilling({ organizationId });

        if (billing.status !== 'pending') {
          queryClient.setQueryData(['organizations', organizationId, 'billing'], { billing });
          await queryClient.invalidateQueries({ queryKey: ['organizations', organizationId] });
          return;
        }
      } catch {
        // Tried again below
      }

      await new Promise(resolve => setTimeout(resolve, SYNC_DELAY_MS));
    }

    setState('slow');
  }

  async function start(organizationId: string) {
    setError(undefined);
    setState('loading');

    try {
      const { clientSecret, publishableKey } = await createBillingCheckoutSession({ organizationId, locale: getLocale() });

      if (clientSecret === null) {
        await openWorkspace(organizationId);
        return;
      }

      // Loaded only here: nobody else needs the Stripe script
      const { loadStripe } = await import('@stripe/stripe-js/pure');
      const stripe = await loadStripe(publishableKey ?? '');

      if (!stripe) {
        throw new Error(t('billing.checkout.error'));
      }

      const created = await stripe.initEmbeddedCheckout({
        fetchClientSecret: async () => clientSecret,
        onComplete: () => {
          checkout?.destroy();
          checkout = undefined;
          void openWorkspace(organizationId);
        },
      });

      if (isDisposed || !container) {
        created.destroy();
        return;
      }

      checkout = created;
      checkout.mount(container);
      setState('ready');
    } catch (error) {
      setError(getErrorMessage({ error, defaultMessage: t('billing.checkout.error') }));
    }
  }

  onMount(() => void start(props.organizationId));
  onCleanup(() => {
    isDisposed = true;
    checkout?.destroy();
  });

  return (
    <div>
      <Show when={getError()}>
        {error => (
          <div class="grid justify-items-start gap-3">
            <p role="alert" class="text-sm text-destructive">{error()}</p>
            <Button variant="outline" size="sm" onClick={() => void start(props.organizationId)}>{t('billing.checkout.retry')}</Button>
          </div>
        )}
      </Show>

      <Show when={!getError() && getState() === 'loading'}>
        <div class="flex h-40 items-center justify-center">
          <div class="i-tabler-loader-2 size-5 animate-spin text-muted-foreground" />
        </div>
      </Show>

      <Show when={getState() === 'paid'}>
        <p class="flex items-center gap-2 text-sm" role="status">
          <span class="i-tabler-loader-2 size-4 animate-spin text-muted-foreground" />
          {t('billing.checkout.activating')}
        </p>
      </Show>

      <Show when={getState() === 'slow'}>
        <div class="grid justify-items-start gap-3">
          <p class="text-sm">{t('billing.checkout.slow')}</p>
          <Button variant="outline" size="sm" onClick={() => void openWorkspace(props.organizationId)}>{t('billing.checkout.check-again')}</Button>
        </div>
      </Show>

      {/* The Stripe form is always light */}
      <div ref={container} class="overflow-hidden rounded-lg bg-white" />
    </div>
  );
};
