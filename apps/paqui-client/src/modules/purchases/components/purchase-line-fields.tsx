import type { PurchaseInvoiceItemInput } from '../purchases.types';
import { createSignal, Index, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { formatDecimal } from '@/modules/ui/components/decimal-field';
import { AddLineButton, LINE_FIELD_CLASS, LineCell, LinesHeader, LineTotal } from '@/modules/ui/components/editor-lines';
import { SimpleSelect } from '@/modules/ui/components/simple-select';
import { TextField } from '@/modules/ui/components/textfield';
import { calculatePurchaseInvoiceTotals, getPurchaseUnitPrice, toPurchaseUnitPrice } from '../purchases.models';

const TAX_RATES_BPS = [0, 400, 1_000, 2_100];
const DEDUCTIBLE_RATES_BPS = [10_000, 5_000, 0];
const COLUMNS_CLASS = '@[500px]:grid-cols-[minmax(0,1fr)_4.75rem_5.5rem_4.25rem_6.25rem_4rem]';

/** The lines of a purchase: a row each, with the discount and the deductible VAT under it when they are not the usual */
export function PurchaseLineFields(props: {
  items: PurchaseInvoiceItemInput[];
  currency: string;
  onItemChange: (index: number, changes: Partial<PurchaseInvoiceItemInput>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const { t, getLocale } = useI18n();
  const money = (minor: number) => new Intl.NumberFormat(getLocale(), { style: 'currency', currency: props.currency }).format(minor / 100);
  const formatRate = (rateBps: number) => `${formatDecimal(rateBps / 100, { maxDecimals: 2 })} %`;
  const [openLines, setOpenLines] = createSignal<number[]>([]);
  // A discount or a VAT that is not fully deductible is always in sight: it changes what is paid or declared
  const isUnusual = (item: PurchaseInvoiceItemInput) => item.discountRateBps > 0 || item.deductibleRateBps !== 10_000;

  return (
    <div>
      <LinesHeader
        class={COLUMNS_CLASS}
        columns={[
          { label: t('purchases.editor.line.description') },
          { label: t('purchases.editor.line.quantity'), isNumber: true },
          { label: t('invoicing.editor.item.price'), isNumber: true },
          { label: t('purchases.editor.line.vat') },
          { label: t('purchases.editor.line.total'), isNumber: true },
        ]}
      />
      <div class="divide-y border-b">
        <Index each={props.items}>
          {(item, index) => (
            <div role="group" aria-label={`${t('purchases.editor.line.description')} ${index + 1}`} class="py-3 first:pt-0 @[500px]:(py-1 first:pt-1)">
              <div class={cn('grid grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,5fr)_minmax(0,6fr)] items-center gap-x-2 gap-y-2 @[500px]:gap-x-1', COLUMNS_CLASS)}>
                <TextField
                  class={cn(LINE_FIELD_CLASS, 'col-span-3 @[500px]:col-auto')}
                  aria-label={t('purchases.editor.line.description')}
                  placeholder={t('purchases.editor.line.description')}
                  title={item().description}
                  value={item().description}
                  onInput={event => props.onItemChange(index, { description: event.currentTarget.value })}
                />
                <LineCell label={t('purchases.editor.line.quantity')} isNumber class="row-start-2 @[500px]:row-auto">
                  <TextField class={cn(LINE_FIELD_CLASS, 'no-spinner text-right tabular-nums')} type="number" min="0" step="any" value={item().quantityMillis / 1_000} onInput={event => props.onItemChange(index, { quantityMillis: Math.round(Number(event.currentTarget.value) * 1_000) })} />
                </LineCell>
                <LineCell label={t('invoicing.editor.item.price')} isNumber class="row-start-2 @[500px]:row-auto">
                  <TextField class={cn(LINE_FIELD_CLASS, 'no-spinner text-right tabular-nums')} type="number" min="0" step="any" value={getPurchaseUnitPrice(item())} onInput={event => props.onItemChange(index, toPurchaseUnitPrice({ amount: Number(event.currentTarget.value) }))} />
                </LineCell>
                <LineCell label={t('purchases.editor.line.vat')} class="row-start-2 @[500px]:row-auto">
                  <SimpleSelect
                    aria-label={t('purchases.editor.line.vat')}
                    triggerClass={cn(LINE_FIELD_CLASS, 'gap-0.5 whitespace-nowrap')}
                    value={String(item().taxRateBps)}
                    onChange={value => props.onItemChange(index, { taxRateBps: Number(value) })}
                    options={[...new Set([...TAX_RATES_BPS, item().taxRateBps])].toSorted((a, b) => a - b).map(rateBps => ({ value: String(rateBps), label: formatRate(rateBps) }))}
                  />
                </LineCell>
                <LineTotal label={t('purchases.editor.line.total')} value={money(calculatePurchaseInvoiceTotals({ items: [item()], withholdingRateBps: 0 }).subtotalMinor)} class="row-start-2 @[500px]:row-auto" />
                <div class="col-start-4 row-start-1 flex justify-end @[500px]:(col-auto row-auto)">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class={cn('size-8', isUnusual(item()) || openLines().includes(index) ? 'text-foreground' : 'text-muted-foreground')}
                    aria-label={t('purchases.editor.line.more')}
                    title={t('purchases.editor.line.more')}
                    aria-expanded={isUnusual(item()) || openLines().includes(index)}
                    disabled={isUnusual(item())}
                    onClick={() => setOpenLines(current => (current.includes(index) ? current.filter(line => line !== index) : [...current, index]))}
                  >
                    <div class="i-tabler-discount size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class="size-8 text-muted-foreground hover:text-red-600"
                    aria-label={t('purchases.editor.line.remove')}
                    title={t('purchases.editor.line.remove')}
                    disabled={props.items.length === 1}
                    onClick={() => {
                      props.onRemove(index);
                      setOpenLines(current => current.filter(line => line !== index).map(line => (line > index ? line - 1 : line)));
                    }}
                  >
                    <div class="i-tabler-trash size-4" />
                  </Button>
                </div>
              </div>

              <Show when={isUnusual(item()) || openLines().includes(index)}>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-2 pb-1 pt-2 text-sm @[500px]:(px-2 pb-2 pt-1)">
                  <label class="flex items-center gap-2 text-muted-foreground">
                    {t('purchases.editor.line.discount')}
                    <TextField
                      class="no-spinner h-8 w-20 text-right text-foreground"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={item().discountRateBps / 100}
                      onInput={(event) => {
                        // Going through zero while it is typed does not close the row
                        setOpenLines(current => [...new Set([...current, index])]);
                        props.onItemChange(index, { discountRateBps: Math.round(Number(event.currentTarget.value) * 100) });
                      }}
                    />
                  </label>
                  <div class="flex items-center gap-2 text-muted-foreground">
                    {t('purchases.editor.line.deductible')}
                    <SimpleSelect
                      aria-label={t('purchases.editor.line.deductible')}
                      triggerClass="h-8 w-auto gap-2 text-foreground"
                      value={String(item().deductibleRateBps)}
                      onChange={(value) => {
                        setOpenLines(current => [...new Set([...current, index])]);
                        props.onItemChange(index, { deductibleRateBps: Number(value) });
                      }}
                      options={[...new Set([...DEDUCTIBLE_RATES_BPS, item().deductibleRateBps])].toSorted((a, b) => b - a).map(rateBps => ({ value: String(rateBps), label: formatRate(rateBps) }))}
                    />
                  </div>
                </div>
              </Show>
            </div>
          )}
        </Index>
      </div>
      <AddLineButton label={t('purchases.editor.add-line')} onClick={() => props.onAdd()} />
    </div>
  );
}
