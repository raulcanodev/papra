// @vitest-environment happy-dom
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { I18nProvider } from '@/modules/i18n/i18n.provider';
import { PaymentDaysField } from './payment-days-field';

describe('payment days field', () => {
  let container: HTMLElement;
  let dispose = () => {};

  async function mount(initial: number[]) {
    const [days, setDays] = createSignal(initial);
    dispose = render(() => <I18nProvider><PaymentDaysField value={days()} onChange={setDays} /></I18nProvider>, container);
    await vi.waitFor(() => expect(container.textContent).toContain('Días de pago'));

    const input = container.querySelector('input')!;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      return event;
    };
    const getChips = () => [...container.querySelectorAll('button')].map(button => button.parentElement!.textContent);

    return { days, input, type, press, getChips };
  }

  beforeEach(() => {
    localStorage.setItem('paqui_locale', JSON.stringify('es'));
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    dispose();
    container.remove();
  });

  test('a customer can have several days, added one by one in any order', async () => {
    const { days, input, type, press, getChips } = await mount([]);

    type('20');
    // Not a chip yet, but it already counts if the form is saved now
    expect(getChips()).toEqual([]);
    expect(days()).toEqual([20]);

    expect(press('Enter').defaultPrevented).toBe(true);
    expect(input.value).toBe('');
    type('10,');
    expect(input.value).toBe('');
    expect(getChips()).toEqual(['Día 10', 'Día 20']);
    expect(days()).toEqual([10, 20]);

    // With nothing typed, Enter is for the form
    expect(press('Enter').defaultPrevented).toBe(false);
  });

  test('while a day is typed its first digit does not stay as another day', async () => {
    const { days, type, input } = await mount([10]);
    type('2');
    type('20');
    input.dispatchEvent(new Event('blur'));
    expect(days()).toEqual([10, 20]);
  });

  test('several days can be pasted at once, each once', async () => {
    const { days, type, press, getChips } = await mount([10]);
    type('10 y 20');
    press('Enter');
    expect(days()).toEqual([10, 20]);
    expect(getChips()).toEqual(['Día 10', 'Día 20']);
  });

  test('a day is removed with its button or with the delete key', async () => {
    const { days, press } = await mount([10, 20, 30]);
    container.querySelector<HTMLButtonElement>('button[aria-label="Quitar el día 10"]')!.click();
    expect(days()).toEqual([20, 30]);
    press('Backspace');
    expect(days()).toEqual([20]);
  });

  test('a day that does not exist is said and stops the form', async () => {
    const { days, type, input } = await mount([10]);
    type('32');
    input.dispatchEvent(new Event('blur'));
    expect(container.textContent).toContain('Los días van del 1 al 31.');
    expect(input.value).toBe('32');
    expect(input.validity.valid).toBe(false);
    expect(days()).toEqual([10]);

    type('');
    expect(input.validity.valid).toBe(true);
    expect(container.textContent).not.toContain('Los días van del 1 al 31.');
  });
});
