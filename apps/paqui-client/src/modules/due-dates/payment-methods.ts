import type { KnownPaymentMethod, PaymentMethod } from './due-dates.types';
import type { useI18n } from '@/modules/i18n/i18n.provider';
import { PAYMENT_METHOD_LABEL_I18N_KEYS } from './due-dates.constants';

export function isKnownPaymentMethod(method: PaymentMethod): method is KnownPaymentMethod {
  return Object.hasOwn(PAYMENT_METHOD_LABEL_I18N_KEYS, method);
}

/** The name of a known way to pay, or the words of the user as they typed them */
export function getPaymentMethodLabel({ method, t }: { method: PaymentMethod; t: ReturnType<typeof useI18n>['t'] }) {
  return isKnownPaymentMethod(method) ? t(PAYMENT_METHOD_LABEL_I18N_KEYS[method]) : method;
}
