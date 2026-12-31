import type { EntityCustomProperty } from '@/modules/custom-properties/custom-properties.types';
import type { InvoicingProduct } from '@/modules/invoicing/invoicing.types';
import { A, useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { useQuery } from '@tanstack/solid-query';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { rawPropertyValueAsOption, rawPropertyValueAsOptionArray, rawPropertyValueAsRelatedDocumentArray, rawPropertyValueAsUserArray } from '@/modules/custom-properties/custom-properties.models';
import { ContactDeliveryNotes } from '@/modules/delivery-notes/components/contact-delivery-notes';
import { getPaymentMethodLabel } from '@/modules/due-dates/payment-methods';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { CatalogCell, CatalogRow, CatalogTable } from '@/modules/invoicing/components/catalog-page';
import { InvoiceRowActions, useOpenInvoice } from '@/modules/invoicing/components/invoice-row-actions';
import { InvoiceStatusBadge } from '@/modules/invoicing/components/invoice-status-badge';
import { getProductsQueryKey, ProductForm } from '@/modules/invoicing/components/product-form';
import { ProductsTable } from '@/modules/invoicing/components/products-table';
import { ContactProformas } from '@/modules/invoicing/components/proformas-table';
import { getInvoicePayableMinor } from '@/modules/invoicing/invoicing.models';
import { deleteProduct, fetchInvoices, fetchProducts } from '@/modules/invoicing/invoicing.services';
import { ContactPriceListField, getContactPricesQueryKey } from '@/modules/pricing/components/contact-price-list-field';
import { PriceListShareMenu } from '@/modules/pricing/components/price-list-share-menu';
import { fetchContactPrices } from '@/modules/pricing/pricing.services';
import { ProductScannerDialog } from '@/modules/product-scanner/components/product-scanner-dialog';
import { AddPurchaseDialog } from '@/modules/purchases/components/add-purchase-dialog';
import { PurchaseRowActions } from '@/modules/purchases/components/purchase-row-actions';
import { PURCHASE_STATUS_BADGE_CLASSES, PURCHASE_STATUS_LABEL_I18N_KEYS } from '@/modules/purchases/purchases.constants';
import { fetchPurchaseInvoices, getPurchaseInvoicesQueryKey } from '@/modules/purchases/purchases.services';
import { usePurchaseUpload } from '@/modules/purchases/use-purchase-upload';
import { queryClient } from '@/modules/shared/query/query-client';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/modules/ui/components/dialog';
import { EntityIcon } from '@/modules/ui/components/entity-icon';
import { PageSection, PageSections } from '@/modules/ui/components/page-section';
import { RowActions } from '@/modules/ui/components/row-actions';
import { createToast } from '@/modules/ui/components/sonner';
import { Tabs, TabsContent, TabsIndicator, TabsList, TabsTrigger } from '@/modules/ui/components/tabs';
import { getOrganizationRouteChildHref, getOrganizationRouteHref } from '@/modules/ui/navigation/organization-navigation';
import { useLinkWithReturn, useReturnHref } from '@/modules/ui/navigation/return-to';
import { ContactEditor } from '../components/contact-editor';
import { describePaymentTerms, hasPaymentTerms } from '../contact-payment-terms';
import { CONTACT_ROLE_BADGE_CLASSES, CONTACT_ROLE_LABEL_I18N_KEYS, CONTACT_ROLE_PAGE_I18N_KEYS, CONTACT_ROLE_ROUTE_IDS, getContactFallbackIcon, getContactRoles } from '../contacts.constants';
import { fetchContact, fetchContacts, getContactsQueryKey } from '../contacts.services';
import { useDeleteContact } from '../use-delete-contact';

// A contact detail that copies itself to the clipboard on click; the icon shows on hover
function CopyableValue(props: { value: string }) {
  const { t } = useI18n();
  const [getIsJustCopied, setIsJustCopied] = createSignal(false);

  const copyValue = async () => {
    try {
      await navigator.clipboard.writeText(props.value);
    } catch {
      createToast({ message: t('contacts.detail.copy-error'), type: 'error' });
      return;
    }

    setIsJustCopied(true);
    setTimeout(() => setIsJustCopied(false), 2000);
    createToast({ message: t('contacts.detail.copied'), type: 'success' });
  };

  return (
    <button type="button" class="group flex max-w-full items-center gap-1.5 text-left" onClick={() => void copyValue()} title={t('contacts.detail.copy')}>
      <span class="truncate">{props.value}</span>
      <div class={cn('size-3.5 shrink-0 text-muted-foreground transition-opacity', getIsJustCopied() ? 'i-tabler-check opacity-100' : 'i-tabler-copy opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')} />
    </button>
  );
}

const CONTACT_TABS = ['invoices', 'proformas', 'delivery-notes', 'products', 'price-lists'] as const;

/** One contact with its details, invoices, products and price list. */
export function ContactPage() {
  const { t, getLocale } = useI18n();
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // The open tab lives in the URL so a link (or going back) lands on it
  const activeTab = () => CONTACT_TABS.find(tab => tab === searchParams.tab) ?? 'invoices';
  const { deleteContact } = useDeleteContact();
  const linkWithReturn = useLinkWithReturn();
  const [contactFormOpen, setContactFormOpen] = createSignal(false);
  const [productFormOpen, setProductFormOpen] = createSignal(false);
  const [scannerOpen, setScannerOpen] = createSignal(false);
  const [editingProduct, setEditingProduct] = createSignal<InvoicingProduct | null>(null);

  const contactsQuery = useQuery(() => ({ queryKey: getContactsQueryKey({ organizationId: params.organizationId }), queryFn: () => fetchContacts({ organizationId: params.organizationId }) }));
  const productsQuery = useQuery(() => ({ queryKey: [...getProductsQueryKey({ organizationId: params.organizationId }), { contactId: params.contactId }], queryFn: () => fetchProducts({ organizationId: params.organizationId, contactId: params.contactId }) }));
  const catalogProductsQuery = useQuery(() => ({ queryKey: [...getProductsQueryKey({ organizationId: params.organizationId }), { scope: 'all' }], queryFn: () => fetchProducts({ organizationId: params.organizationId }) }));
  const invoicesQuery = useQuery(() => ({ queryKey: ['invoicing', params.organizationId, 'invoices'], queryFn: () => fetchInvoices({ organizationId: params.organizationId }) }));
  const pricesQuery = useQuery(() => ({ queryKey: getContactPricesQueryKey({ organizationId: params.organizationId, contactId: params.contactId }), queryFn: () => fetchContactPrices({ organizationId: params.organizationId, contactId: params.contactId }) }));

  const contact = createMemo(() => contactsQuery.data?.contacts.find(candidate => candidate.id === params.contactId));
  // Under the contacts key: saving the contact refreshes its custom fields too
  const contactDetailQuery = useQuery(() => ({ queryKey: [...getContactsQueryKey({ organizationId: params.organizationId }), params.contactId, 'detail'], queryFn: () => fetchContact({ organizationId: params.organizationId, contactId: params.contactId }) }));
  // The custom fields of its roles that have a value, after the built-in details
  const customPropertyDetails = createMemo(() => (contactDetailQuery.data?.customProperties ?? []).flatMap((property) => {
    const value = formatCustomPropertyValue(property);
    return value === null ? [] : [{ label: property.name, value, isCopyable: property.type === 'text' || property.type === 'number' }];
  }));
  const contactInvoices = createMemo(() => (invoicesQuery.data?.invoices ?? []).filter(invoice => invoice.customerId === params.contactId));
  const purchasesQuery = useQuery(() => ({ queryKey: getPurchaseInvoicesQueryKey({ organizationId: params.organizationId }), queryFn: () => fetchPurchaseInvoices({ organizationId: params.organizationId }), enabled: contact()?.isSupplier === true }));
  const contactPurchases = createMemo(() => (purchasesQuery.data?.purchaseInvoices ?? []).filter(purchaseInvoice => purchaseInvoice.supplierId === params.contactId));
  const purchaseUpload = usePurchaseUpload({ organizationId: () => params.organizationId, supplierId: () => params.contactId });
  const [addPurchaseOpen, setAddPurchaseOpen] = createSignal(false);
  const catalogProductsById = createMemo(() => new Map((catalogProductsQuery.data?.products ?? []).map(product => [product.id, product])));
  const priceRows = createMemo(() => (pricesQuery.data?.prices ?? []).flatMap((price) => {
    const product = catalogProductsById().get(price.productId);
    return product ? [{ product, priceMinor: price.priceMinor }] : [];
  }));
  const role = () => getContactRoles({ contact: contact() ?? { isCustomer: true, isSupplier: false, isSalesRepresentative: false } })[0] ?? 'customer';
  const { returnHref: backHref } = useReturnHref(() => getOrganizationRouteHref({ organizationId: params.organizationId, routeId: CONTACT_ROLE_ROUTE_IDS[role()] }));
  // A new invoice opened from here starts with this customer chosen
  const newInvoiceHref = () => linkWithReturn(`${getOrganizationRouteChildHref({ organizationId: params.organizationId, routeId: 'invoices', childPath: 'new' })}?customerId=${encodeURIComponent(params.contactId)}`);
  const purchaseEditHref = (purchaseInvoiceId: string) => linkWithReturn(getOrganizationRouteChildHref({ organizationId: params.organizationId, routeId: 'purchases', childPath: `${purchaseInvoiceId}/edit` }));
  // A draft opens in the editor, an issued invoice as its PDF; both come back to this tab
  const { canOpen: canOpenInvoice, openInvoice } = useOpenInvoice({ organizationId: () => params.organizationId });
  const money = ({ amountMinor, currency }: { amountMinor: number; currency: string }) => new Intl.NumberFormat(getLocale(), { style: 'currency', currency }).format(amountMinor / 100);

  function formatCustomPropertyValue(property: EntityCustomProperty) {
    const { type, value } = property;

    if (value === null || value === undefined || value === '') {
      return null;
    }

    switch (type) {
      case 'boolean': return t(value === true ? 'custom-properties.entity-fields.boolean.yes' : 'custom-properties.entity-fields.boolean.no');
      // Stored as UTC midnight: shown in UTC so it never moves to the day before
      case 'date': return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(String(value)));
      case 'number': return new Intl.NumberFormat(getLocale()).format(Number(value));
      case 'select': return rawPropertyValueAsOption(value)?.name ?? null;
      case 'multi_select': return rawPropertyValueAsOptionArray(value).map(option => option.name).join(', ') || null;
      case 'user_relation': return rawPropertyValueAsUserArray(value).map(user => user.name ?? user.email).join(', ') || null;
      case 'document_relation': return rawPropertyValueAsRelatedDocumentArray(value).map(document => document.name).join(', ') || null;
      default: return typeof value === 'string' ? value : null;
    }
  }

  const openProductForm = (product: InvoicingProduct | null) => {
    setEditingProduct(product);
    setProductFormOpen(true);
  };

  const removeProduct = async (product: InvoicingProduct) => {
    try {
      await deleteProduct({ organizationId: params.organizationId, productId: product.id });
      await queryClient.invalidateQueries({ queryKey: getProductsQueryKey({ organizationId: params.organizationId }) });
      createToast({ type: 'success', message: t('invoicing.products.toast.deleted') });
    } catch {
      createToast({ type: 'error', message: t('invoicing.products.toast.delete-error') });
    }
  };

  return (
    <main class="page">
      <A href={backHref()} class="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <div class="i-tabler-arrow-left size-4" />
        {t(`contacts.roles.${CONTACT_ROLE_ROUTE_IDS[role()] === 'salesRepresentatives' ? 'sales_representatives' : CONTACT_ROLE_ROUTE_IDS[role()]}` as 'contacts.roles.customers')}
      </A>

      <Show when={contact()} fallback={<Show when={!contactsQuery.isLoading}><div class="rounded-xl border border-dashed py-14 text-center text-sm text-muted-foreground">{t('contacts.not-found')}</div></Show>}>
        {getContact => (
          <>
            <div class="page-header">
              <div class="flex min-w-0 items-center gap-3">
                <EntityIcon icon={getContact().icon} color={getContact().iconColor} fallback={getContactFallbackIcon({ contact: getContact() })} />
                <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h1 class="page-title min-w-0 truncate">{getContact().name}</h1>
                  <div class="flex flex-wrap gap-1.5">
                    <For each={getContactRoles({ contact: getContact() })}>
                      {contactRole => <span class={cn('rounded-full px-2.5 py-0.5 text-sm font-medium', CONTACT_ROLE_BADGE_CLASSES[contactRole])}>{t(CONTACT_ROLE_LABEL_I18N_KEYS[contactRole])}</span>}
                    </For>
                  </div>
                </div>
              </div>
              <RowActions
                itemName={getContact().name}
                onEdit={() => setContactFormOpen(true)}
                onDelete={async () => (await deleteContact(getContact())) && navigate(backHref())}
                deleteMessage={t('contacts.delete-message')}
              />
            </div>

            <dl class="mb-8 grid gap-x-6 gap-y-4 border-y py-5 text-sm grid-cols-2 sm:grid-cols-3">
              <For each={[
                { label: t('invoicing.common.tax-id'), value: getContact().taxId },
                { label: 'Email', value: getContact().email },
                { label: t('contacts.detail.phone'), value: getContact().phone },
                { label: t('contacts.table.location'), value: [getContact().addressLine1, getContact().postalCode, getContact().city, getContact().country].filter(Boolean).join(', ') },
                { label: t('contacts.form.bank-account'), value: getContact().bankAccount },
                // Payment terms are optional: without them the line is not shown
                ...(hasPaymentTerms(getContact()) ? [{ label: t('contacts.detail.payment-terms'), value: describePaymentTerms({ contact: getContact(), t, locale: getLocale() }), isCopyable: false }] : []),
                ...(getContact().paymentMethod ? [{ label: t('due-dates.schedule.method'), value: getPaymentMethodLabel({ method: getContact().paymentMethod!, t }), isCopyable: false }] : []),
                { label: t('contacts.detail.notes'), value: getContact().notes },
                ...customPropertyDetails(),
              ] as Array<{ label: string; value: string | null; isCopyable?: boolean }>}
              >
                {item => (
                  <div class="min-w-0">
                    <dt class="text-xs text-muted-foreground">{item.label}</dt>
                    <Show when={item.value && item.isCopyable !== false} fallback={<dd class="mt-0.5 truncate">{item.value || '—'}</dd>}>
                      <dd class="mt-0.5 min-w-0">
                        <CopyableValue value={item.value!} />
                      </dd>
                    </Show>
                  </div>
                )}
              </For>
            </dl>

            <Tabs value={activeTab()} onChange={tab => setSearchParams({ tab: tab === 'invoices' ? undefined : tab }, { replace: true })}>
              <TabsList class="mb-4 h-11 w-full overflow-x-auto p-1 sm:w-fit">
                <TabsTrigger value="invoices" class="h-9 gap-2 px-3 sm:px-4">
                  <div class="i-tabler-receipt size-4 max-sm:hidden" />
                  {t('contacts.detail.tabs.invoices')}
                </TabsTrigger>
                {/* Handed with the goods: only customers get delivery notes */}
                <Show when={getContact().isCustomer}>
                  <TabsTrigger value="proformas" class="h-9 gap-2 px-3 sm:px-4">
                    <div class="i-tabler-file-description size-4 max-sm:hidden" />
                    {t('contacts.detail.tabs.proformas')}
                  </TabsTrigger>
                  <TabsTrigger value="delivery-notes" class="h-9 gap-2 px-3 sm:px-4">
                    <div class="i-tabler-truck-delivery size-4 max-sm:hidden" />
                    {t('contacts.detail.tabs.delivery-notes')}
                  </TabsTrigger>
                </Show>
                <TabsTrigger value="products" class="h-9 gap-2 px-3 sm:px-4">
                  <div class="i-tabler-package size-4 max-sm:hidden" />
                  {t('contacts.detail.tabs.products')}
                </TabsTrigger>
                <TabsTrigger value="price-lists" class="h-9 gap-2 px-3 sm:px-4">
                  <div class="i-tabler-tags size-4 max-sm:hidden" />
                  {t('contacts.detail.tabs.price-lists')}
                </TabsTrigger>
                <TabsIndicator />
              </TabsList>

              <TabsContent value="invoices" class="mt-0">
                <PageSections>
                  {/* Customers get the invoices issued to them, suppliers the purchases received from them */}
                  <Show when={getContact().isCustomer || !getContact().isSupplier}>
                    <PageSection>
                      <div class="mb-3 flex items-center justify-between gap-3">
                        <p class="text-sm text-muted-foreground">{t('contacts.detail.invoices.customer', { name: getContact().name })}</p>
                        <Show when={getContact().isCustomer}>
                          <Button as={A} size="sm" class="shrink-0 gap-1.5" href={newInvoiceHref()}>
                            <div class="i-tabler-plus size-4" />
                            {t('contacts.detail.invoices.new')}
                          </Button>
                        </Show>
                      </div>
                      <Show when={contactInvoices().length > 0} fallback={<Show when={!invoicesQuery.isLoading}><div class="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">{t('contacts.detail.invoices.empty')}</div></Show>}>
                        <CatalogTable headers={[{ label: t('invoicing.invoices.table.invoice') }, { label: t('invoicing.invoices.table.issue-date') }, { label: t('invoicing.invoices.table.status') }, { label: t('invoicing.invoices.table.total'), class: 'text-right' }, { label: '', class: 'w-14' }]}>
                          <For each={contactInvoices()}>
                            {invoice => (
                              <CatalogRow onClick={canOpenInvoice(invoice) ? () => openInvoice(invoice) : undefined}>
                                <CatalogCell class="font-medium">{invoice.number ?? t('invoicing.status.draft')}</CatalogCell>
                                <CatalogCell class="text-muted-foreground">{invoice.issueDate.toLocaleDateString(getLocale())}</CatalogCell>
                                <CatalogCell><InvoiceStatusBadge status={invoice.status} /></CatalogCell>
                                <CatalogCell class="text-right font-medium tabular-nums">{money({ amountMinor: getInvoicePayableMinor(invoice), currency: invoice.currency })}</CatalogCell>
                                <CatalogCell><InvoiceRowActions organizationId={params.organizationId} invoice={invoice} /></CatalogCell>
                              </CatalogRow>
                            )}
                          </For>
                        </CatalogTable>
                      </Show>
                    </PageSection>
                  </Show>

                  <Show when={getContact().isSupplier}>
                    <PageSection>
                      <div class="mb-3 flex items-center justify-between gap-3">
                        <p class="text-sm text-muted-foreground">{t('contacts.detail.invoices.supplier', { name: getContact().name })}</p>
                        <Button size="sm" class="shrink-0 gap-1.5" isLoading={purchaseUpload.isBusy()} onClick={() => setAddPurchaseOpen(true)}>
                          <div class="i-tabler-upload size-4" />
                          {t('contacts.detail.invoices.upload-purchase')}
                        </Button>
                      </div>
                      <Show when={contactPurchases().length > 0} fallback={<Show when={!purchasesQuery.isLoading}><div class="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">{t('contacts.detail.invoices.purchases-empty')}</div></Show>}>
                        <CatalogTable headers={[{ label: t('purchases.table.number') }, { label: t('purchases.table.date') }, { label: t('purchases.table.status') }, { label: t('purchases.table.total'), class: 'text-right' }, { label: '', class: 'w-14' }]}>
                          <For each={contactPurchases()}>
                            {purchaseInvoice => (
                              <CatalogRow onClick={() => navigate(purchaseEditHref(purchaseInvoice.id))}>
                                <CatalogCell class="font-medium">{purchaseInvoice.number}</CatalogCell>
                                <CatalogCell class="text-muted-foreground">{purchaseInvoice.issueDate.toLocaleDateString(getLocale())}</CatalogCell>
                                <CatalogCell><span class={cn('rounded-full px-2 py-0.5 text-xs font-medium', PURCHASE_STATUS_BADGE_CLASSES[purchaseInvoice.status])}>{t(PURCHASE_STATUS_LABEL_I18N_KEYS[purchaseInvoice.status])}</span></CatalogCell>
                                <CatalogCell class="text-right font-medium tabular-nums">{money({ amountMinor: getInvoicePayableMinor(purchaseInvoice), currency: purchaseInvoice.currency })}</CatalogCell>
                                <CatalogCell><PurchaseRowActions organizationId={params.organizationId} purchaseInvoice={purchaseInvoice} /></CatalogCell>
                              </CatalogRow>
                            )}
                          </For>
                        </CatalogTable>
                      </Show>
                      <AddPurchaseDialog open={addPurchaseOpen()} onOpenChange={setAddPurchaseOpen} onUpload={purchaseUpload.openFilePicker} onPhoto={purchaseUpload.openPhoto} manualHref={purchaseUpload.manualHref()} />
                      {purchaseUpload.elements}
                    </PageSection>
                  </Show>
                </PageSections>
              </TabsContent>

              <TabsContent value="proformas" class="mt-0">
                <ContactProformas organizationId={params.organizationId} contactId={getContact().id} />
              </TabsContent>

              <TabsContent value="delivery-notes" class="mt-0">
                <ContactDeliveryNotes organizationId={params.organizationId} contactId={getContact().id} />
              </TabsContent>

              <TabsContent value="products" class="mt-0">
                <div class="mb-3 flex items-center justify-between gap-3">
                  <p class="text-sm text-muted-foreground">{t(getContact().isSupplier ? 'contacts.detail.products.supplier' : 'contacts.detail.products.customer', { name: getContact().name })}</p>
                  <div class="flex shrink-0 gap-2">
                    <Button size="sm" variant="outline" class="gap-1.5" onClick={() => setScannerOpen(true)} aria-label={t('contacts.detail.products.scan')}>
                      <div class="i-tabler-scan size-4" />
                      <span class="hidden sm:inline">{t('contacts.detail.products.scan')}</span>
                    </Button>
                    <Button size="sm" class="gap-1.5" onClick={() => openProductForm(null)}>
                      <div class="i-tabler-plus size-4" />
                      {t('invoicing.products.new')}
                    </Button>
                  </div>
                </div>

                <Show when={(productsQuery.data?.products.length ?? 0) > 0} fallback={<Show when={!productsQuery.isLoading}><div class="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">{t('contacts.detail.products.empty')}</div></Show>}>
                  <ProductsTable products={productsQuery.data?.products ?? []} showOwner={false} onEdit={openProductForm} onDelete={removeProduct} />
                </Show>
              </TabsContent>

              <TabsContent value="price-lists" class="mt-0">
                <Show when={getContact().isCustomer || getContact().isSupplier} fallback={<div class="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">{t('contacts.detail.price-list.unavailable')}</div>}>
                  <div class="mb-4 grid gap-2 sm:grid-cols-[1fr_18rem_auto] sm:items-center">
                    <div>
                      <div class="font-medium">{t('contacts.detail.price-list.title')}</div>
                      <div class="text-sm text-muted-foreground">{t('contacts.detail.price-list.description')}</div>
                    </div>
                    <ContactPriceListField organizationId={params.organizationId} contactId={getContact().id} />
                    <PriceListShareMenu organizationId={params.organizationId} priceList={pricesQuery.data?.priceList ?? undefined} disabled={priceRows().length === 0} />
                  </div>
                  <Show when={priceRows().length > 0} fallback={<Show when={!pricesQuery.isLoading}><div class="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">{t('contacts.detail.price-list.empty')}</div></Show>}>
                    <CatalogTable headers={[{ label: t('invoicing.products.table.product') }, { label: t('invoicing.products.form.unit') }, { label: t('invoicing.products.form.price'), class: 'text-right' }]}>
                      <For each={priceRows()}>
                        {row => (
                          <CatalogRow>
                            <CatalogCell class="font-medium">{row.product.name}</CatalogCell>
                            <CatalogCell class="text-muted-foreground">{row.product.unit}</CatalogCell>
                            <CatalogCell class="text-right font-medium tabular-nums">{money({ amountMinor: row.priceMinor, currency: row.product.currency })}</CatalogCell>
                          </CatalogRow>
                        )}
                      </For>
                    </CatalogTable>
                  </Show>
                </Show>
              </TabsContent>
            </Tabs>

            <Dialog open={productFormOpen()} onOpenChange={setProductFormOpen}>
              <DialogContent class="max-w-xl">
                <DialogHeader><DialogTitle>{editingProduct() === null ? t('invoicing.products.new') : t('invoicing.products.edit')}</DialogTitle></DialogHeader>
                <ProductForm organizationId={params.organizationId} product={editingProduct()} lockedContactId={getContact().id} onDone={() => setProductFormOpen(false)} />
              </DialogContent>
            </Dialog>

            <ProductScannerDialog organizationId={params.organizationId} contactId={getContact().id} contactName={getContact().name} open={scannerOpen()} onOpenChange={setScannerOpen} />

            <Dialog open={contactFormOpen()} onOpenChange={setContactFormOpen}>
              <DialogContent class="max-w-xl">
                <DialogHeader><DialogTitle>{t(CONTACT_ROLE_PAGE_I18N_KEYS[role()].edit)}</DialogTitle></DialogHeader>
                <ContactEditor organizationId={params.organizationId} role={role()} contact={getContact()} contacts={contactsQuery.data?.contacts ?? []} onDone={() => setContactFormOpen(false)} />
              </DialogContent>
            </Dialog>
          </>
        )}
      </Show>
    </main>
  );
}
