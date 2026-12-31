import { createSignal, createUniqueId, For, Show } from 'solid-js';
import { parsePaymentDays } from '@/modules/due-dates/due-dates.models';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { cn } from '@/modules/shared/style/cn';

/**
 * The days of the month a customer pays on, as many as it has: each one is a chip, and the field next to them adds more.
 * What is being typed already counts, so nothing is lost if the form is saved without leaving the field.
 */
export function PaymentDaysField(props: { value: number[]; onChange: (days: number[]) => void }) {
  const { t } = useI18n();
  const id = createUniqueId();
  const [typed, setTyped] = createSignal('');
  // The chips while something is typed: without the days still in the field
  const [chipsWhileTyping, setChipsWhileTyping] = createSignal<number[] | null>(null);
  let inputRef: HTMLInputElement | undefined;

  const chips = () => chipsWhileTyping() ?? props.value;
  const isWrong = () => [...typed().matchAll(/\d+/g)].some(([day]) => Number(day) < 1 || Number(day) > 31);

  const finishTyping = () => {
    setChipsWhileTyping(null);
    setTyped('');
    inputRef!.value = '';
  };

  const type = (text: string) => {
    const current = chips();
    setChipsWhileTyping(current);
    setTyped(text);
    // The browser does not let the form be saved with a day that does not exist
    inputRef!.setCustomValidity(isWrong() ? t('contacts.form.payment-days.wrong') : '');
    props.onChange([...new Set([...current, ...parsePaymentDays(text)])].toSorted((a, b) => a - b));

    // "10," or "10 ": that day is done, on to the next one
    if (!isWrong() && /\d[\s,;.]+$/.test(text)) {
      finishTyping();
    }
  };

  const remove = (day: number) => {
    const isTyping = typed() !== '';
    props.onChange(props.value.filter(other => other !== day));
    setChipsWhileTyping(current => (isTyping && current !== null ? current.filter(other => other !== day) : null));
    inputRef!.focus();
  };

  return (
    <div>
      <label for={id} class="block text-sm font-medium">{t('contacts.form.payment-days')}</label>
      <div class={cn('mt-1.5 flex min-h-10 w-full flex-wrap items-center gap-1.5 rounded-md border border-input bg-field px-2 py-1 text-sm shadow-xs transition-[color,box-shadow,border-color] focus-within:(border-ring ring-3 ring-ring/30)', isWrong() && 'border-destructive')}>
        <For each={chips()}>
          {day => (
            <span class="flex h-7 items-center gap-0.5 rounded bg-secondary pl-2 pr-0.5 text-secondary-foreground">
              {t('contacts.form.payment-days.day', { day })}
              <button
                type="button"
                class="flex size-6 items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:(ring-1.5 ring-ring)"
                aria-label={t('contacts.form.payment-days.remove', { day })}
                onClick={() => remove(day)}
              >
                <span class="i-tabler-x size-3.5" />
              </button>
            </span>
          )}
        </For>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="text"
          autocomplete="off"
          class="h-7 min-w-32 flex-1 bg-transparent px-1 outline-none [@media(pointer:fine)]:text-sm! placeholder:text-muted-foreground"
          placeholder={t(chips().length === 0 ? 'contacts.form.payment-days.placeholder' : 'contacts.form.payment-days.add')}
          aria-describedby={`${id}-description`}
          aria-invalid={isWrong()}
          value={typed()}
          onInput={event => type(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && typed().trim() !== '' && !isWrong()) {
              // Adds the day instead of saving the form
              event.preventDefault();
              finishTyping();
            }
            const last = chips().at(-1);
            if (event.key === 'Backspace' && typed() === '' && last !== undefined) {
              remove(last);
            }
          }}
          onBlur={() => {
            if (!isWrong()) {
              finishTyping();
            }
          }}
        />
      </div>
      <p id={`${id}-description`} class={cn('mt-1 text-xs', isWrong() ? 'text-destructive' : 'text-muted-foreground')}>
        <Show when={isWrong()} fallback={t('contacts.form.payment-days.description')}>
          {t('contacts.form.payment-days.wrong')}
        </Show>
      </p>
    </div>
  );
}
