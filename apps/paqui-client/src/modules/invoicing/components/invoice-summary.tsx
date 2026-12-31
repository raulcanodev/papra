import type { InvoicePaymentRow } from '../invoice-payments.models';
import type { InvoiceItemInput } from '../invoicing.types';
import type { PaymentMethod } from '@/modules/due-dates/due-dates.types';
import { For, Show } from 'solid-js';
import { getPaymentMethodLabel } from '@/modules/due-dates/payment-methods';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { cn } from '@/modules/shared/style/cn';
import { EditorSummaryRow, EditorSummaryTotal } from '@/modules/ui/components/editor-layout';
import { getPaymentSummary } from '../invoice-payments.models';
import { getEquivalenceSurchargeRows, getLineNetMinor, getLineTaxMinor, getWithholdingMinor } from './invoice-preview';

/** What the invoice being edited adds up to, and when it is paid */
export function InvoiceSummary(props: {
  items: InvoiceItemInput[];
  currency: string;
  withholdingRateBps: number;
  equivalenceSurcharge: boolean;
  payableMinor: number;
  isProforma: boolean;
  paymentMethod: PaymentMethod | null;
  /** The only due date, when the payment is not split */
  dueDate: string | null;
  paymentRows: InvoicePaymentRow[];
}) {
  const { t, getLocale } = useI18n();
  const money = (minor: number) => {
    try {
      return new Intl.NumberFormat(getLocale(), { style: 'currency', currency: props.currency }).format(minor / 100);
    } catch {
      return `${(minor / 100).toFixed(2)} ${props.currency}`;
    }
  };
  const formatDate = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  };

  const subtotalMinor = () => props.items.reduce((sum, item) => sum + getLineNetMinor(item), 0);
  const taxMinor = () => props.items.reduce((sum, item) => sum + getLineTaxMinor(item), 0);
  const surchargeRows = () => (props.equivalenceSurcharge ? getEquivalenceSurchargeRows(props.items) : []);
  const withholdingMinor = () => getWithholdingMinor({ subtotalMinor: subtotalMinor(), withholdingRateBps: props.withholdingRateBps });

  const payments = () => {
    if (props.isProforma) {
      return [];
    }
    if (props.paymentRows.length > 0) {
      return props.paymentRows.map(row => ({ isPaid: row.status === 'paid', date: row.status === 'paid' ? row.paidAt || row.dueDate : row.dueDate, amountMinor: row.amountMinor }));
    }
    return props.dueDate === null ? [] : [{ isPaid: false, date: props.dueDate, amountMinor: props.payableMinor }];
  };
  const receipts = () => getPaymentSummary(props.paymentRows, props.payableMinor);

  return (
    <div class="flex flex-col gap-6">
      <div>
        <EditorSummaryTotal label={t(props.isProforma ? 'invoicing.preview.total' : 'invoicing.payments.total')} value={money(props.payableMinor)} />
        <div class="mt-4 flex flex-col gap-1.5">
          <EditorSummaryRow label={t('invoicing.preview.subtotal')} value={money(subtotalMinor())} />
          <EditorSummaryRow label={t('invoicing.preview.tax')} value={money(taxMinor())} />
          <For each={surchargeRows()}>
            {row => <EditorSummaryRow label={t('invoicing.preview.equivalence-surcharge', { rate: row.rateBps / 100 })} value={money(row.amountMinor)} />}
          </For>
          <Show when={withholdingMinor() !== 0}>
            <EditorSummaryRow label={t('invoicing.preview.withholding', { rate: props.withholdingRateBps / 100 })} value={money(-withholdingMinor())} />
          </Show>
        </div>
      </div>

      <Show when={payments().length > 0 || props.paymentMethod !== null}>
        <div class="border-t pt-5">
          <h3 class="text-sm font-semibold [overflow-wrap:anywhere]">{props.paymentMethod === null ? t('invoicing.payments.title') : getPaymentMethodLabel({ method: props.paymentMethod, t })}</h3>
          <ol class="mt-3 flex flex-col gap-2.5">
            <For each={payments()}>
              {payment => (
                <li class="flex items-center gap-2.5 text-sm">
                  <span class={cn('size-4 shrink-0', payment.isPaid ? 'i-tabler-circle-check text-emerald-600 dark:text-emerald-400' : 'i-tabler-circle text-muted-foreground')} />
                  <span class="min-w-0 flex-1 truncate">
                    {formatDate(payment.date)}
                    <Show when={payment.isPaid}>
                      <span class="text-muted-foreground">{` · ${t('invoicing.payments.preview.paid')}`}</span>
                    </Show>
                  </span>
                  <span class="shrink-0 font-medium tabular-nums">{money(payment.amountMinor)}</span>
                </li>
              )}
            </For>
          </ol>
          <Show when={receipts().receivedMinor > 0}>
            <div class="mt-3 border-t pt-3">
              <EditorSummaryRow label={t('invoicing.payments.outstanding')} value={money(receipts().outstandingMinor)} isStrong />
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
