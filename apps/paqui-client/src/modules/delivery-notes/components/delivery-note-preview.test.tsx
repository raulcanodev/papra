// @vitest-environment happy-dom
import type { ComponentProps } from 'solid-js';
import type { FiscalProfile } from '@/modules/invoicing/invoicing.types';
import { render } from 'solid-js/web';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DeliveryNotePreview } from './delivery-note-preview';

const profile = (changes: Partial<FiscalProfile> = {}) => ({ legalName: 'Frutas Sol SL', taxId: 'B12345674', city: 'Murcia', locale: 'es-ES', ...changes }) as FiscalProfile;

describe('delivery note preview', () => {
  let container: HTMLElement;
  let dispose = () => {};

  function mount(props: Partial<ComponentProps<typeof DeliveryNotePreview>> = {}) {
    dispose = render(() => (
      <DeliveryNotePreview number="0041" date="2026-12-31" notes="" items={[{ description: 'Tomate pera', quantityMillis: 2_500 }]} customer={{ name: 'Bar Pepe', phone: '600000000' }} profile={profile()} {...props} />
    ), container);

    return container.textContent ?? '';
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    dispose();
    container.remove();
  });

  test('shows what is printed: who, what and how much, and where to sign, without prices', () => {
    const text = mount({ notes: 'Entregar por detrás' });

    for (const expected of ['ALBARÁN', 'Nº 0041', '31 dic 2026', 'Frutas Sol SL', 'Bar Pepe', 'Tel. 600000000', 'Tomate pera', '2,5', 'Entregar por detrás', 'TRANSPORTISTA', 'RECIBÍ CONFORME']) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain('€');
  });

  test('a new one has its number when saved, and the lines still empty are left out', () => {
    const text = mount({ number: null, customer: null, date: '', items: [{ description: ' ', quantityMillis: 1_000 }, { description: 'Ajo', quantityMillis: 1_000 }] });

    expect(text).toContain('Nº automático al guardar');
    expect(container.querySelectorAll('[data-line]').length).to.eql(1);
  });

  test('is in the language of the company, and comes from the workspace while there is no fiscal profile', () => {
    expect(mount({ profile: profile({ locale: 'en-GB' }) })).toContain('DELIVERY NOTE');
    dispose();
    container.replaceChildren();
    expect(mount({ profile: null, organizationName: 'Mi puesto' })).toContain('Mi puesto');
  });
});
