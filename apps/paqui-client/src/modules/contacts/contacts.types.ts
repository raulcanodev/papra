import type { EntityCustomPropertiesInput } from '../custom-properties/custom-properties.types';
import type { PaymentMethod } from '../due-dates/due-dates.types';
import type { EntityIconColor } from '../ui/components/entity-icon.constants';

export type ContactKind = 'company' | 'person';

export type ContactRole = 'customer' | 'supplier' | 'sales_representative';

export type Contact = {
  id: string;
  organizationId: string;
  kind: ContactKind;
  name: string;
  email: string | null;
  phone: string | null;
  taxId: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  postalCode: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  /** IBAN or any other account number for transfers */
  bankAccount: string | null;
  currency: string;
  paymentTermsDays: number | null;
  /** Paid in several parts: the days of the due dates after the first one, so 30/60/90 is 30 above and [60, 90] here */
  laterPaymentTermsDays: number[];
  /** The days of the month it pays on, empty when any */
  paymentDays: number[];
  paymentMethod: PaymentMethod | null;
  notes: string | null;
  icon: string | null;
  iconColor: EntityIconColor | null;
  isCustomer: boolean;
  isSupplier: boolean;
  isSalesRepresentative: boolean;
  /** A retailer under the equivalence surcharge: its invoices carry the surcharge on top of the VAT */
  equivalenceSurcharge: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type OptionalContactField = 'icon' | 'iconColor' | 'equivalenceSurcharge' | 'laterPaymentTermsDays' | 'paymentDays' | 'paymentMethod';

// The look (icon and its color) and the payment conditions are optional: contacts created on the fly (from a purchase invoice...) keep the default one
export type ContactInput = Omit<Contact, 'id' | 'organizationId' | 'archivedAt' | 'createdAt' | 'updatedAt' | OptionalContactField> & Partial<Pick<Contact, OptionalContactField>>;

export type ContactInputWithCustomProperties = ContactInput & { customProperties?: EntityCustomPropertiesInput };
