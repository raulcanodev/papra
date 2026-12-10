import type { Invoice, InvoiceDeliveryNote, InvoiceDraftInput, InvoiceItemInput, InvoiceTemplateId, InvoicingProduct } from '../invoicing.types';
import type { Contact } from '@/modules/contacts/contacts.types';
import type { DeliveryNote } from '@/modules/delivery-notes/delivery-notes.types';
import type { PaymentMethod } from '@/modules/due-dates/due-dates.types';
import { A, useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { createMutation, useQuery } from '@tanstack/solid-query';
import { createEffect, createSignal, Index, on, Show } from 'solid-js';
import { ContactFormFields, emptyContact } from '@/modules/contacts/components/contact-form';
import { createContact, fetchContacts, getContactsQueryKey } from '@/modules/contacts/contacts.services';
import { InvoiceDeliveryNotesField } from '@/modules/delivery-notes/components/invoice-delivery-notes-field';
import { PAYMENT_METHOD_LABEL_I18N_KEYS, PAYMENT_METHODS } from '@/modules/due-dates/due-dates.constants';
import { getDocumentLocale } from '@/modules/i18n/document-locale';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { getContactPricesQueryKey } from '@/modules/pricing/components/contact-price-list-field';
import { fetchContactPrices } from '@/modules/pricing/pricing.services';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { queryClient } from '@/modules/shared/query/query-client';
import { cn } from '@/modules/shared/style/cn';
import { useUnsavedChangesGuard } from '@/modules/shared/unsaved-changes';
import { Badge } from '@/modules/ui/components/badge';
import { Button } from '@/modules/ui/components/button';
import { DecimalField } from '@/modules/ui/components/decimal-field';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/modules/ui/components/dialog';
import { EditorBar } from '@/modules/ui/components/editor-bar';
import { SimpleCheckbox } from '@/modules/ui/components/simple-checkbox';
import { SimpleSelect } from '@/modules/ui/components/simple-select';
import { createToast } from '@/modules/ui/components/sonner';
import { Switch, SwitchControl, SwitchLabel, SwitchThumb } from '@/modules/ui/components/switch';
import { TextArea } from '@/modules/ui/components/textarea';
import { TextField } from '@/modules/ui/components/textfield';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/modules/ui/components/tooltip';
import { getOrganizationRouteHref } from '@/modules/ui/navigation/organization-navigation';
import { useReturnHref } from '@/modules/ui/navigation/return-to';
import { FormField, SaveButton } from '../components/catalog-page';
import { CustomerSelector, customerSummary } from '../components/customer-selector';
import { getLineNetMinor, InvoicePreview } from '../components/invoice-preview';
import { getProductsQueryKey } from '../components/product-form';
import { ProductSelector } from '../components/product-selector';
import { WITHHOLDING_RATES_BPS } from '../invoicing.constants';
import { isInvoiceItemReady } from '../invoicing.models';
import { createInvoice, createProduct, downloadInvoicePdf, downloadInvoicePreview, fetchFiscalProfile, fetchInvoice, fetchInvoiceBranding, fetchInvoiceSeries, fetchProducts, fetchTaxRates, issueInvoice, sendInvoice, updateInvoice } from '../invoicing.services';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'MXN', 'CAD', 'AUD'];
const FALLBACK_TAX_RATES_BPS = [0, 400, 1_000, 2_100];

