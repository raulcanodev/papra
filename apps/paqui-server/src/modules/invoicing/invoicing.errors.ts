import { createErrorFactory } from '../shared/errors/errors';

export const createInvoicePaymentScheduleInvalidError = createErrorFactory({ code: 'invoicing.payment_schedule_invalid', message: 'Payment amounts must be positive and add up to the invoice payable amount', statusCode: 400 });

export const createFiscalProfileRequiredError = createErrorFactory({
  code: 'invoicing.fiscal_profile_required',
  message: 'Complete the fiscal profile before issuing an invoice',
  statusCode: 409,
});

export const createInvoiceNotFoundError = createErrorFactory({
  code: 'invoicing.invoice_not_found',
  message: 'Invoice not found',
  statusCode: 404,
});

export const createInvoiceNotEditableError = createErrorFactory({
  code: 'invoicing.invoice_not_editable',
  message: 'Only draft invoices can be edited',
  statusCode: 409,
});

export const createInvoiceNotImportedError = createErrorFactory({
  code: 'invoicing.invoice_not_imported',
  message: 'Only invoices imported from a document can be removed from the sales register',
  statusCode: 409,
});

export const createInvoiceDeliveryNotesUnavailableError = createErrorFactory({
  code: 'invoicing.delivery_notes_unavailable',
  message: 'A delivery note is not a pending one of this customer',
  statusCode: 409,
});

export const createInvoiceNotProformaError = createErrorFactory({
  code: 'invoicing.invoice_not_proforma',
  message: 'Only a proforma can be converted to an invoice',
  statusCode: 409,
});

export const createProformaAlreadyConvertedError = createErrorFactory({
  code: 'invoicing.proforma_already_converted',
  message: 'This proforma already has its invoice',
  statusCode: 409,
});

export const createInvoiceNotIssuableError = createErrorFactory({
  code: 'invoicing.invoice_not_issuable',
  message: 'This invoice cannot be issued',
  statusCode: 409,
});

export const createInvoiceNumberTakenError = createErrorFactory({
  code: 'invoicing.invoice_number_taken',
  message: 'Another invoice already has this number',
  statusCode: 409,
});

export const createInvoiceDocumentAlreadyRegisteredError = createErrorFactory({
  code: 'invoicing.document_already_registered',
  message: 'This document is already registered as an invoice or a purchase',
  statusCode: 409,
});

export const createInvoiceEmailRequiredError = createErrorFactory({
  code: 'invoicing.customer_email_required',
  message: 'The customer needs an email address before sending the invoice',
  statusCode: 409,
});

export const createVerifactuConfigurationIncompleteError = createErrorFactory({
  code: 'verifactu.configuration_incomplete',
  message: 'VERI*FACTU production activation requires a tax ID, configured certificate, passed AEAT validation and accepted responsible declaration',
  statusCode: 409,
});

export const createVerifactuModeLockedError = createErrorFactory({
  code: 'verifactu.mode_locked',
  message: 'VERI*FACTU production mode cannot be disabled before the end of the calendar year',
  statusCode: 409,
});

export const createInvoiceDownloadLinkInvalidError = createErrorFactory({
  code: 'invoicing.download_link_invalid',
  message: 'This download link is not valid or has expired',
  statusCode: 410,
});
