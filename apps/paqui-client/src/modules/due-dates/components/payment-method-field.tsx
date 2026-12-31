import type { PaymentMethod } from '../due-dates.types';
import { createSignal, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { FormField } from '@/modules/invoicing/components/catalog-page';
import { SimpleSelect } from '@/modules/ui/components/simple-select';
import { TextField } from '@/modules/ui/components/textfield';
import { MAX_PAYMENT_METHOD_LENGTH, PAYMENT_METHOD_LABEL_I18N_KEYS, PAYMENT_METHODS } from '../due-dates.constants';
import { isKnownPaymentMethod } from '../payment-methods';

/** How it is paid: one of the list, or "other" and the user writes it */
export function PaymentMethodField(props: { value: PaymentMethod | null; onChange: (value: PaymentMethod | null) => void }) {
  const { t } = useI18n();
  // What is being typed. "cash" on the way to "cash on delivery" is a known method: the field stays until it is left
  const [typed, setTyped] = createSignal<string | null>(null);

  const selected = () => {
    if (typed() !== null) {
      return 'other';
    }
    return props.value === null || isKnownPaymentMethod(props.value) ? props.value ?? '' : 'other';
  };
  const text = () => typed() ?? (props.value === 'other' ? '' : props.value ?? '');

  return (
    <FormField label={t('due-dates.schedule.method')}>
      <SimpleSelect
        triggerClass="h-10 w-full"
        aria-label={t('due-dates.schedule.method')}
        value={selected()}
        onChange={(value) => {
          setTyped(null);
          props.onChange(value === '' ? null : value);
        }}
        options={[
          { value: '', label: t('due-dates.schedule.method.none') },
          ...PAYMENT_METHODS.map(method => ({ value: method, label: method === 'other' ? t('due-dates.schedule.method.write') : t(PAYMENT_METHOD_LABEL_I18N_KEYS[method]) })),
        ]}
      />
      <Show when={selected() === 'other'}>
        <TextField
          class="mt-2"
          value={text()}
          maxLength={MAX_PAYMENT_METHOD_LENGTH}
          autocomplete="off"
          aria-label={t('due-dates.schedule.method.write.label')}
          placeholder={t('due-dates.schedule.method.write.placeholder')}
          onInput={(event) => {
            setTyped(event.currentTarget.value);
            props.onChange(event.currentTarget.value.trim() || 'other');
          }}
          onBlur={() => setTyped(null)}
        />
      </Show>
    </FormField>
  );
}