const today = () => new Date().toISOString().slice(0, 10);
function plusDays(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
const newLine = (taxRateBps = 2_100): InvoiceItemInput => ({ description: '', quantityMillis: 1_000, unitPriceMinor: 0, taxRateBps, discountRateBps: 0, discountMinor: 0 });

function formatMoney(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat(getDocumentLocale(), { style: 'currency', currency }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

function IssuedChoice(props: { icon: string; primary?: boolean; disabled?: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={() => props.onClick()}
      class={cn(
        'flex min-h-14 w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm font-medium transition-colors disabled:(cursor-not-allowed opacity-50)',
        props.primary ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'hover:bg-muted',
      )}
    >
      <div class={cn('size-5 shrink-0', props.icon)} />
      <span class="min-w-0 [overflow-wrap:anywhere]">{props.children}</span>
    </button>
  );
}

function SectionTitle(props: { children?: string }) {
  return <h2 class="mb-3 text-[15px] font-semibold">{props.children}</h2>;
}

// Also the editor of proformas: the same lines and totals, without what only an invoice needs (series, due date,
// delivery notes) and saved instead of issued
export function CreateInvoicePage(props: { isProforma?: boolean }) {
  const { t } = useI18n();
  const { getErrorMessage } = useI18nApiErrors();
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const contactsQuery = useQuery(() => ({ queryKey: getContactsQueryKey({ organizationId: params.organizationId }), queryFn: () => fetchContacts({ organizationId: params.organizationId }) }));
  const profileQuery = useQuery(() => ({ queryKey: ['invoicing', params.organizationId, 'profile'], queryFn: () => fetchFiscalProfile({ organizationId: params.organizationId }) }));
  const brandingQuery = useQuery(() => ({ queryKey: ['invoicing', params.organizationId, 'branding'], queryFn: () => fetchInvoiceBranding({ organizationId: params.organizationId }) }));
  const productsQuery = useQuery(() => ({ queryKey: getProductsQueryKey({ organizationId: params.organizationId }), queryFn: () => fetchProducts({ organizationId: params.organizationId }) }));
  const taxesQuery = useQuery(() => ({ queryKey: ['invoicing', params.organizationId, 'tax-rates'], queryFn: () => fetchTaxRates({ organizationId: params.organizationId }) }));
  const seriesQuery = useQuery(() => ({ queryKey: ['invoicing', params.organizationId, 'series'], queryFn: () => fetchInvoiceSeries({ organizationId: params.organizationId }) }));
  const invoiceQuery = useQuery(() => ({
    queryKey: ['invoicing', params.organizationId, 'invoices', params.invoiceId],
    queryFn: () => fetchInvoice({ organizationId: params.organizationId, invoiceId: params.invoiceId }),
    enabled: Boolean(params.invoiceId),
  }));
  const isProforma = () => props.isProforma === true || invoiceQuery.data?.invoice.status === 'proforma';
  const { returnHref } = useReturnHref(() => `${getOrganizationRouteHref({ organizationId: params.organizationId, routeId: 'invoices' })}${isProforma() ? '?tab=proformas' : ''}`);

  const [customerId, setCustomerId] = createSignal('');
  const [seriesId, setSeriesId] = createSignal('');
  const [requestedNumber, setRequestedNumber] = createSignal<number | null>(null);
  const [restartNumbering, setRestartNumbering] = createSignal(false);
  const [numberDialogOpen, setNumberDialogOpen] = createSignal(false);
  const [numberInput, setNumberInput] = createSignal('');
  const validNumber = () => /^\d+$/.test(numberInput()) && Number(numberInput()) >= 1 && Number(numberInput()) <= 999_999_999;
  const [salesRepresentativeId, setSalesRepresentativeId] = createSignal('');
  const [issueDate, setIssueDate] = createSignal(today());
  const [hasDueDate, setHasDueDate] = createSignal(false);
  const [dueDate, setDueDate] = createSignal(plusDays(30));
  const [paymentMethod, setPaymentMethod] = createSignal<PaymentMethod | null>(null);
  const [currency, setCurrency] = createSignal('EUR');
  const [templateId, setTemplateId] = createSignal<InvoiceTemplateId>('minimal');
  const [withholdingRateBps, setWithholdingRateBps] = createSignal<number | null>(null);
  const [equivalenceSurcharge, setEquivalenceSurcharge] = createSignal(false);
  const [notes, setNotes] = createSignal('');
  const [items, setItems] = createSignal<InvoiceItemInput[]>([newLine()]);
  const [deliveryNotes, setDeliveryNotes] = createSignal<InvoiceDeliveryNote[]>([]);
  const [savedDeliveryNotes, setSavedDeliveryNotes] = createSignal<InvoiceDeliveryNote[]>([]);
  const [deliveryNotesAddedToItems, setDeliveryNotesAddedToItems] = createSignal<string[]>([]);
  const [isMoreDetailsOpen, setIsMoreDetailsOpen] = createSignal(false);
  const [isCustomerDialogOpen, setIsCustomerDialogOpen] = createSignal(false);
  const [isProformaSaveOpen, setIsProformaSaveOpen] = createSignal(false);
  const [newCustomer, setNewCustomer] = createSignal(emptyContact({ isCustomer: true }));
  // The lines whose discount field is open: a line with a discount always shows it
  const [discountLines, setDiscountLines] = createSignal<number[]>([]);
  // The lines whose discount is a fixed amount instead of a percentage: a line with an amount off always is
  const [amountDiscountLines, setAmountDiscountLines] = createSignal<number[]>([]);
  const isAmountDiscount = (index: number) => (items()[index]?.discountMinor ?? 0) > 0 || amountDiscountLines().includes(index);
  // The invoice just issued: the dialog then offers to send it or download it
  const [issuedInvoice, setIssuedInvoice] = createSignal<Invoice | null>(null);

  // Leaving a draft with changes asks first
  const leaveGuard = useUnsavedChangesGuard({
    snapshot: () => ({ requestedNumber: requestedNumber(), restartNumbering: restartNumbering(), customerId: customerId(), seriesId: seriesId(), salesRepresentativeId: salesRepresentativeId(), issueDate: issueDate(), dueDate: hasDueDate() ? dueDate() : null, paymentMethod: paymentMethod(), currency: currency(), templateId: templateId(), withholdingRateBps: withholdingRateBps(), equivalenceSurcharge: equivalenceSurcharge(), notes: notes(), items: items(), deliveryNotes: deliveryNotes().map(({ id }) => id) }),
  });

  let loadedInvoiceId: string | undefined;
  createEffect(() => {
    const invoice = invoiceQuery.data?.invoice;
    if (!invoice || loadedInvoiceId === invoice.id) {
      return;
    }

    loadedInvoiceId = invoice.id;
    setCustomerId(invoice.customerId);
    setSeriesId(invoice.seriesId ?? '');
    setRequestedNumber(invoice.requestedNumber ?? null);
    setRestartNumbering(invoice.restartNumbering ?? false);
    setSalesRepresentativeId(invoice.salesRepresentativeId ?? '');
    setIssueDate(invoice.issueDate.toISOString().slice(0, 10));
    setHasDueDate(invoice.dueDate !== null);
    setDueDate(invoice.dueDate?.toISOString().slice(0, 10) ?? plusDays(30));
    setPaymentMethod(invoice.paymentMethod ?? null);
    setCurrency(invoice.currency);
    setTemplateId(invoice.templateId);
    setWithholdingRateBps(invoice.withholdingRateBps);
    setEquivalenceSurcharge(invoice.equivalenceSurcharge ?? false);
    setNotes(invoice.notes ?? '');
    setItems(invoice.items?.map(item => ({
      productId: item.productId,
      description: item.description,
      quantityMillis: item.quantityMillis,
      unitPriceMinor: item.unitPriceMinor,
      taxRateBps: item.taxRateBps,
      discountRateBps: item.discountRateBps,
      discountMinor: item.discountMinor ?? 0,
    })) ?? [newLine()]);
    setDeliveryNotes(invoice.deliveryNotes ?? []);
    setSavedDeliveryNotes(invoice.deliveryNotes ?? []);
    setDeliveryNotesAddedToItems((invoice.deliveryNotes ?? []).map(deliveryNote => deliveryNote.id));
    leaveGuard.resetBaseline();
  });

  // The customer price list: picking a product uses its price there and the list discount, else the catalog price
  const contactPricesQuery = useQuery(() => ({
    queryKey: getContactPricesQueryKey({ organizationId: params.organizationId, contactId: customerId() }),
    queryFn: () => fetchContactPrices({ organizationId: params.organizationId, contactId: customerId() }),
    enabled: customerId() !== '',
  }));
  const customerPriceList = () => (customerId() === '' ? null : contactPricesQuery.data?.priceList ?? null);
  const getProductPricing = (product: { id: string; unitPriceMinor: number }) => {
    const listPrice = contactPricesQuery.data?.prices.find(price => price.productId === product.id);
    return listPrice && customerPriceList()
      ? { unitPriceMinor: listPrice.priceMinor, discountRateBps: customerPriceList()!.discountRateBps }
      : { unitPriceMinor: product.unitPriceMinor, discountRateBps: 0 };
  };

  // A new invoice follows the customer: when it changes, the product lines take the prices of its price list
  createEffect(on(() => contactPricesQuery.data, (data) => {
    if (!data || params.invoiceId) {
      return;
    }
    const products = productsQuery.data?.products ?? [];
    setItems(current => current.map((item) => {
      const product = item.productId === null || item.productId === undefined ? undefined : products.find(candidate => candidate.id === item.productId);
      return product ? { ...item, ...getProductPricing(product) } : item;
    }));
  }, { defer: true }));

  // Untouched new invoices use the fiscal profile default withholding, an edited invoice keeps its own
  const effectiveWithholdingRateBps = () => withholdingRateBps() ?? profileQuery.data?.profile?.defaultWithholdingRateBps ?? 0;

  const defaultTaxRateBps = () => taxesQuery.data?.taxRates.find(tax => tax.isDefault)?.rateBps;
  createEffect(() => {
    const rateBps = defaultTaxRateBps();
    const [first] = items();
    if (rateBps !== undefined && items().length === 1 && first && first.description === '' && first.unitPriceMinor === 0 && first.taxRateBps !== rateBps) {
      setItems([newLine(rateBps)]);
    }
  });

  const taxRates = () => taxesQuery.data?.taxRates.length ? taxesQuery.data.taxRates : FALLBACK_TAX_RATES_BPS.map(rateBps => ({ id: String(rateBps), name: t('invoicing.editor.vat'), rateBps }));
  const customers = () => (contactsQuery.data?.contacts ?? []).filter(contact => contact.isCustomer);
  const salesRepresentatives = () => (contactsQuery.data?.contacts ?? []).filter(contact => contact.isSalesRepresentative);
  const selectedCustomer = () => customers().find(customer => customer.id === customerId());

  const selectedSeries = () => {
    const series = seriesQuery.data?.series ?? [];
    return series.find(item => item.id === seriesId()) ?? series.find(item => item.isDefault) ?? series[0];
  };
  const openNumberDialog = () => {
    const series = selectedSeries();
    setNumberInput(String(requestedNumber() ?? series?.nextNumber ?? 1).padStart(series?.padding ?? 4, '0'));
    setNumberDialogOpen(true);
  };
  const applyNumber = (restart: boolean) => {
    if (!validNumber()) {
      return;
    }
    setRequestedNumber(Number(numberInput()));
    setRestartNumbering(restart);
    setSeriesId(selectedSeries()?.id ?? '');
    setNumberDialogOpen(false);
  };

  const invoiceNumber = () => {
    if (isProforma()) {
      return null;
    }

    const number = invoiceQuery.data?.invoice.number;
    if (number) {
      return number;
    }

    const series = selectedSeries();
    return series ? `${series.prefix}${String(requestedNumber() ?? series.nextNumber).padStart(series.padding, '0')}` : null;
  };

  const editorTitle = () => {
    if (isProforma()) {
      return params.invoiceId ? t('invoicing.status.proforma') : t('invoicing.proformas.new');
    }

    return invoiceNumber() ?? t('invoicing.editor.new-title');
  };

  const numberTitle = () => (
    <Show when={!isProforma() && selectedSeries()} fallback={editorTitle()}>
      <button type="button" class="inline-flex items-center gap-2 rounded hover:text-primary focus-visible:outline focus-visible:outline-2" onClick={openNumberDialog} aria-label={t('invoicing.number.edit')}>
        {editorTitle()}
        <span class="i-tabler-pencil size-4 shrink-0 text-muted-foreground" />
      </button>
    </Show>
  );

  const selectCustomer = (customer: Contact) => {
    if (customer.id !== customerId()) {
      setDeliveryNotes([]);
      setSavedDeliveryNotes([]);
      setDeliveryNotesAddedToItems([]);
    }
    setCustomerId(customer.id);
    // A retailer customer under the equivalence surcharge gets it by default, it can still be unchecked on this invoice
    setEquivalenceSurcharge(customer.equivalenceSurcharge ?? false);
    setCurrency(customer.currency);
    // A customer without payment terms takes the ones of the fiscal profile
    setDueDate(plusDays(customer.paymentTermsDays ?? profileQuery.data?.profile?.paymentTermsDays ?? 30));
    // A due date is opt-in, unless this customer has payment terms of its own
    setHasDueDate(current => current || (customer.paymentTermsDays ?? null) !== null);
  };

  // A new invoice opened from a customer's page (?customerId=) starts with that customer chosen
  let isCustomerParamApplied = false;
  createEffect(() => {
    const customerIdParam = typeof searchParams.customerId === 'string' ? searchParams.customerId : undefined;
    if (params.invoiceId || customerIdParam === undefined || isCustomerParamApplied || profileQuery.isLoading) {
      return;
    }

    const customer = customers().find(candidate => candidate.id === customerIdParam);
    if (customer) {
      isCustomerParamApplied = true;
      selectCustomer(customer);
    }
  });

  const openNewCustomerDialog = (name: string) => {
    setNewCustomer(emptyContact({ isCustomer: true, name, currency: currency() }));
    setIsCustomerDialogOpen(true);
  };

  const createCustomerMutation = createMutation(() => ({
    mutationFn: () => createContact({ organizationId: params.organizationId, contact: newCustomer() }),
    onSuccess: async ({ contact }) => {
      await queryClient.invalidateQueries({ queryKey: getContactsQueryKey({ organizationId: params.organizationId }) });
      selectCustomer(contact);
      setIsCustomerDialogOpen(false);
      createToast({ type: 'success', message: t('invoicing.editor.customer.toast.created') });
    },
    onError: () => createToast({ type: 'error', message: t('invoicing.editor.customer.toast.error') }),
  }));

  const buildDraft = (): InvoiceDraftInput => ({
    requestedNumber: isProforma() ? null : requestedNumber(),
    restartNumbering: !isProforma() && restartNumbering(),
    customerId: customerId(),
    isProforma: isProforma(),
    seriesId: isProforma() ? null : seriesId() || null,
    salesRepresentativeId: salesRepresentativeId() || null,
    issueDate: new Date(`${issueDate()}T00:00:00.000Z`),
    dueDate: !isProforma() && hasDueDate() ? new Date(`${dueDate()}T00:00:00.000Z`) : null,
    paymentMethod: paymentMethod(),
    currency: currency(),
    templateId: templateId(),
    withholdingRateBps: effectiveWithholdingRateBps(),
    equivalenceSurcharge: equivalenceSurcharge(),
    notes: notes() || null,
    items: items(),
    deliveryNoteIds: isProforma() ? undefined : deliveryNotes().map(deliveryNote => deliveryNote.id),
  });

  const previewMutation = createMutation(() => ({
    mutationFn: async () => downloadInvoicePreview({ organizationId: params.organizationId, invoice: buildDraft(), filename: isProforma() ? t('invoicing.proformas.preview.filename') : `${invoiceNumber() ?? t('invoicing.editor.new-title')}-${t('invoicing.editor.preview.suffix')}` }),
    onError: () => createToast({ type: 'error', message: t('invoicing.editor.preview.error') }),
  }));

  const saveDraft = async () => {
    const draft = buildDraft();
    return params.invoiceId
      ? updateInvoice({ organizationId: params.organizationId, invoiceId: params.invoiceId, invoice: draft })
      : createInvoice({ organizationId: params.organizationId, invoice: draft });
  };

  const mutation = createMutation(() => ({
    mutationFn: async ({ issue }: { issue: boolean }) => {
      const { invoice } = await saveDraft();
      return issue ? issueInvoice({ organizationId: params.organizationId, invoiceId: invoice.id }) : { invoice };
    },
    onSuccess: ({ invoice }, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['invoicing', params.organizationId, 'invoices'] });
      if (variables.issue) {
        void queryClient.invalidateQueries({ queryKey: ['invoicing', params.organizationId, 'series'] });
        leaveGuard.markSaved();
        setIssuedInvoice(invoice);
        return;
      }
      createToast({ type: 'success', message: t(isProforma() ? 'invoicing.proformas.toast.saved' : 'invoicing.editor.toast.draft-saved') });
      leaveGuard.afterSave(() => navigate(returnHref()));
    },
    onError: error => createToast({ type: 'error', message: getErrorMessage({ error, defaultMessage: t('invoicing.editor.toast.error') }) }),
  }));

  const finishProformaMutation = createMutation(() => ({
    mutationFn: async (finish: 'send' | 'download' | 'save') => {
      const { invoice } = await saveDraft();
      // It is saved from here on: whatever fails next the page leaves, or saving again would create it twice
      void queryClient.invalidateQueries({ queryKey: ['invoicing', params.organizationId, 'invoices'] });
      leaveGuard.markSaved();
      try {
        if (finish === 'send') {
          await sendInvoice({ organizationId: params.organizationId, invoiceId: invoice.id });
          void queryClient.invalidateQueries({ queryKey: ['invoicing', params.organizationId, 'invoices'] });
        }
        if (finish === 'download') {
          await downloadInvoicePdf({ organizationId: params.organizationId, invoiceId: invoice.id, filename: t('invoicing.proformas.preview.filename') });
        }
        createToast({ type: 'success', message: t(finish === 'send' ? 'invoicing.proformas.toast.sent' : 'invoicing.proformas.toast.saved') });
      } catch {
        createToast({ type: 'error', message: t(finish === 'send' ? 'invoicing.proformas.toast.send-error' : 'invoicing.proformas.toast.download-error') });
      }
    },
    onSuccess: () => leaveGuard.afterSave(() => navigate(returnHref())),
    onError: error => createToast({ type: 'error', message: getErrorMessage({ error, defaultMessage: t('invoicing.editor.toast.error') }) }),
  }));

  const sendMutation = createMutation(() => ({
    mutationFn: (invoiceId: string) => sendInvoice({ organizationId: params.organizationId, invoiceId }),
    onSuccess: () => {
      createToast({ type: 'success', message: t('invoicing.invoices.toast.sent') });
      void queryClient.invalidateQueries({ queryKey: ['invoicing', params.organizationId, 'invoices'] });
      navigate(returnHref());
    },
    onError: () => createToast({ type: 'error', message: t('invoicing.invoices.toast.send-error') }),
  }));

  const downloadIssuedInvoice = async (invoice: Invoice) => {
    try {
      await downloadInvoicePdf({ organizationId: params.organizationId, invoiceId: invoice.id, filename: invoice.number ?? invoice.id });
    } catch {
      createToast({ type: 'error', message: t('invoicing.editor.issued.download-error') });
    }
  };

  const updateItem = (index: number, patch: Partial<InvoiceItemInput>) => setItems(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  const setDiscountMode = (index: number, mode: 'percent' | 'amount') => {
    updateItem(index, { discountRateBps: 0, discountMinor: 0 });
    setAmountDiscountLines(current => mode === 'amount' ? [...new Set([...current, index])] : current.filter(line => line !== index));
  };
  const applyProduct = (index: number, name: string, product: InvoicingProduct | null) => {
    updateItem(index, product
      ? { productId: product.id, description: product.name, taxRateBps: product.taxRateBps, ...getProductPricing(product) }
      : { productId: null, description: name });
  };

  const createLineProduct = async (index: number, name: string) => {
    const line = items()[index] ?? newLine(defaultTaxRateBps());
    try {
      const { product } = await createProduct({
        organizationId: params.organizationId,
        product: { name, description: null, unit: 'unidad', unitPriceMinor: line.unitPriceMinor, currency: currency(), taxRateBps: line.taxRateBps, icon: null, iconColor: null, contactId: null, imageDocumentId: null },
      });
      void queryClient.invalidateQueries({ queryKey: getProductsQueryKey({ organizationId: params.organizationId }) });
      createToast({ type: 'success', message: t('invoicing.products.toast.saved') });
      return product;
    } catch (error) {
      createToast({ type: 'error', message: t('invoicing.products.toast.error') });
      throw error;
    }
  };

  const addDeliveryNotes = (notesToAdd: DeliveryNote[]) => {
    setDeliveryNotes(current => [
      ...current,
      ...notesToAdd
        .filter(note => !current.some(existing => existing.id === note.id))
        .map(({ id, number, date }) => ({ id, number, date })),
    ]);

    const notesWithNewItems = notesToAdd.filter(note => !deliveryNotesAddedToItems().includes(note.id));
    setDeliveryNotesAddedToItems(current => [...new Set([...current, ...notesToAdd.map(note => note.id)])]);
    const products = productsQuery.data?.products ?? [];
    const addedLines = notesWithNewItems.flatMap(note => note.items ?? []).map((item): InvoiceItemInput => {
      const product = item.productId ? products.find(candidate => candidate.id === item.productId) : undefined;
      return {
        productId: product?.id ?? null,
        description: product?.name ?? item.description,
        quantityMillis: item.quantityMillis,
        taxRateBps: product?.taxRateBps ?? defaultTaxRateBps() ?? 2_100,
        ...(product ? getProductPricing(product) : { unitPriceMinor: 0, discountRateBps: 0 }),
      };
    });

    setItems((current) => {
      const next = current.length === 1 && current[0]?.description === '' ? [] : [...current];
      for (const line of addedLines) {
        const index = next.findIndex(existing => existing.productId === line.productId
          && existing.description === line.description
          && existing.unitPriceMinor === line.unitPriceMinor
          && existing.taxRateBps === line.taxRateBps
          && existing.discountRateBps === line.discountRateBps
          && (existing.discountMinor ?? 0) === (line.discountMinor ?? 0));
        if (index === -1) {
          next.push(line);
        } else {
          next[index] = { ...next[index]!, quantityMillis: next[index]!.quantityMillis + line.quantityMillis };
        }
      }
      return next.length > 0 ? next : [newLine(defaultTaxRateBps())];
    });
  };

  const canSubmit = () => Boolean((!params.invoiceId || !invoiceQuery.isLoading) && customerId() && (isProforma() || !hasDueDate() || dueDate()) && items().length && items().every(isInvoiceItemReady));
  const canIssue = () => canSubmit() && Boolean(profileQuery.data?.profile);

  const saveLabel = () => t(isProforma() ? 'invoicing.proformas.save' : 'invoicing.editor.save-draft');
  const startSave = () => {
    if (isProforma()) {
      setIsProformaSaveOpen(true);
      return;
    }
    mutation.mutate({ issue: false });
  };

  leaveGuard.setSave({
    get label() {
      return saveLabel();
    },
    canSave: canSubmit,
    run: async () => mutation.mutateAsync({ issue: false }),
  });

  return (
    <div class="w-full px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8">
      {leaveGuard.elements}
      {/* On a phone the preview, and its buttons, come after the whole form: the bar keeps them on top */}
      <EditorBar
        class="md:hidden"
        backHref={returnHref()}
        backLabel={t('invoicing.editor.back')}
        title={numberTitle()}
        secondaryActions={[{ label: t('invoicing.editor.preview'), icon: 'i-tabler-eye', disabled: !canSubmit(), isLoading: previewMutation.isPending, onSelect: () => previewMutation.mutate() }]}
        actions={(
          <>
            <Button type="button" size="sm" disabled={!canSubmit()} isLoading={mutation.isPending && !mutation.variables?.issue} onClick={startSave}>
              {saveLabel()}
            </Button>
            <Show when={!isProforma()}>
              <Button type="button" size="sm" disabled={!canIssue()} isLoading={mutation.isPending && mutation.variables?.issue} onClick={() => mutation.mutate({ issue: true })}>
                {t('invoicing.editor.issue')}
              </Button>
            </Show>
          </>
        )}
      />
      <div class="grid w-full gap-10 lg:(grid-cols-[minmax(0,460px)_minmax(0,560px)] justify-center) xl:gap-14">
        {/* Form */}
        <form class="min-w-0 space-y-10" onSubmit={event => event.preventDefault()}>
          <div class="flex items-center justify-end gap-4 md:justify-between">
            <div class="hidden min-w-0 items-center gap-2.5 md:flex">
              <Button as={A} href={returnHref()} variant="ghost" size="icon-sm" class="-ml-2 text-muted-foreground" aria-label={t('invoicing.editor.back')}>
                <div class="i-tabler-arrow-left size-4" />
              </Button>
              <h1 class="truncate text-[28px] font-semibold tracking-tight">{numberTitle()}</h1>
              <Show when={!isProforma()}>
                <Badge variant="secondary">{t('invoicing.status.draft')}</Badge>
              </Show>
            </div>
            <SimpleSelect
              aria-label={t('invoicing.common.currency')}
              class="shrink-0"
              triggerClass="h-8 w-auto gap-2 rounded-full border-transparent bg-muted px-3 font-medium shadow-none hover:bg-accent"
              value={currency()}
              onChange={setCurrency}
              options={(CURRENCIES.includes(currency()) ? CURRENCIES : [currency(), ...CURRENCIES]).map(code => ({ value: code, label: code }))}
            />
          </div>

          <Show when={profileQuery.data && !profileQuery.data.profile}>
            <div class="flex items-center justify-between gap-4 rounded-xl border border-warning/30 bg-warning/5 p-4">
              <div>
                <div class="text-sm font-medium">{t('invoicing.editor.profile-missing.title')}</div>
                <div class="text-sm text-muted-foreground">{t('invoicing.editor.profile-missing.description')}</div>
              </div>
              <Button as={A} size="sm" variant="outline" href={getOrganizationRouteHref({ organizationId: params.organizationId, routeId: 'settingsFiscalProfile' })}>{t('invoicing.editor.profile-missing.action')}</Button>
            </div>
          </Show>

          {/* Customer */}
          <section>
            <SectionTitle>{t('invoicing.editor.customer')}</SectionTitle>
            <Show
              when={selectedCustomer()}
              fallback={<CustomerSelector customers={customers()} onSelect={selectCustomer} onCreate={openNewCustomerDialog} />}
            >
              {customer => (
                <div class="flex items-start gap-3">
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium">
                    {customer().name.trim().charAt(0).toUpperCase()}
                  </span>
                  <div class="min-w-0 flex-1 text-sm">
                    <div class="truncate font-medium">{customer().name}</div>
                    <div class="truncate text-xs text-muted-foreground">{customer().email || t('invoicing.editor.customer.no-email')}</div>
                    <Show when={customerSummary(customer())}>{summary => <div class="truncate text-xs text-muted-foreground">{summary()}</div>}</Show>
                    <Show when={customerPriceList()}>
                      {priceList => (
                        <div class="mt-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-px text-[11px] font-medium text-primary">
                          <div class="i-tabler-tags size-3" />
                          {priceList().discountRateBps > 0 ? t('pricing.invoice.price-list-discount', { name: priceList().name, discount: priceList().discountRateBps / 100 }) : t('pricing.invoice.price-list', { name: priceList().name })}
                        </div>
                      )}
                    </Show>
                  </div>
                  <Button type="button" size="sm" class="h-7" onClick={() => setCustomerId('')}>{t('invoicing.editor.customer.change')}</Button>
                </div>
              )}
            </Show>
          </section>

          {/* Items */}
          <section>
            <div class="mb-3 flex items-center justify-between gap-3">
              <h2 class="text-[15px] font-semibold">{t('invoicing.editor.items')}</h2>
              <Button type="button" variant="outline" size="sm" class="gap-1.5" onClick={() => setItems(current => [...current, newLine(defaultTaxRateBps())])}>
                <div class="i-tabler-plus size-4" />
                {t('invoicing.editor.item.add')}
              </Button>
            </div>
            <Show when={customerId() && !isProforma()}>
              <InvoiceDeliveryNotesField
                organizationId={params.organizationId}
                customerId={customerId()}
                deliveryNotes={deliveryNotes()}
                savedDeliveryNotes={savedDeliveryNotes()}
                onAdd={addDeliveryNotes}
                onRemove={deliveryNoteId => setDeliveryNotes(current => current.filter(note => note.id !== deliveryNoteId))}
              />
            </Show>
            <div class="divide-y border-y">
              <Index each={items()}>
                {(item, index) => (
                  <div class="flex gap-3 py-5">
                    <div class="-mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold tabular-nums text-background" aria-hidden="true">
                      {index + 1}
                    </div>
                    <div class="min-w-0 flex-1 space-y-4">
                      <div class="flex items-end gap-2">
                        <FormField label={t('invoicing.editor.item.product')} class="min-w-0 flex-1">
                          <ProductSelector
                            products={productsQuery.data?.products ?? []}
                            value={item().description}
                            selectedProductId={item().productId}
                            onChange={(name, product) => applyProduct(index, name, product)}
                            onCreate={name => createLineProduct(index, name)}
                          />
                        </FormField>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          class="mb-0.5 text-red-600"
                          aria-label={t('invoicing.editor.item.remove')}
                          disabled={items().length === 1}
                          onClick={() => {
                            setItems(current => current.filter((_, itemIndex) => itemIndex !== index));
                            const shift = (lines: number[]) => lines.filter(line => line !== index).map(line => (line > index ? line - 1 : line));
                            setDiscountLines(shift);
                            setAmountDiscountLines(shift);
                          }}
                        >
                          <div class="i-tabler-trash size-4" />
                        </Button>
                      </div>

                      <div class="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-end gap-2">
                        <FormField label={t('invoicing.editor.item.quantity')}>
                          <DecimalField class="h-10" maxDecimals={3} value={item().quantityMillis / 1_000} onValueChange={value => updateItem(index, { quantityMillis: Math.round(value * 1_000) })} />
                        </FormField>
                        <span class="pb-2.5 text-sm text-muted-foreground">×</span>
                        <FormField label={t('invoicing.editor.item.price')}>
                          <div class="relative">
                            <DecimalField class="h-10 pr-11" maxDecimals={2} value={item().unitPriceMinor / 100} onValueChange={value => updateItem(index, { unitPriceMinor: Math.round(value * 100) })} />
                            <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{currency()}</span>
                          </div>
                        </FormField>
                        <span class="pb-2.5 text-sm text-muted-foreground">=</span>
                        <div class="text-sm">
                          <div class="mb-1.5 font-medium">{t('invoicing.editor.item.total')}</div>
                          <div class="flex h-10 items-center truncate tabular-nums">{formatMoney(getLineNetMinor(item()), currency())}</div>
                        </div>
                      </div>

                      <div class="flex items-center justify-between gap-4">
                        <div class="text-sm font-medium">{t('invoicing.editor.item.tax')}</div>
                        <SimpleSelect
                          aria-label={t('invoicing.editor.item.tax-rate')}
                          triggerClass="h-8 w-auto gap-2 rounded-full border-transparent bg-muted px-3 font-medium shadow-none"
                          value={String(item().taxRateBps)}
                          onChange={value => updateItem(index, { taxRateBps: Number(value) })}
                          options={taxRates().map(tax => ({ value: String(tax.rateBps), label: `${tax.name} · ${tax.rateBps / 100}%` }))}
                        />
                      </div>

                      <Show
                        when={item().discountRateBps > 0 || (item().discountMinor ?? 0) > 0 || discountLines().includes(index)}
                        fallback={(
                          <button type="button" class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground" onClick={() => setDiscountLines(current => [...current, index])}>
                            <div class="i-tabler-discount size-3.5" />
                            {t('invoicing.editor.item.discount.add')}
                          </button>
                        )}
                      >
                        <div class="flex items-center justify-between gap-4">
                          <div class="text-sm font-medium">{t('invoicing.editor.item.discount')}</div>
                          <div class="flex items-center gap-1.5">
                            <Show
                              when={isAmountDiscount(index)}
                              fallback={(
                                <TextField
                                  class="no-spinner h-8 w-24 text-right"
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  aria-label={t('invoicing.editor.item.discount')}
                                  value={item().discountRateBps / 100}
                                  onInput={event => updateItem(index, { discountRateBps: Math.min(10_000, Math.max(0, Math.round(Number(event.currentTarget.value) * 100))) })}
                                />
                              )}
                            >
                              <TextField
                                class="no-spinner h-8 w-24 text-right"
                                type="number"
                                min="0"
                                step="0.01"
                                aria-label={t('invoicing.editor.item.discount')}
                                value={(item().discountMinor ?? 0) / 100}
                                onInput={event => updateItem(index, { discountMinor: Math.max(0, Math.round(Number(event.currentTarget.value) * 100)) })}
                              />
                            </Show>
                            <div class="inline-flex h-8 items-center rounded-md bg-muted p-0.5" role="group" aria-label={t('invoicing.editor.item.discount.kind')}>
                              <button
                                type="button"
                                class={cn('h-7 rounded px-2 text-xs font-medium transition-colors', isAmountDiscount(index) ? 'text-muted-foreground hover:text-foreground' : 'bg-background text-foreground shadow-sm')}
                                aria-pressed={!isAmountDiscount(index)}
                                aria-label={t('invoicing.editor.item.discount.percent')}
                                onClick={() => isAmountDiscount(index) && setDiscountMode(index, 'percent')}
                              >
                                %
                              </button>
                              <button
                                type="button"
                                class={cn('h-7 rounded px-2 text-xs font-medium transition-colors', isAmountDiscount(index) ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                                aria-pressed={isAmountDiscount(index)}
                                aria-label={t('invoicing.editor.item.discount.amount')}
                                onClick={() => !isAmountDiscount(index) && setDiscountMode(index, 'amount')}
                              >
                                {currency()}
                              </button>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              class="size-7 text-muted-foreground"
                              aria-label={t('invoicing.editor.item.discount.remove')}
                              onClick={() => {
                                updateItem(index, { discountRateBps: 0, discountMinor: 0 });
                                setDiscountLines(current => current.filter(line => line !== index));
                                setAmountDiscountLines(current => current.filter(line => line !== index));
                              }}
                            >
                              <div class="i-tabler-x size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </Show>
                    </div>
                  </div>
                )}
              </Index>

            </div>
          </section>

          {/* Details */}
          <section>
            <SectionTitle>{t('invoicing.editor.details')}</SectionTitle>
            <div class="grid gap-4 sm:grid-cols-2">
              <FormField label={t('invoicing.editor.issue-date')}><TextField class="h-10" type="date" value={issueDate()} onInput={event => setIssueDate(event.currentTarget.value)} /></FormField>
              <Show when={!isProforma()}>
                <div class="text-sm">
                  <div class="mb-1.5 flex items-center gap-1.5">
                    <Switch class="flex items-center gap-2" checked={hasDueDate()} onChange={setHasDueDate}>
                      <SwitchControl><SwitchThumb /></SwitchControl>
                      <SwitchLabel class="font-medium">{t('invoicing.editor.due-date')}</SwitchLabel>
                    </Switch>
                    <Tooltip>
                      <TooltipTrigger
                        as="button"
                        type="button"
                        aria-label={t('invoicing.editor.due-date.hint')}
                        class="flex shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div class="i-tabler-info-circle size-4" />
                      </TooltipTrigger>
                      <TooltipContent class="max-w-64">{t('invoicing.editor.due-date.hint')}</TooltipContent>
                    </Tooltip>
                  </div>
                  <Show when={hasDueDate()}>
                    <TextField class="h-10" type="date" aria-label={t('invoicing.editor.due-date')} value={dueDate()} onInput={event => setDueDate(event.currentTarget.value)} />
                  </Show>
                </div>
              </Show>
            </div>

            {/* The rest of the details keep sensible defaults, so they stay folded until needed */}
            <div class="mt-5 border-y">
              <button
                type="button"
                class="flex w-full items-center gap-3 py-3 text-left"
                aria-expanded={isMoreDetailsOpen()}
                onClick={() => setIsMoreDetailsOpen(open => !open)}
              >
                <div class="min-w-0 flex-1">
                  <div class="text-sm font-medium">{t('invoicing.editor.more-details')}</div>
                  <Show when={!isMoreDetailsOpen()}>
                    <div class="truncate text-xs text-muted-foreground">{t(isProforma() ? 'invoicing.proformas.more-details.description' : 'invoicing.editor.more-details.description')}</div>
                  </Show>
                </div>
                <div class={cn('i-tabler-chevron-down size-4 shrink-0 text-muted-foreground transition-transform', isMoreDetailsOpen() && 'rotate-180')} />
              </button>
              <Show when={isMoreDetailsOpen()}>
                <div class="grid gap-4 pb-5 pt-1 sm:grid-cols-2">
                  <FormField label={t('due-dates.schedule.method')}>
                    <SimpleSelect
                      triggerClass="h-10"
                      value={paymentMethod() ?? ''}
                      onChange={value => setPaymentMethod(value === '' ? null : value as PaymentMethod)}
                      options={[{ value: '', label: t('due-dates.schedule.method.none') }, ...PAYMENT_METHODS.map(method => ({ value: method, label: t(PAYMENT_METHOD_LABEL_I18N_KEYS[method]) }))]}
                    />
                  </FormField>
                  <Show when={!isProforma()}>
                    <FormField label={t('invoicing.editor.series')}>
                      <SimpleSelect
                        triggerClass="h-10"
                        value={seriesId()}
                        onChange={(value) => {
                          setSeriesId(value);
                          setRequestedNumber(null);
                          setRestartNumbering(false);
                        }}
                        options={[
                          { value: '', label: t('invoicing.editor.series.default') },
                          ...(seriesQuery.data?.series ?? []).map(series => ({ value: series.id, label: `${series.name} · ${series.prefix}` })),
                        ]}
                      />
                    </FormField>
                  </Show>
                  <FormField label={t('invoicing.editor.sales-representative')}>
                    <SimpleSelect
                      triggerClass="h-10"
                      value={salesRepresentativeId()}
                      onChange={setSalesRepresentativeId}
                      options={[
                        { value: '', label: t('invoicing.editor.sales-representative.none') },
                        ...salesRepresentatives().map(person => ({ value: person.id, label: person.name })),
                      ]}
                    />
                  </FormField>
                  <FormField label={t('invoicing.common.pdf-style')}>
                    <SimpleSelect
                      triggerClass="h-10"
                      value={templateId()}
                      onChange={value => setTemplateId(value as InvoiceTemplateId)}
                      options={[
                        { value: 'minimal', label: t('invoicing.common.pdf-style.minimal') },
                        { value: 'classic', label: t('invoicing.common.pdf-style.classic') },
                      ]}
                    />
                  </FormField>
                  <FormField label={t('invoicing.editor.withholding')}>
                    <SimpleSelect
                      triggerClass="h-10"
                      value={String(effectiveWithholdingRateBps())}
                      onChange={value => setWithholdingRateBps(Number(value))}
                      options={[...new Set([...WITHHOLDING_RATES_BPS, effectiveWithholdingRateBps()])].toSorted((a, b) => a - b).map(rateBps => ({
                        value: String(rateBps),
                        label: rateBps === 0 ? t('invoicing.editor.withholding.none') : `${rateBps / 100} %`,
                      }))}
                    />
                  </FormField>
                  <div class="sm:col-span-2">
                    <SimpleCheckbox checked={equivalenceSurcharge()} onChange={setEquivalenceSurcharge} label={t('invoicing.editor.equivalence-surcharge')} />
                    <p class="mt-1 pl-6 text-xs text-muted-foreground">{t('invoicing.editor.equivalence-surcharge.description')}</p>
                  </div>
                  <FormField label={t('invoicing.editor.notes')} class="sm:col-span-2">
                    <TextArea value={notes()} placeholder={t('invoicing.editor.notes.placeholder')} onInput={event => setNotes(event.currentTarget.value)} />
                  </FormField>
                </div>
              </Show>
            </div>
          </section>
        </form>

        {/* Preview */}
        <aside class="mx-auto w-full min-w-0 max-w-[620px] lg:(sticky top-6 self-start max-w-[min(620px,calc((100dvh-10rem)*210/297))])">
          <div class="mb-4 hidden items-center justify-end gap-2 md:flex">
            <Button type="button" variant="ghost" size="sm" class="gap-1.5" disabled={!canSubmit()} title={canSubmit() ? undefined : t('invoicing.editor.preview.requirements')} isLoading={previewMutation.isPending} onClick={() => previewMutation.mutate()}>
              <div class="i-tabler-eye size-4" />
              {t('invoicing.editor.preview')}
            </Button>
            <Button type="button" size="sm" disabled={!canSubmit()} isLoading={mutation.isPending && !mutation.variables?.issue} onClick={startSave}>
              {saveLabel()}
            </Button>
            <Show when={!isProforma()}>
              <Button
                type="button"
                size="sm"
                disabled={!canIssue()}
                title={canIssue() ? undefined : t('invoicing.editor.issue-requirements')}
                isLoading={mutation.isPending && mutation.variables?.issue}
                onClick={() => mutation.mutate({ issue: true })}
              >
                {t('invoicing.editor.issue')}
              </Button>
            </Show>
          </div>
          <InvoicePreview
            number={invoiceNumber() ?? t('invoicing.status.draft')}
            issueDate={issueDate()}
            dueDate={!isProforma() && hasDueDate() ? dueDate() : null}
            isProforma={isProforma()}
            currency={currency()}
            items={items()}
            withholdingRateBps={effectiveWithholdingRateBps()}
            equivalenceSurcharge={equivalenceSurcharge()}
            notes={notes()}
            customer={selectedCustomer()}
            profile={profileQuery.data?.profile}
            branding={brandingQuery.data?.branding}
          />
        </aside>
      </div>

      <Dialog open={numberDialogOpen()} onOpenChange={setNumberDialogOpen}>
        <DialogContent class="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('invoicing.number.edit')}</DialogTitle>
            <DialogDescription>{t('invoicing.number.description')}</DialogDescription>
          </DialogHeader>
          <label class="space-y-2">
            <span class="text-sm font-medium">{t('invoicing.number.label')}</span>
            <div class="flex items-center gap-2">
              <span class="text-muted-foreground">{selectedSeries()?.prefix}</span>
              <input class="h-10 w-full rounded-md border bg-background px-3" inputmode="numeric" value={numberInput()} onInput={event => setNumberInput(event.currentTarget.value)} aria-invalid={!validNumber()} />
            </div>
          </label>
          <Show when={!validNumber()}><p class="text-sm text-destructive">{t('invoicing.number.invalid')}</p></Show>
          <p class="text-sm text-muted-foreground">{t('invoicing.number.hint')}</p>
          <div class="flex flex-col gap-2">
            <Button variant="outline" disabled={!validNumber()} onClick={() => applyNumber(false)}>{t('invoicing.number.only')}</Button>
            <Button disabled={!validNumber()} onClick={() => applyNumber(true)}>{t('invoicing.number.restart')}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={issuedInvoice() !== null}
        onOpenChange={(open) => {
          if (!open) {
            navigate(returnHref());
          }
        }}
      >
        <DialogContent class="max-w-md">
          <Show when={issuedInvoice()}>
            {invoice => (
              <>
                <DialogHeader>
                  <DialogTitle>{t('invoicing.editor.issued.title', { number: invoice().number ?? '' })}</DialogTitle>
                  <DialogDescription>{t('invoicing.editor.issued.description')}</DialogDescription>
                </DialogHeader>
                {/* Big choice tiles, one per way to finish: hard to hit the wrong one on a phone */}
                <div class="flex flex-col gap-2">
                  <IssuedChoice
                    icon={sendMutation.isPending ? 'i-tabler-loader-2 animate-spin' : 'i-tabler-send'}
                    primary
                    disabled={!selectedCustomer()?.email || sendMutation.isPending}
                    onClick={() => sendMutation.mutate(invoice().id)}
                  >
                    {selectedCustomer()?.email ? t('invoicing.editor.issued.send', { email: selectedCustomer()!.email! }) : t('invoicing.editor.issued.no-email')}
                  </IssuedChoice>
                  <IssuedChoice
                    icon="i-tabler-download"
                    onClick={async () => {
                      await downloadIssuedInvoice(invoice());
                      navigate(returnHref());
                    }}
                  >
                    {t('invoicing.editor.issued.download')}
                  </IssuedChoice>
                  <IssuedChoice icon="i-tabler-clock" onClick={() => navigate(returnHref())}>
                    {t('invoicing.editor.issued.done')}
                  </IssuedChoice>
                </div>
              </>
            )}
          </Show>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isProformaSaveOpen()}
        onOpenChange={(open) => {
          if (!finishProformaMutation.isPending) {
            setIsProformaSaveOpen(open);
          }
        }}
      >
        <DialogContent class="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('invoicing.proformas.save-dialog.title')}</DialogTitle>
            <DialogDescription>{t('invoicing.proformas.save-dialog.description')}</DialogDescription>
          </DialogHeader>
          <div class="flex flex-col gap-2">
            <IssuedChoice
              icon={finishProformaMutation.isPending && finishProformaMutation.variables === 'send' ? 'i-tabler-loader-2 animate-spin' : 'i-tabler-send'}
              primary
              disabled={!selectedCustomer()?.email || finishProformaMutation.isPending}
              onClick={() => finishProformaMutation.mutate('send')}
            >
              {selectedCustomer()?.email ? t('invoicing.proformas.save-dialog.send', { email: selectedCustomer()!.email! }) : t('invoicing.proformas.save-dialog.no-email')}
            </IssuedChoice>
            <IssuedChoice
              icon={finishProformaMutation.isPending && finishProformaMutation.variables === 'download' ? 'i-tabler-loader-2 animate-spin' : 'i-tabler-download'}
              disabled={finishProformaMutation.isPending}
              onClick={() => finishProformaMutation.mutate('download')}
            >
              {t('invoicing.proformas.save-dialog.download')}
            </IssuedChoice>
            <IssuedChoice
              icon={finishProformaMutation.isPending && finishProformaMutation.variables === 'save' ? 'i-tabler-loader-2 animate-spin' : 'i-tabler-device-floppy'}
              disabled={finishProformaMutation.isPending}
              onClick={() => finishProformaMutation.mutate('save')}
            >
              {t('invoicing.proformas.save-dialog.only-save')}
            </IssuedChoice>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isCustomerDialogOpen()} onOpenChange={setIsCustomerDialogOpen}>
        <DialogContent class="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('invoicing.editor.customer.dialog.title')}</DialogTitle>
            <DialogDescription>{t('invoicing.editor.customer.dialog.description')}</DialogDescription>
          </DialogHeader>
          <form
            class="grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (newCustomer().name.trim()) {
                createCustomerMutation.mutate();
              }
            }}
          >
            <ContactFormFields value={newCustomer()} onChange={setNewCustomer} autofocus />
            <SaveButton loading={createCustomerMutation.isPending} editing={false} onCancel={() => setIsCustomerDialogOpen(false)} />
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
