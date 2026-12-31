import type { DeliveryNoteItemInput } from '../delivery-notes.types';
import type { Contact } from '@/modules/contacts/contacts.types';
import type { FiscalProfile, InvoiceBranding } from '@/modules/invoicing/invoicing.types';
import { For, Show } from 'solid-js';
import { PaperPage } from '@/modules/ui/components/paper-page';

type Party = { name: string } & Partial<Pick<Contact, 'taxId' | 'addressLine1' | 'addressLine2' | 'postalCode' | 'city' | 'region' | 'phone' | 'email'>>;

// Printed in the language of the company, not in the one of the app: the same words as delivery-notes.pdf.ts in the server
const LABELS = {
  es: { title: 'ALBARÁN', from: 'EMISOR', to: 'ENTREGAR A', product: 'PRODUCTO', quantity: 'CANTIDAD', notes: 'OBSERVACIONES', carrier: 'TRANSPORTISTA', carrierFields: 'Nombre y DNI / matrícula', received: 'RECIBÍ CONFORME', receivedFields: 'Nombre, fecha y sello del cliente', signature: 'Firma', date: 'Fecha', phone: 'Tel.', noNumber: 'Nº automático al guardar' },
  en: { title: 'DELIVERY NOTE', from: 'FROM', to: 'DELIVER TO', product: 'PRODUCT', quantity: 'QUANTITY', notes: 'NOTES', carrier: 'CARRIER', carrierFields: 'Name and ID / plate', received: 'RECEIVED IN GOOD ORDER', receivedFields: 'Customer name, date and stamp', signature: 'Signature', date: 'Date', phone: 'Phone', noNumber: 'Number given on save' },
} as const;

function PartyBlock(props: { title: string; party?: Party | null; accent: string; phoneLabel: string }) {
  const lines = () => {
    const party = props.party;
    return party
      ? [
          party.taxId,
          party.addressLine1,
          party.addressLine2,
          [party.postalCode, party.city].filter(Boolean).join(' '),
          party.region,
          party.phone ? `${props.phoneLabel} ${party.phone}` : null,
          party.email,
        ].filter((line): line is string => Boolean(line))
      : [];
  };

  return (
    <div class="min-w-0 [overflow-wrap:anywhere]">
      <div class="text-[8px] font-bold">{props.title}</div>
      <div class="mt-1.5 text-[11px] font-bold" style={{ color: props.accent }}>{props.party?.name || '—'}</div>
      <div class="mt-1"><For each={lines()}>{line => <div>{line}</div>}</For></div>
    </div>
  );
}

/** The delivery note being edited as it is printed: no prices, and the boxes for the carrier and the customer to sign. */
export function DeliveryNotePreview(props: {
  number: string | null;
  date: string;
  notes: string;
  items: Pick<DeliveryNoteItemInput, 'description' | 'quantityMillis'>[];
  customer?: Party | null;
  profile?: FiscalProfile | null;
  /** Who it comes from while there is no fiscal profile */
  organizationName?: string;
  branding?: InvoiceBranding | null;
}) {
  const locale = () => props.profile?.locale ?? 'es-ES';
  const labels = () => (locale().toLowerCase().startsWith('es') ? LABELS.es : LABELS.en);
  const accent = () => props.branding?.accentColor ?? '#111827';
  const seller = (): Party => (props.profile ? { ...props.profile, name: props.profile.legalName } : { name: props.organizationName ?? '' });
  const visibleItems = () => props.items.filter(item => item.description.trim() !== '');
  const dateLabel = () => {
    const date = new Date(`${props.date}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
  };
  const formatQuantity = (quantityMillis: number) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 3 }).format(quantityMillis / 1_000);

  return (
    <PaperPage class="text-[9px] leading-[1.45] text-zinc-500">
      <div class="flex items-start justify-between gap-6 border-b border-zinc-200 pb-5">
        <div class="text-[25px] font-bold leading-tight" style={{ color: accent() }}>{labels().title}</div>
        <div class="min-w-0 pt-0.5 text-right [overflow-wrap:anywhere]">
          <Show when={props.number} fallback={<div class="text-[11px] italic">{labels().noNumber}</div>}>
            {number => <div class="text-[13px] font-bold" style={{ color: accent() }}>{`Nº ${number()}`}</div>}
          </Show>
          <div>{`${labels().date}: ${dateLabel()}`}</div>
        </div>
      </div>

      <div class="mt-4 grid min-h-[118px] grid-cols-2 gap-14">
        <PartyBlock title={labels().from} party={seller()} accent={accent()} phoneLabel={labels().phone} />
        <PartyBlock title={labels().to} party={props.customer} accent={accent()} phoneLabel={labels().phone} />
      </div>

      {/* Not a table: scaling the page leaves a hairline between the coloured cells of its header */}
      <div class="mt-4 flex justify-between px-2 py-1.5 text-[8px] font-bold text-white" style={{ background: accent() }}>
        <span>{labels().product}</span>
        <span>{labels().quantity}</span>
      </div>
      <For each={visibleItems()}>
        {item => (
          <div data-line class="flex justify-between gap-6 border-b border-zinc-200 px-2 py-1.5 text-[11px] text-zinc-900">
            <span class="min-w-0 [overflow-wrap:anywhere]">{item.description}</span>
            <span class="shrink-0 font-bold tabular-nums">{formatQuantity(item.quantityMillis)}</span>
          </div>
        )}
      </For>

      <Show when={props.notes.trim()}>
        {notes => (
          <div class="mt-4">
            <div class="text-[8px] font-bold">{labels().notes}</div>
            <div class="mt-1 whitespace-pre-line text-zinc-700 [overflow-wrap:anywhere]">{notes()}</div>
          </div>
        )}
      </Show>

      <div class="mt-auto grid grid-cols-2 gap-5 pt-8 text-[8px]">
        <For each={[[labels().carrier, labels().carrierFields], [labels().received, labels().receivedFields]]}>
          {([title, fields]) => (
            <div class="flex h-[150px] flex-col rounded-md border border-zinc-200 p-2.5">
              <div class="font-bold">{title}</div>
              <div>{fields}</div>
              <div class="mt-8 border-t border-zinc-200" />
              <div class="mt-auto">{labels().signature}</div>
            </div>
          )}
        </For>
      </div>
    </PaperPage>
  );
}
