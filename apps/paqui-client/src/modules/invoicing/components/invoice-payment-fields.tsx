import type { JSX } from 'solid-js';
import type { InvoicePaymentRow } from '../invoice-payments.models';
import { Index, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { DecimalField } from '@/modules/ui/components/decimal-field';
import { EDITOR_FIELDS_CLASS, EditorSection } from '@/modules/ui/components/editor-layout';
import { LINE_FIELD_CLASS, LineCell, LinesHeader } from '@/modules/ui/components/editor-lines';
import { TextField } from '@/modules/ui/components/textfield';
import { getPaymentSummary, updateInvoicePayment } from '../invoice-payments.models';

const COLUMNS_CLASS = '@[500px]:grid-cols-[minmax(0,1fr)_9.5rem_7.5rem_2.5rem]';

/** When and how an invoice is paid. What it adds up to (received, outstanding) is in the summary of the editor */
export function InvoicePaymentFields(props: {
  rows: InvoicePaymentRow[];
  onChange: (rows: InvoicePaymentRow[]) => void;
  payableMinor: number;
  currency: string;
  issueDate: string;
  dueDate: string;
  /** The payment terms of the customer, under the title */
  terms?: JSX.Element;
  issueDateControl: JSX.Element;
  methodControl: JSX.Element;
  dueDateControl: JSX.Element;
}) {
  const { t, getLocale } = useI18n();
  const money = (minor: number) => new Intl.NumberFormat(getLocale(), { style: 'currency', currency: props.currency }).format(minor / 100);
  const summary = () => getPaymentSummary(props.rows, props.payableMinor);
  const update = (index: number, changes: Partial<InvoicePaymentRow>) => props.onChange(updateInvoicePayment(props.rows, index, changes, props.payableMinor));
  const add = (status: 'paid' | 'pending') => {
    const rows = [...props.rows];
    if (status === 'paid' && rows.length === 0) {
      rows.push({ status: 'pending', dueDate: props.dueDate, amountMinor: Math.max(0, props.payableMinor) });
    }
    const row: InvoicePaymentRow = { status, dueDate: status === 'paid' ? props.issueDate : props.dueDate, amountMinor: status === 'paid' ? 0 : Math.max(0, summary().unassignedMinor) };
    props.onChange(status === 'paid' ? [row, ...rows] : [...rows, row]);
  };
  return (
    <EditorSection
      title={t('invoicing.payments.title')}
      description={(
        <>
          <p>{t('invoicing.payments.description')}</p>
          {props.terms}
        </>
      )}
    >
      <div class={cn(EDITOR_FIELDS_CLASS, props.rows.length === 0 && '@[580px]:grid-cols-3')}>
        {props.issueDateControl}
        {props.methodControl}
        <Show when={props.rows.length === 0}>{props.dueDateControl}</Show>
      </div>

      <Show when={props.rows.length > 0}>
        <div class="mt-6">
          <LinesHeader
            class={COLUMNS_CLASS}
            columns={[{ label: t('invoicing.payments.kind') }, { label: t('invoicing.payments.date') }, { label: t('due-dates.schedule.amount'), isNumber: true }]}
          />
          <div class="divide-y border-b">
            <Index each={props.rows}>
              {(row, index) => {
                const isPaid = () => row().status === 'paid';

                return (
                  <div class={cn('grid grid-cols-2 items-center gap-x-2 gap-y-1 py-2 @[500px]:(gap-x-1 py-1)', COLUMNS_CLASS)}>
                    <span class="flex min-w-0 items-center gap-2 text-sm font-medium @[500px]:px-2">
                      <span class={cn('size-4 shrink-0', isPaid() ? 'i-tabler-circle-check text-emerald-600 dark:text-emerald-400' : 'i-tabler-calendar text-muted-foreground')} />
                      <span class="truncate">{t(isPaid() ? 'invoicing.payments.receipt' : 'invoicing.payments.pending')}</span>
                    </span>
                    <LineCell label={t(isPaid() ? 'invoicing.payments.received-date' : 'invoicing.editor.due-date')} class="row-start-2 @[500px]:row-auto">
                      <TextField class={LINE_FIELD_CLASS} type="date" value={isPaid() ? row().paidAt || row().dueDate : row().dueDate} onInput={event => update(index, { dueDate: event.currentTarget.value, ...(isPaid() ? { paidAt: event.currentTarget.value } : {}) })} />
                    </LineCell>
                    <LineCell label={t('due-dates.schedule.amount')} isNumber class="row-start-2 @[500px]:row-auto">
                      <DecimalField class={LINE_FIELD_CLASS} maxDecimals={2} value={row().amountMinor / 100} onValueChange={value => update(index, { amountMinor: Math.round(value * 100) })} />
                    </LineCell>
                    <Button type="button" size="icon" variant="ghost" class="col-start-2 row-start-1 size-8 justify-self-end text-muted-foreground @[500px]:(col-auto row-auto)" aria-label={t('due-dates.schedule.remove')} onClick={() => props.onChange(props.rows.filter((_, i) => i !== index))}>
                      <span class="i-tabler-trash size-4" />
                    </Button>
                  </div>
                );
              }}
            </Index>
          </div>
        </div>
      </Show>

      <div class="mt-4 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" class="gap-1.5" disabled={props.rows.length >= 24} onClick={() => add('paid')}>
          <span class="i-tabler-plus size-4" />
          {t('invoicing.payments.add-receipt')}
        </Button>
        <Button type="button" variant="ghost" size="sm" class="gap-1.5" disabled={props.rows.length >= 24} onClick={() => add('pending')}>
          <span class="i-tabler-calendar-plus size-4" />
          {t('due-dates.schedule.add')}
        </Button>
      </div>
      <Show when={props.rows.length > 0 && summary().unassignedMinor !== 0}>
        <p role="alert" class="mt-3 text-sm text-orange-700 dark:text-orange-300">{t('invoicing.payments.mismatch', { amount: money(summary().unassignedMinor) })}</p>
      </Show>
      <Show when={props.rows.some(row => row.amountMinor <= 0 || !row.dueDate)}>
        <p role="alert" class="mt-3 text-sm text-orange-700 dark:text-orange-300">{t('invoicing.payments.incomplete')}</p>
      </Show>
      <Show when={props.rows.some(row => row.status === 'paid')}>
        <p class="mt-3 text-xs leading-relaxed text-muted-foreground">{t('invoicing.payments.hint')}</p>
      </Show>
    </EditorSection>
  );
}
