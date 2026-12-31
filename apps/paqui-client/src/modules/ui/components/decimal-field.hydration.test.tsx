// @vitest-environment happy-dom
import { createEffect, createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { expect, test } from 'vitest';
import { DecimalField } from './decimal-field';

test('shows the saved value when a parent loads it during the first effect', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const dispose = render(() => {
    const [value, setValue] = createSignal(0);
    createEffect(() => setValue(500));
    return <DecimalField value={value()} onValueChange={setValue} maxDecimals={2} />;
  }, container);
  try {
    expect(container.querySelector('input')?.value).toBe('500');
  } finally {
    dispose();
    container.remove();
  }
});
