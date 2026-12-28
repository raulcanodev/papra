import type { Component } from 'solid-js';
import type { BillingCoupon } from '@/modules/billing/billing.models';
import type { AdminOrganizationBilling } from '@/modules/billing/billing.services';
import { useMutation, useQuery } from '@tanstack/solid-query';
import { createEffect, createMemo, createSignal, Match, Show, Switch } from 'solid-js';
import { applyCoupon, formatMoney, formatPrice } from '@/modules/billing/billing.models';
import { fetchAdminOrganizationBilling, fetchBillingCatalog, saveAdminOrganizationBilling } from '@/modules/billing/billing.services';
import { BillingStatusBadge } from '@/modules/billing/components/billing-status-badge.component';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useConfirmModal } from '@/modules/shared/confirm';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { queryClient } from '@/modules/shared/query/query-client';
import { Button } from '@/modules/ui/components/button';
import { SettingsSection, SettingsSections } from '@/modules/ui/components/settings-section';
import { SimpleSelect } from '@/modules/ui/components/simple-select';
import { createToast } from '@/modules/ui/components/sonner';

/** Where an admin starts charging an organization: the price and the discount come from Stripe. */
export const OrganizationBilling: Component<{ organizationId: string }> = (props) => {
  const { t, getLocale, formatDate } = useI18n();
  const { confirm } = useConfirmModal();
  const { getErrorMessage } = useI18nApiErrors({ t });
  const [getPriceId, setPriceId] = createSignal('');
  const [getCouponId, setCouponId] = createSignal('');

  const queryKey = () => ['admin', 'organizations', props.organizationId, 'billing'];
  const query = useQuery(() => ({ queryKey: queryKey(), queryFn: () => fetchAdminOrganizationBilling({ organizationId: props.organizationId }) }));
  const catalogQuery = useQuery(() => ({ queryKey: ['admin', 'billing', 'catalog'], queryFn: fetchBillingCatalog }));
  const billing = () => query.data?.billing;
  const isCharging = () => billing()?.paymentRequiredAt != null;

  // With a single price in Stripe there is nothing to choose
  const getSavedPriceId = createMemo(() => billing()?.priceId ?? (catalogQuery.data?.prices.length === 1 ? catalogQuery.data.prices[0]!.id : ''));
  const getSavedCouponId = createMemo(() => billing()?.couponId ?? '');

  // Only when what is saved changes: a background refetch must not undo what the admin is choosing
  createEffect(() => setPriceId(getSavedPriceId()));
  createEffect(() => setCouponId(getSavedCouponId()));

  const price = () => catalogQuery.data?.prices.find(({ id }) => id === getPriceId());
  const coupon = () => catalogQuery.data?.coupons.find(({ id }) => id === getCouponId());

  const describeCoupon = (item: BillingCoupon) => {
    const discount = item.percentOff != null ? `${item.percentOff} %` : formatMoney({ amount: item.amountOff ?? 0, currency: item.currency ?? 'EUR', locale: getLocale() });
    const duration = item.duration === 'once'
      ? t('admin.billing.coupon.once')
      : item.duration === 'repeating' ? t('admin.billing.coupon.months', { count: item.durationInMonths ?? 1 }) : undefined;

    return [item.name, `-${discount}`, duration].filter(Boolean).join(', ');
  };

  const couponOptions = () => {
    const options = [{ value: '', label: t('admin.billing.coupon.none') }, ...(catalogQuery.data?.coupons ?? []).map(item => ({ value: item.id, label: describeCoupon(item) }))];

    // One that expired after giving it is still the one they have
    return getCouponId() !== '' && !coupon() && catalogQuery.data ? [...options, { value: getCouponId(), label: t('admin.billing.coupon.expired', { id: getCouponId() }) }] : options;
  };

  const mutation = useMutation(() => ({
    mutationFn: saveAdminOrganizationBilling,
    onSuccess: async (data: { billing: AdminOrganizationBilling }) => {
      queryClient.setQueryData(queryKey(), data);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
      createToast({ type: 'success', message: t('admin.billing.saved') });
    },
    onError: error => createToast({ type: 'error', message: getErrorMessage({ error }) }),
  }));

  const save = (isPaymentRequired: boolean) => mutation.mutate({
    organizationId: props.organizationId,
    isPaymentRequired,
    priceId: getPriceId() || null,
    couponId: getCouponId() || null,
  });

  const start = async () => {
    const confirmed = await confirm({
      title: t('admin.billing.start.confirm.title'),
      message: t('admin.billing.start.confirm.message', { price: price() ? formatPrice({ price: price()!, amount: applyCoupon({ price: price()!, coupon: coupon() }), locale: getLocale(), t }) : '' }),
      confirmButton: { text: t('admin.billing.start.cta') },
      cancelButton: { text: t('admin.billing.cancel') },
    });

    if (confirmed) {
      save(true);
    }
  };

  const stop = async () => {
    const confirmed = await confirm({
      title: t('admin.billing.stop.confirm.title'),
      message: t(billing()?.subscription ? 'admin.billing.stop.confirm.message-subscribed' : 'admin.billing.stop.confirm.message'),
      confirmButton: { text: t('admin.billing.stop.cta'), variant: 'destructive' },
      cancelButton: { text: t('admin.billing.cancel') },
    });

    if (confirmed) {
      save(false);
    }
  };

  return (
    <SettingsSections class="border-b">
      <SettingsSection
        title={t('admin.billing.title')}
        description={t('admin.billing.description')}
        aside={<Show when={billing()}>{getBilling => <BillingStatusBadge status={getBilling().status} />}</Show>}
      >
        <Switch>
          <Match when={query.error ?? catalogQuery.error}>
            {error => <p role="alert" class="text-sm text-destructive">{getErrorMessage({ error: error() })}</p>}
          </Match>

          <Match when={catalogQuery.data?.isConfigured === false}>
            <p class="rounded-lg bg-warning/10 px-3 py-2 text-sm">{t('admin.billing.not-configured')}</p>
          </Match>

          <Match when={billing() && catalogQuery.data}>
            <Show when={catalogQuery.data!.prices.length > 0} fallback={<p class="rounded-lg bg-warning/10 px-3 py-2 text-sm">{t('admin.billing.no-prices')}</p>}>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="text-sm font-medium">
                  {t('admin.billing.price')}
                  <SimpleSelect
                    class="mt-1.5"
                    aria-label={t('admin.billing.price')}
                    placeholder={t('admin.billing.price.placeholder')}
                    value={getPriceId()}
                    onChange={setPriceId}
                    disabled={billing()!.subscription !== null}
                    options={catalogQuery.data!.prices.map(item => ({ value: item.id, label: `${item.name}, ${formatPrice({ price: item, locale: getLocale(), t })}` }))}
                  />
                </div>
                <div class="text-sm font-medium">
                  {t('admin.billing.coupon')}
                  <SimpleSelect class="mt-1.5" aria-label={t('admin.billing.coupon')} value={getCouponId()} onChange={setCouponId} options={couponOptions()} />
                </div>
              </div>

              <Show when={price()}>
                {getPrice => (
                  <p class="text-sm text-muted-foreground">
                    {t('admin.billing.total', { price: formatPrice({ price: getPrice(), amount: applyCoupon({ price: getPrice(), coupon: coupon() }), locale: getLocale(), t }) })}
                  </p>
                )}
              </Show>

              <Show when={billing()!.subscription}>
                {subscription => (
                  <p class="text-sm text-muted-foreground">
                    {t(subscription().cancelAtPeriodEnd ? 'admin.billing.ends' : 'admin.billing.renews', { date: formatDate(new Date(subscription().currentPeriodEnd), { dateStyle: 'long' }) })}
                  </p>
                )}
              </Show>

              <div class="flex flex-wrap items-center gap-2">
                <Show
                  when={isCharging()}
                  fallback={<Button variant="primary" disabled={getPriceId() === ''} isLoading={mutation.isPending} onClick={() => void start()}>{t('admin.billing.start.cta')}</Button>}
                >
                  <Button isLoading={mutation.isPending} onClick={() => save(true)}>{t('admin.billing.save')}</Button>
                  <Button variant="ghost" disabled={mutation.isPending} onClick={() => void stop()}>{t('admin.billing.stop.cta')}</Button>
                </Show>
                <Show when={billing()!.stripeCustomerUrl}>
                  {url => (
                    <Button as="a" href={url()} target="_blank" rel="noopener noreferrer" variant="ghost">
                      {t('admin.billing.stripe')}
                      <div class="i-tabler-external-link ml-2 size-4" />
                    </Button>
                  )}
                </Show>
              </div>
            </Show>
          </Match>
        </Switch>
      </SettingsSection>
    </SettingsSections>
  );
};
