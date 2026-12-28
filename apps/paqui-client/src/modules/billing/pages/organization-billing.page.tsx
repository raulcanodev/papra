import type { Component } from 'solid-js';
import type { BillingInvoice } from '../billing.services';
import { useParams } from '@solidjs/router';
import { useMutation, useQuery } from '@tanstack/solid-query';
import { For, Match, Show, Switch } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { getCustomerPortalUrl } from '@/modules/subscriptions/subscriptions.services';
import { Badge } from '@/modules/ui/components/badge';
import { Button } from '@/modules/ui/components/button';
import { SettingsSection, SettingsSections } from '@/modules/ui/components/settings-section';
import { createToast } from '@/modules/ui/components/sonner';
import { formatMoney, formatPrice } from '../billing.models';
import { fetchBillingDetails, fetchOrganizationBilling } from '../billing.services';

const InvoiceRow: Component<{ invoice: BillingInvoice }> = (props) => {
  const { t, getLocale, formatDate } = useI18n();

  return (
    <li class="flex items-center gap-3 py-3 text-sm first:pt-0">
      <div class="min-w-0 flex-1">
        <p class="font-medium">{formatDate(new Date(props.invoice.date), { dateStyle: 'long' })}</p>
        <p class="truncate text-xs text-muted-foreground">{props.invoice.number}</p>
      </div>
      <Switch>
        <Match when={props.invoice.status === 'open'}><Badge variant="warning">{t('billing.invoice.open')}</Badge></Match>
        <Match when={props.invoice.status === 'void' || props.invoice.status === 'uncollectible'}><Badge variant="secondary">{t('billing.invoice.void')}</Badge></Match>
      </Switch>
      <span class="tabular-nums">{formatMoney({ amount: props.invoice.total, currency: props.invoice.currency, locale: getLocale() })}</span>
      <Show when={props.invoice.paymentUrl}>
        {url => <Button as="a" href={url()} target="_blank" rel="noopener noreferrer" size="sm" variant="outline">{t('billing.invoice.pay')}</Button>}
      </Show>
      <Show when={props.invoice.pdfUrl}>
        {url => (
          <Button as="a" href={url()} target="_blank" rel="noopener noreferrer" size="icon" variant="ghost" class="size-8" aria-label={t('billing.invoice.download')} title={t('billing.invoice.download')}>
            <div class="i-tabler-download size-4" />
          </Button>
        )}
      </Show>
    </li>
  );
};

/** What the organization pays for Paqui: the subscription, the card and the invoices to download. */
export const OrganizationBillingPage: Component = () => {
  const params = useParams();
  const { t, getLocale, formatDate } = useI18n();
  const { getErrorMessage } = useI18nApiErrors({ t });

  const billingQuery = useQuery(() => ({
    queryKey: ['organizations', params.organizationId, 'billing'],
    queryFn: () => fetchOrganizationBilling({ organizationId: params.organizationId }),
  }));
  const billing = () => billingQuery.data?.billing;

  const detailsQuery = useQuery(() => ({
    queryKey: ['organizations', params.organizationId, 'billing', 'details'],
    queryFn: () => fetchBillingDetails({ organizationId: params.organizationId }),
    enabled: billing()?.isOwner === true,
  }));

  const portalMutation = useMutation(() => ({
    mutationFn: getCustomerPortalUrl,
    onSuccess: ({ customerPortalUrl }) => window.location.assign(customerPortalUrl),
    onError: error => createToast({ message: getErrorMessage({ error }), type: 'error' }),
  }));

  return (
    <div class="page-narrow">
      <div class="page-header">
        <div>
          <h1 class="page-title">{t('billing.page.title')}</h1>
          <p class="page-description">{t('billing.page.description')}</p>
        </div>
      </div>

      <Show when={billing()}>
        {getBilling => (
          <SettingsSections>
            <SettingsSection
              title={t('billing.subscription.title')}
              aside={(
                <Switch>
                  <Match when={getBilling().status === 'past_due'}><Badge variant="warning">{t('billing.status.past-due')}</Badge></Match>
                  <Match when={getBilling().status === 'active'}><Badge variant="success">{t('billing.status.active')}</Badge></Match>
                </Switch>
              )}
            >
              <Show when={getBilling().subscription} fallback={<p class="text-sm">{t('billing.subscription.free')}</p>}>
                {subscription => (
                  <div class="grid gap-1 text-sm">
                    <Show when={detailsQuery.data?.price}>
                      {price => (
                        <p class="font-medium">
                          {price().name}
                          {', '}
                          {formatPrice({ price: price(), locale: getLocale(), t })}
                        </p>
                      )}
                    </Show>
                    <Switch>
                      <Match when={subscription().cancelAtPeriodEnd}>
                        <p>{t('billing.subscription.ends', { date: formatDate(new Date(subscription().currentPeriodEnd), { dateStyle: 'long' }) })}</p>
                      </Match>
                      <Match when={getBilling().status === 'past_due'}>
                        <p>{t('billing.subscription.past-due')}</p>
                      </Match>
                      <Match when={detailsQuery.data?.nextPayment}>
                        {payment => (
                          <p class="text-muted-foreground">
                            {t('billing.subscription.next-payment', {
                              amount: formatMoney({ amount: payment().amount, currency: payment().currency, locale: getLocale() }),
                              date: formatDate(new Date(payment().date), { dateStyle: 'long' }),
                            })}
                          </p>
                        )}
                      </Match>
                    </Switch>
                  </div>
                )}
              </Show>

              <Show when={getBilling().subscription && getBilling().isOwner}>
                <Button
                  variant="outline"
                  class="w-fit"
                  isLoading={portalMutation.isPending || portalMutation.isSuccess}
                  onClick={() => portalMutation.mutate({ organizationId: params.organizationId })}
                >
                  {t('billing.subscription.manage')}
                </Button>
              </Show>

              <Show when={!getBilling().isOwner}>
                <p class="text-sm text-muted-foreground">{t('billing.owner-only', { owner: getBilling().owner.name ?? getBilling().owner.email })}</p>
              </Show>
            </SettingsSection>

            <Show when={getBilling().isOwner && (getBilling().subscription || (detailsQuery.data?.invoices.length ?? 0) > 0)}>
              <SettingsSection title={t('billing.invoices.title')} description={t('billing.invoices.description')}>
                <Switch>
                  <Match when={detailsQuery.error}>
                    {error => <p class="text-sm text-destructive">{getErrorMessage({ error: error() })}</p>}
                  </Match>
                  <Match when={detailsQuery.data?.invoices.length === 0}>
                    <p class="text-sm text-muted-foreground">{t('billing.invoices.empty')}</p>
                  </Match>
                  <Match when={detailsQuery.data}>
                    {details => (
                      <ul class="divide-y">
                        <For each={details().invoices}>
                          {invoice => <InvoiceRow invoice={invoice} />}
                        </For>
                      </ul>
                    )}
                  </Match>
                </Switch>
              </SettingsSection>
            </Show>
          </SettingsSections>
        )}
      </Show>
    </div>
  );
};
