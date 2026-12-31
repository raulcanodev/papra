// @vitest-environment happy-dom
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { I18nProvider } from '@/modules/i18n/i18n.provider';
import { PaperDialog } from './paper-dialog';

describe('paper dialog', () => {
  let dispose = () => {};
  afterEach(() => {
    dispose();
    document.body.innerHTML = '';
  });

  test('it shows the document and closes on the X', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const [isOpen, setIsOpen] = createSignal(true);
    dispose = render(() => <I18nProvider><PaperDialog open={isOpen()} onOpenChange={setIsOpen} title="ACME-2026-0015">El papel</PaperDialog></I18nProvider>, container);

    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')?.textContent).toContain('El papel'));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('ACME-2026-0015');

    document.querySelector<HTMLButtonElement>('[role="dialog"] > button')!.click();
    expect(isOpen()).toBe(false);
  });
});
