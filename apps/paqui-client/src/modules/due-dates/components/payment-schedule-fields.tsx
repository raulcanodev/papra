import type { JSX } from 'solid-js';
import type { InstalmentsSource, InstalmentStatus, PaymentMethod } from '../due-dates.types';
import { createSignal, Index, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { FormField } from '@/modules/invoicing/components/catalog-page';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { EDITOR_FIELDS_CLASS, EditorSection } from '@/modules/ui/components/editor-layout';
import { AddLineButton, LINE_FIELD_CLASS, LineCell, LinesHeader } from '@/modules/ui/components/editor-lines';
import { TextField } from '@/modules/ui/components/textfield';
import { INSTALMENT_STATUS_BADGE_CLASSES, INSTALMENT_STATUS_LABEL_I18N_KEYS } from '../due-dates.constants';
import { addDays, buildInstalmentsFromTerms, parseTermsDays } from '../due-dates.models';
import { PaymentMethodField } from './payment-method-field';

const COLUMNS_CLASS = '@[500px]:grid-cols-[minmax(0,1fr)_7rem_7.5rem_2.5rem]';

/** A due date as edited in a form: the date as typed (YYYY-MM-DD) */
export type ScheduleRow = { dueDate: string; amountMinor: number; status?: InstalmentStatus };

const toDateInput = (date: Date) => date.toISOString().slice(0, 10);
const fromDateInput = (value: string) => new Date(`${value}T00:00:00.000Z`);

// The payment method and the due dates of an invoice: as read by the AI, or typed ("30/60/90" splits the total).
// Empty means the server computes one from the due date or the usual terms of the contact.
export function PaymentScheduleFields(props: {
  paymentMethod: PaymentMethod | null;
  onPaymentMethodChange: (value: PaymentMethod | null) => void;
  rows: ScheduleRow[];
  onRowsChange: (rows: ScheduleRow[]) => void;
  issueDate: string;
  payableMinor: number;
  currency: string;
  source?: InstalmentsSource;
  contactTermsDays?: number[];
  isPaid?: boolean;
  paidControl?: JSX.Element;
}) {
  const { t, getLocale } = useI18n();
  const [terms, setTerms] = createSignal('');

  const money = (minor: number) => new Intl.NumberFormat(getLocale(), { style: 'currency', currency: props.currency }).format(minor / 100);
  const scheduledMinor = () => props.rows.reduce((sum, row) => sum + row.amountMinor, 0);
  const hasMismatch = () => props.rows.length > 0 && scheduledMinor() !== props.payableMinor;
  const issueDate = () => (props.issueDate ? fromDateInput(props.issueDate) : new Date());

  const updateRow = (index: number, changes: Partial<ScheduleRow>) => props.onRowsChange(props.rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...changes } : row)));

  const applyTerms = () => {
    const days = parseTermsDays(terms());
    if (days.length === 0) {
      return;
    }

    props.onRowsChange(buildInstalmentsFromTerms({ issueDate: issueDate(), payableMinor: props.payableMinor, days }).map(({ dueDate, amountMinor }) => ({ dueDate: toDateInput(dueDate), amountMinor })));
    setTerms('');
  };

  const addRow = () => {
    const last = props.rows.at(-1);
    const nextDate = last ? addDays(fromDateInput(last.dueDate), 30) : addDays(issueDate(), props.contactTermsDays?.[0] ?? 30);
    const remaining = Math.max(0, props.payableMinor - scheduledMinor());

    props.onRowsChange([...props.rows, { dueDate: toDateInput(nextDate), amountMinor: remaining }]);
  };

  const sourceLabel = () => {
    switch (props.source) {
      case 'document': return t('due-dates.schedule.source.document');
      case 'terms': return t('due-dates.schedule.source.terms');
      case 'contact_terms': return t('due-dates.schedule.source.contact-terms');
      default: return undefined;
    }
  };

  return (
    <EditorSection
      title={t('due-dates.schedule.title')}
      description={(
        <>
          <p>{props.isPaid ? t('due-dates.schedule.paid-description') : t('due-dates.schedule.description')}</p>
          <Show when={!props.isPaid && sourceLabel()}>
            {getLabel => (
              <p class="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-2 py-0.5 text-xs text-violet-700 dark:text-violet-300">
                <span class="i-tabler-sparkles size-3.5 shrink-0" />
                {getLabel()}
              </p>
            )}
          </Show>
        </>
      )}
    >
      <Show when={props.paidControl}>
        <div class="mb-4">{props.paidControl}</div>
      </Show>

      <div class={EDITOR_FIELDS_CLASS}>
        <PaymentMethodField value={props.paymentMethod} onChange={props.onPaymentMethodChange} />
        <Show when={!props.isPaid}>
          <FormField label={t('due-dates.schedule.terms')}>
            <div class="flex gap-2">
              <TextField
                class="h-10"
                value={terms()}
                placeholder="30/60/90"
                onInput={event => setTerms(event.currentTarget.value)}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    applyTerms();
                  }
                }}
              />
              <Button variant="outline" class="h-10" disabled={parseTermsDays(terms()).length === 0} onClick={applyTerms}>{t('due-dates.schedule.terms.apply')}</Button>
            </div>
          </FormField>
        </Show>
      </div>

      <Show when={!props.isPaid}>
        <Show
          when={props.rows.length > 0}
          fallback={(
            <p class="mt-4 text-sm text-muted-foreground">
              {props.contactTermsDays === undefined || props.contactTermsDays.length === 0 ? t('due-dates.schedule.empty') : t('due-dates.schedule.empty-with-terms', { days: props.contactTermsDays.join('/') })}
            </p>
          )}
        >
          <div class="mt-6">
            <LinesHeader
              class={COLUMNS_CLASS}
              columns={[{ label: t('due-dates.schedule.date') }, { label: t('due-dates.schedule.status') }, { label: t('due-dates.schedule.amount'), isNumber: true }]}
            />
            <div class="divide-y border-b">
              <Index each={props.rows}>
                {(row, index) => (
                  <div class={cn('grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-end gap-x-2 gap-y-1 py-2 @[500px]:(items-center gap-x-1 py-1)', COLUMNS_CLASS)}>
                    <LineCell label={t('due-dates.schedule.due-date', { number: index + 1 })}>
                      <TextField class={cn(LINE_FIELD_CLASS, '@[500px]:w-40')} type="date" value={row().dueDate} onInput={event => updateRow(index, { dueDate: event.currentTarget.value })} />
                    </LineCell>
                    <div class="col-span-full row-start-2 @[500px]:(col-auto row-auto px-2)">
                      <span class={cn('rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', INSTALMENT_STATUS_BADGE_CLASSES[row().status ?? 'pending'])}>
                        {t(INSTALMENT_STATUS_LABEL_I18N_KEYS[row().status ?? 'pending'])}
                      </span>
                    </div>
                    <LineCell label={t('due-dates.schedule.amount')} isNumber>
                      <TextField class={cn(LINE_FIELD_CLASS, 'no-spinner text-right tabular-nums')} type="number" min="0" step="0.01" value={row().amountMinor / 100} onInput={event => updateRow(index, { amountMinor: Math.round(Number(event.currentTarget.value) * 100) })} />
                    </LineCell>
                    <Button variant="ghost" size="icon" class="mb-1 size-8 text-muted-foreground hover:text-red-600 @[500px]:mb-0" aria-label={t('due-dates.schedule.remove')} onClick={() => props.onRowsChange(props.rows.filter((_, rowIndex) => rowIndex !== index))}>
                      <div class="i-tabler-trash size-4" />
                    </Button>
                  </div>
                )}
              </Index>
            </div>
          </div>
        </Show>

        <AddLineButton label={t('due-dates.schedule.add')} onClick={addRow} />
        <Show when={hasMismatch()}>
          <p role="alert" class="text-sm text-orange-700 dark:text-orange-300">{t('due-dates.schedule.mismatch', { scheduled: money(scheduledMinor()), payable: money(props.payableMinor) })}</p>
        </Show>
      </Show>
    </EditorSection>
  );
}

export function toScheduleRows(instalments: { dueDate: Date; amountMinor: number; status?: InstalmentStatus }[] | undefined): ScheduleRow[] {
  return (instalments ?? []).map(({ dueDate, amountMinor, status }) => ({ dueDate: toDateInput(dueDate), amountMinor, status }));
}

export function fromScheduleRows(rows: ScheduleRow[]) {
  return rows.filter(row => row.dueDate !== '').map(({ dueDate, amountMinor, status }) => ({ dueDate: fromDateInput(dueDate), amountMinor, ...(status ? { status } : {}) }));
}
