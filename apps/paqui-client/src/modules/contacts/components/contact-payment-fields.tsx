import type { Setter } from 'solid-js';
import type { ContactInput } from '../contacts.types';
import { createSignal, Show } from 'solid-js';
import { PaymentMethodField } from '@/modules/due-dates/components/payment-method-field';
import { getTermsDays, parsePaymentDays, parseTermsDays } from '@/modules/due-dates/due-dates.models';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { FormField } from '@/modules/invoicing/components/catalog-page';
import { SimpleSelect } from '@/modules/ui/components/simple-select';
import { TextField } from '@/modules/ui/components/textfield';

const TERMS_PRESETS = ['0', '15', '30', '60', '30/60', '30/60/90'];
const CUSTOM_TERMS = 'custom';

/** A list of numbers typed as text: what is typed stays as it is until the field is left */
function NumbersField(props: { value: number[]; separator: string; parse: (text: string) => number[]; onChange: (value: number[]) => void; placeholder: string }) {
  const [typed, setTyped] = createSignal<string | null>(null);

  return (
    <TextField
      value={typed() ?? props.value.join(props.separator)}
      placeholder={props.placeholder}
      autocomplete="off"
      onInput={(event) => {
        setTyped(event.currentTarget.value);
        props.onChange(props.parse(event.currentTarget.value));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** When and how a contact pays, or is paid. The payment days and the method are used on the invoices sent to a customer */
export function ContactPaymentFields(props: { value: ContactInput; onChange: Setter<ContactInput> }) {
  const { t } = useI18n();
  const [isCustom, setIsCustom] = createSignal(false);

  const termsDays = () => getTermsDays(props.value);
  const selectedTerms = () => {
    const terms = termsDays().join('/');
    return isCustom() || (terms !== '' && !TERMS_PRESETS.includes(terms)) ? CUSTOM_TERMS : terms;
  };
  const setTermsDays = (days: number[]) => {
    const [first = null, ...later] = [...new Set(days)].toSorted((a, b) => a - b).slice(0, 24);
    props.onChange(current => ({ ...current, paymentTermsDays: first, laterPaymentTermsDays: later }));
  };

  return (
    <>
      <FormField label={t('contacts.form.payment-terms')}>
        <SimpleSelect
          triggerClass="h-10 w-full"
          aria-label={t('contacts.form.payment-terms')}
          value={selectedTerms()}
          onChange={(value) => {
            setIsCustom(value === CUSTOM_TERMS);
            if (value !== CUSTOM_TERMS) {
              setTermsDays(parseTermsDays(value));
            }
          }}
          options={[
            { value: '', label: t('due-dates.schedule.method.none') },
            ...TERMS_PRESETS.map(terms => ({ value: terms, label: terms === '0' ? t('contacts.payment-terms.on-the-spot') : t('contacts.payment-terms.days', { days: terms }) })),
            { value: CUSTOM_TERMS, label: t('contacts.form.payment-terms.custom') },
          ]}
        />
      </FormField>
      <Show when={selectedTerms() === CUSTOM_TERMS}>
        <FormField label={t('contacts.form.payment-terms.custom-days')}>
          <NumbersField value={termsDays()} separator="/" parse={parseTermsDays} onChange={setTermsDays} placeholder="45/75" />
        </FormField>
      </Show>
      <Show when={props.value.isCustomer}>
        <PaymentMethodField value={props.value.paymentMethod ?? null} onChange={paymentMethod => props.onChange(current => ({ ...current, paymentMethod }))} />
        <div class="sm:col-span-2">
          <FormField label={t('contacts.form.payment-days')}>
            <NumbersField value={props.value.paymentDays ?? []} separator=", " parse={parsePaymentDays} onChange={paymentDays => props.onChange(current => ({ ...current, paymentDays }))} placeholder={t('contacts.form.payment-days.placeholder')} />
          </FormField>
          <p class="mt-1 text-xs text-muted-foreground">{t('contacts.form.payment-days.description')}</p>
        </div>
      </Show>
    </>
  );
}
