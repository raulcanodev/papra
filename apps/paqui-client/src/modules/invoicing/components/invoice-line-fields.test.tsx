// @vitest-environment happy-dom
import type { InvoiceItemInput } from '../invoicing.types';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { I18nProvider } from '@/modules/i18n/i18n.provider';
import { InvoiceLineFields } from './invoice-line-fields';

const line = (changes: Partial<InvoiceItemInput> = {}): InvoiceItemInput => ({ productId: null, description: 'Montaje', quantityMillis: 2_000, unitPriceMinor: 10_000, taxRateBps: 2_100, discountRateBps: 0, discountMinor: 0, ...changes });

describe('invoice line fields', () => {
  let container: HTMLElement;
  let dispose = () => {};

  async function mount(initial: InvoiceItemInput[]) {
    const [items, setItems] = createSignal(initial);
    dispose = render(() => (
      <I18nProvider>
        <InvoiceLineFields
          items={items()}
          products={[]}
          taxRates={[{ name: 'IVA general', rateBps: 2_100 }]}
          currency="EUR"
          onItemChange={(index, changes) => setItems(current => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...changes } : item)))}
          onProductChange={() => {}}
          onCreateProduct={async () => {
            throw new Error('not used');
          }}
          onAdd={() => setItems(current => [...current, line({ description: '' })])}
          onRemove={index => setItems(current => current.filter((_, itemIndex) => itemIndex !== index))}
        />
      </I18nProvider>
    ), container);
    await vi.waitFor(() => expect(container.textContent).toContain('Cantidad'));

    return { items };
  }

  const getButtons = (label: string) => [...container.querySelectorAll<HTMLButtonElement>(`button[aria-label="${label}"]`)];
  const getDiscountInputs = () => [...container.querySelectorAll<HTMLInputElement>('input[aria-label="Descuento"]')];

  beforeEach(() => {
    localStorage.setItem('paqui_locale', JSON.stringify('es'));
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    dispose();
    container.remove();
  });

  test('the rows have a header with the name of each column', async () => {
    await mount([line()]);
    const header = container.querySelector('[aria-hidden="true"]')!;
    expect([...header.children].map(({ textContent }) => textContent)).toEqual(['Producto o servicio', 'Cantidad', 'Precio', 'IVA', 'Total']);
  });

  test('a discount is opened from its line and taking it away clears it', async () => {
    const { items } = await mount([line()]);
    expect(getDiscountInputs()).toHaveLength(0);

    getButtons('Añadir descuento')[0]!.click();
    const input = getDiscountInputs()[0]!;
    input.value = '10';
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect(items()[0]!.discountRateBps).toBe(1_000);

    getButtons('Quitar descuento')[0]!.click();
    expect(items()[0]!.discountRateBps).toBe(0);
    expect(getDiscountInputs()).toHaveLength(0);
  });

  test('removing a line keeps the open discount on the line that had it', async () => {
    const { items } = await mount([line({ description: 'A' }), line({ description: 'B' })]);
    getButtons('Añadir descuento')[1]!.click();
    expect(getDiscountInputs()).toHaveLength(1);

    [...container.querySelectorAll<HTMLButtonElement>('button')].filter(button => button.getAttribute('aria-label') === 'Eliminar línea' || button.querySelector('.i-tabler-trash'))[0]!.click();
    expect(items().map(({ description }) => description)).toEqual(['B']);
    expect(getDiscountInputs()).toHaveLength(1);
  });
});
