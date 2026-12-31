// @vitest-environment happy-dom
import type { PaymentMethod } from '../due-dates.types';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { I18nProvider } from '@/modules/i18n/i18n.provider';
import { PaymentMethodField } from './payment-method-field';

describe('payment method field', () => {
  let container: HTMLElement;
  let dispose = () => {};

  async function mount(initial: PaymentMethod | null) {
    const [value, setValue] = createSignal(initial);
    dispose = render(() => <I18nProvider><PaymentMethodField value={value()} onChange={setValue} /></I18nProvider>, container);
    await vi.waitFor(() => expect(container.textContent).toContain('Forma de pago'));
    const getInput = () => container.querySelector<HTMLInputElement>('input[aria-label="Escribe la forma de pago"]');
    const type = (text: string) => {
      const input = getInput()!;
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    };

    return { value, setValue, getInput, type };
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

  test('a method of the list needs no text, and "other" lets the user write theirs', async () => {
    const { value, setValue, getInput, type } = await mount('promissory_note');
    expect(container.textContent).toContain('Pagaré');
    expect(getInput()).toBeNull();

    setValue('other');
    expect(getInput()?.value).toBe('');

    type(' Confirming ');
    expect(value()).toBe('Confirming');

    type('  ');
    expect(value()).toBe('other');
  });

  test('the text of a saved method is shown to be edited', async () => {
    const { getInput } = await mount('Confirming a 90 días');
    expect(getInput()?.value).toBe('Confirming a 90 días');
  });

  test('the field stays while the text goes through the code of a known method', async () => {
    const { value, getInput, type } = await mount('other');
    type('cash');
    expect(getInput()?.value).toBe('cash');

    type('cash on delivery');
    getInput()!.dispatchEvent(new FocusEvent('blur'));
    expect(value()).toBe('cash on delivery');
    expect(getInput()?.value).toBe('cash on delivery');
  });
});
