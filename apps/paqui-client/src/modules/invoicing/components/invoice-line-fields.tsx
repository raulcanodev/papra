import type { InvoiceItemInput, InvoicingProduct } from '../invoicing.types';
import { createSignal, Index, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { DecimalField, formatDecimal } from '@/modules/ui/components/decimal-field';
import { AddLineButton, LINE_FIELD_CLASS, LineCell, LinesHeader, LineTotal } from '@/modules/ui/components/editor-lines';
import { SimpleSelect } from '@/modules/ui/components/simple-select';
import { TextField } from '@/modules/ui/components/textfield';
import { getLineNetMinor } from './invoice-preview';
import { ProductSelector } from './product-selector';

const COLUMNS_CLASS = '@[500px]:grid-cols-[minmax(0,1fr)_4.75rem_5.5rem_4.25rem_6.25rem_4rem]';

/** The products of an invoice or a proforma: a row each, with its discount under it when it has one */
export function InvoiceLineFields(props: {
  items: InvoiceItemInput[];
  products: InvoicingProduct[];
  taxRates: { name: string; rateBps: number }[];
  currency: string;
  onItemChange: (index: number, changes: Partial<InvoiceItemInput>) => void;
  onProductChange: (index: number, name: string, product: InvoicingProduct | null) => void;
  onCreateProduct: (index: number, name: string) => Promise<InvoicingProduct>;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const { t, getLocale } = useI18n();
  const money = (minor: number) => {
    try {
      return new Intl.NumberFormat(getLocale(), { style: 'currency', currency: props.currency }).format(minor / 100);
    } catch {
      return `${(minor / 100).toFixed(2)} ${props.currency}`;
    }
  };
  // The lines whose discount field is open: a line with a discount always shows it
  const [discountLines, setDiscountLines] = createSignal<number[]>([]);
  // The lines whose discount is a fixed amount instead of a percentage: a line with an amount off always is
  const [amountDiscountLines, setAmountDiscountLines] = createSignal<number[]>([]);
  const isAmountDiscount = (index: number) => (props.items[index]?.discountMinor ?? 0) > 0 || amountDiscountLines().includes(index);
  const hasDiscount = (index: number) => (props.items[index]?.discountRateBps ?? 0) > 0 || (props.items[index]?.discountMinor ?? 0) > 0 || discountLines().includes(index);

  const setDiscountMode = (index: number, mode: 'percent' | 'amount') => {
    props.onItemChange(index, { discountRateBps: 0, discountMinor: 0 });
    setAmountDiscountLines(current => mode === 'amount' ? [...new Set([...current, index])] : current.filter(line => line !== index));
    // The line stays open with nothing off yet
    setDiscountLines(current => [...new Set([...current, index])]);
  };
  const removeDiscount = (index: number) => {
    props.onItemChange(index, { discountRateBps: 0, discountMinor: 0 });
    setDiscountLines(current => current.filter(line => line !== index));
    setAmountDiscountLines(current => current.filter(line => line !== index));
  };
  const removeLine = (index: number) => {
    props.onRemove(index);
    const shift = (lines: number[]) => lines.filter(line => line !== index).map(line => (line > index ? line - 1 : line));
    setDiscountLines(shift);
    setAmountDiscountLines(shift);
  };

  return (
    <div>
      <LinesHeader
        class={COLUMNS_CLASS}
        columns={[
          { label: t('invoicing.editor.item.product') },
          { label: t('invoicing.editor.item.quantity'), isNumber: true },
          { label: t('invoicing.editor.item.price'), isNumber: true },
          { label: t('invoicing.editor.vat') },
          { label: t('invoicing.editor.item.total'), isNumber: true },
        ]}
      />
      <div class="divide-y border-b">
        <Index each={props.items}>
          {(item, index) => (
            <div role="group" aria-label={`${t('invoicing.editor.item.product')} ${index + 1}`} class="py-3 first:pt-0 @[500px]:(py-1 first:pt-1)">
              <div class={cn('grid grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,5fr)_minmax(0,6fr)] items-center gap-x-2 gap-y-2 @[500px]:gap-x-1', COLUMNS_CLASS)}>
                <ProductSelector
                  isLineField
                  class="col-span-3 @[500px]:col-auto"
                  products={props.products}
                  value={item().description}
                  selectedProductId={item().productId}
                  ariaLabel={t('invoicing.editor.item.product')}
                  placeholder={t('invoicing.editor.item.product.placeholder')}
                  onChange={(name, product) => props.onProductChange(index, name, product)}
                  onCreate={name => props.onCreateProduct(index, name)}
                />
                <LineCell label={t('invoicing.editor.item.quantity')} isNumber class="row-start-2 @[500px]:row-auto">
                  <DecimalField class={LINE_FIELD_CLASS} maxDecimals={3} value={item().quantityMillis / 1_000} onValueChange={value => props.onItemChange(index, { quantityMillis: Math.round(value * 1_000) })} />
                </LineCell>
                <LineCell label={t('invoicing.editor.item.price')} isNumber class="row-start-2 @[500px]:row-auto">
                  <DecimalField class={LINE_FIELD_CLASS} maxDecimals={2} value={item().unitPriceMinor / 100} onValueChange={value => props.onItemChange(index, { unitPriceMinor: Math.round(value * 100) })} />
                </LineCell>
                <LineCell label={t('invoicing.editor.vat')} class="row-start-2 @[500px]:row-auto">
                  <SimpleSelect
                    aria-label={t('invoicing.editor.item.tax-rate')}
                    triggerClass={cn(LINE_FIELD_CLASS, 'gap-0.5 whitespace-nowrap')}
                    value={String(item().taxRateBps)}
                    selectedLabel={`${formatDecimal(item().taxRateBps / 100, { maxDecimals: 2 })} %`}
                    onChange={value => props.onItemChange(index, { taxRateBps: Number(value) })}
                    options={props.taxRates.map(tax => ({ value: String(tax.rateBps), label: `${tax.name} · ${tax.rateBps / 100}%` }))}
                  />
                </LineCell>
                <LineTotal label={t('invoicing.editor.item.total')} value={money(getLineNetMinor(item()))} class="row-start-2 @[500px]:row-auto" />
                <div class="col-start-4 row-start-1 flex justify-end @[500px]:(col-auto row-auto)">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class={cn('size-8', hasDiscount(index) ? 'text-foreground' : 'text-muted-foreground')}
                    aria-label={hasDiscount(index) ? t('invoicing.editor.item.discount.remove') : t('invoicing.editor.item.discount.add')}
                    title={hasDiscount(index) ? t('invoicing.editor.item.discount.remove') : t('invoicing.editor.item.discount.add')}
                    aria-pressed={hasDiscount(index)}
                    onClick={() => (hasDiscount(index) ? removeDiscount(index) : setDiscountLines(current => [...current, index]))}
                  >
                    <div class="i-tabler-discount size-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" class="size-8 text-muted-foreground hover:text-red-600" aria-label={t('invoicing.editor.item.remove')} title={t('invoicing.editor.item.remove')} disabled={props.items.length === 1} onClick={() => removeLine(index)}>
                    <div class="i-tabler-trash size-4" />
                  </Button>
                </div>
              </div>

              <Show when={hasDiscount(index)}>
                <div class="flex items-center gap-2 pb-1 pt-2 text-sm @[500px]:(px-2 pb-2 pt-1)">
                  <span class="text-muted-foreground">{t('invoicing.editor.item.discount')}</span>
                  <Show
                    when={isAmountDiscount(index)}
                    fallback={(
                      <TextField
                        class="no-spinner h-8 w-20 text-right"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        aria-label={t('invoicing.editor.item.discount')}
                        value={item().discountRateBps / 100}
                        onInput={event => props.onItemChange(index, { discountRateBps: Math.min(10_000, Math.max(0, Math.round(Number(event.currentTarget.value) * 100))) })}
                      />
                    )}
                  >
                    <TextField
                      class="no-spinner h-8 w-24 text-right"
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={t('invoicing.editor.item.discount')}
                      value={(item().discountMinor ?? 0) / 100}
                      onInput={event => props.onItemChange(index, { discountMinor: Math.max(0, Math.round(Number(event.currentTarget.value) * 100)) })}
                    />
                  </Show>
                  <div class="inline-flex h-8 items-center rounded-md bg-muted p-0.5" role="group" aria-label={t('invoicing.editor.item.discount.kind')}>
                    <button
                      type="button"
                      class={cn('h-7 rounded px-2 text-xs font-medium transition-colors', isAmountDiscount(index) ? 'text-muted-foreground hover:text-foreground' : 'bg-background text-foreground shadow-sm')}
                      aria-pressed={!isAmountDiscount(index)}
                      aria-label={t('invoicing.editor.item.discount.percent')}
                      onClick={() => isAmountDiscount(index) && setDiscountMode(index, 'percent')}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      class={cn('h-7 rounded px-2 text-xs font-medium transition-colors', isAmountDiscount(index) ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                      aria-pressed={isAmountDiscount(index)}
                      aria-label={t('invoicing.editor.item.discount.amount')}
                      onClick={() => !isAmountDiscount(index) && setDiscountMode(index, 'amount')}
                    >
                      {props.currency}
                    </button>
                  </div>
                </div>
              </Show>
            </div>
          )}
        </Index>
      </div>
      <AddLineButton label={t('invoicing.editor.item.add')} onClick={() => props.onAdd()} />
    </div>
  );
}
