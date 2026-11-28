import type { Contact } from '@/modules/contacts/contacts.types';
import type { FiscalProfile } from '@/modules/invoicing/invoicing.types';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';

// An A4 page in PDF points, the size of the page the server draws
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;

// The same words as the PDF (delivery-notes.pdf.ts): the paper is in the language of the company, not of the app
const LABELS = {
  es: { title: 'ALBARÁN', from: 'EMISOR', to: 'ENTREGAR A', product: 'PRODUCTO', quantity: 'CANTIDAD', notes: 'OBSERVACIONES', carrier: 'TRANSPORTISTA', carrierFields: 'Nombre y DNI / matrícula', received: 'RECIBÍ CONFORME', receivedFields: 'Nombre, fecha y sello del cliente', signature: 'Firma', date: 'Fecha', phone: 'Tel.', pendingNumber: 'Nº al guardar' },
  en: { title: 'DELIVERY NOTE', from: 'FROM', to: 'DELIVER TO', product: 'PRODUCT', quantity: 'QUANTITY', notes: 'NOTES', carrier: 'CARRIER', carrierFields: 'Name and ID / plate', received: 'RECEIVED IN GOOD ORDER', receivedFields: 'Customer name, date and stamp', signature: 'Signature', date: 'Date', phone: 'Phone', pendingNumber: 'No. on save' },
} as const;

type Party = Partial<Pick<Contact, 'taxId' | 'email' | 'phone' | 'addressLine1' | 'addressLine2' | 'postalCode' | 'city' | 'region'>> & { name: string };

function formatDate(value: string, locale: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

function formatQuantity(valueMillis: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(valueMillis / 1_000);
}

function PartyBlock(props: { title: string; party: Party; accent: string; phoneLabel: string }) {
  const lines = () => [
    props.party.taxId,
    props.party.addressLine1,
    props.party.addressLine2,
    [props.party.postalCode, props.party.city].filter(Boolean).join(' '),
    props.party.region,
    props.party.phone ? `${props.phoneLabel} ${props.party.phone}` : null,
    props.party.email,
  ].filter((line): line is string => Boolean(line));

  return (
    <div class="min-w-0">
      <div class="text-[8px] font-bold text-zinc-500">{props.title}</div>
      <div class="mt-1 text-[11px] font-bold [overflow-wrap:anywhere]" style={{ color: props.accent }}>{props.party.name || '—'}</div>
      <div class="mt-1 space-y-px text-[9px] text-zinc-500 [overflow-wrap:anywhere]">
        <For each={lines()}>{line => <div>{line}</div>}</For>
      </div>
    </div>
  );
}

/**
 * The delivery note as it comes out of the printer: white paper whatever the theme, laid out like the PDF the server
 * draws, scaled as a whole to the width available so it reads the same on a phone as on a wide screen.
 */
export function DeliveryNotePaper(props: {
  number: string | null;
  date: string;
  notes: string;
  items: Array<{ description: string; quantityMillis: number }>;
  customer: Party | null;
  profile: FiscalProfile | null | undefined;
  organizationName: string;
  accentColor: string | null | undefined;
}) {
  const locale = () => props.profile?.locale ?? 'es-ES';
  const labels = () => (locale().toLowerCase().startsWith('es') ? LABELS.es : LABELS.en);
  const accent = () => (props.accentColor && /^#[0-9a-f]{6}$/i.test(props.accentColor) ? props.accentColor : '#111827');
  // Who it is from: the fiscal profile, else just the workspace name, as the PDF
  const seller = (): Party => (props.profile ? { ...props.profile, name: props.profile.legalName } : { name: props.organizationName });
  const visibleItems = () => props.items.filter(item => item.description.trim() !== '');

  const [scale, setScale] = createSignal(1);
  const [pageHeight, setPageHeight] = createSignal(PAGE_HEIGHT);
  let frameRef: HTMLDivElement | undefined;
  let pageRef: HTMLDivElement | undefined;

  onMount(() => {
    const observer = new ResizeObserver(() => {
      setScale((frameRef?.clientWidth ?? PAGE_WIDTH) / PAGE_WIDTH);
      setPageHeight(pageRef?.offsetHeight ?? PAGE_HEIGHT);
    });
    observer.observe(frameRef!);
    observer.observe(pageRef!);
    onCleanup(() => observer.disconnect());
  });

  return (
    <div
      ref={frameRef}
      class="w-full overflow-hidden rounded-md border border-zinc-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(0_0_0/0.18)] dark:border-white/10"
      style={{ 'box-sizing': 'content-box', 'height': `${pageHeight() * scale()}px` }}
    >
      <div
        ref={pageRef}
        class="flex origin-top-left flex-col p-12 font-sans text-zinc-900"
        style={{ 'min-height': `${PAGE_HEIGHT}px`, 'transform': `scale(${scale()})`, 'width': `${PAGE_WIDTH}px` }}
      >
        <div class="flex items-start justify-between gap-6">
          <div class="text-[25px] font-bold leading-none" style={{ color: accent() }}>{labels().title}</div>
          <div class="text-right">
            <div class="text-[13px] font-bold" style={{ color: accent() }}>
              {props.number ? `Nº ${props.number}` : <span class="font-medium italic text-zinc-400">{labels().pendingNumber}</span>}
            </div>
            <div class="mt-0.5 text-[9px] text-zinc-500">{`${labels().date}: ${formatDate(props.date, locale())}`}</div>
          </div>
        </div>
        <div class="mt-5 h-px bg-zinc-200" />

        <div class="mt-4 grid grid-cols-2 gap-14">
          <PartyBlock title={labels().from} party={seller()} accent={accent()} phoneLabel={labels().phone} />
          <PartyBlock title={labels().to} party={props.customer ?? { name: '' }} accent={accent()} phoneLabel={labels().phone} />
        </div>

        <div class="mt-8">
          <div class="flex h-[25px] items-center justify-between px-2 text-[8px] font-bold text-white" style={{ background: accent() }}>
            <span>{labels().product}</span>
            <span>{labels().quantity}</span>
          </div>
          <For each={visibleItems()}>
            {item => (
              <div class="flex min-h-[28px] items-start justify-between gap-6 border-b border-zinc-200 px-2 py-[7px] text-[11px]">
                <span class="min-w-0 [overflow-wrap:anywhere]">{item.description}</span>
                <span class="shrink-0 font-bold">{formatQuantity(item.quantityMillis, locale())}</span>
              </div>
            )}
          </For>
        </div>

        <Show when={props.notes.trim() !== ''}>
          <div class="mt-4">
            <div class="text-[8px] font-bold text-zinc-500">{labels().notes}</div>
            <div class="mt-1 whitespace-pre-wrap text-[9px] text-zinc-700 [overflow-wrap:anywhere]">{props.notes.trim()}</div>
          </div>
        </Show>

        {/* The carrier signs when taking the goods, the customer when receiving them */}
        <div class="mt-auto grid grid-cols-2 gap-5 pt-8">
          <For each={[[labels().carrier, labels().carrierFields], [labels().received, labels().receivedFields]] as const}>
            {([title, fields]) => (
              <div class="flex h-[150px] flex-col rounded-md border border-zinc-200 p-2.5 text-[8px] text-zinc-500">
                <div class="font-bold">{title}</div>
                <div class="mt-0.5">{fields}</div>
                <div class="mt-9 h-px bg-zinc-200" />
                <div class="mt-auto">{labels().signature}</div>
              </div>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
