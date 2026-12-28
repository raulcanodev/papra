import type { Component, ComponentProps } from 'solid-js';
import type { BillingStatus } from '../billing.services';
import type { TranslationKeys } from '@/modules/i18n/locales.types';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { Badge } from '@/modules/ui/components/badge';

const PRESENTATIONS: Record<BillingStatus, { labelKey: TranslationKeys; variant: ComponentProps<typeof Badge>['variant'] }> = {
  free: { labelKey: 'admin.billing.status.free', variant: 'secondary' },
  pending: { labelKey: 'admin.billing.status.pending', variant: 'warning' },
  active: { labelKey: 'admin.billing.status.active', variant: 'success' },
  past_due: { labelKey: 'admin.billing.status.past-due', variant: 'destructive' },
};

/** Whether an organization pays, for the admins. */
export const BillingStatusBadge: Component<{ status: BillingStatus }> = (props) => {
  const { t } = useI18n();

  return <Badge variant={PRESENTATIONS[props.status].variant}>{t(PRESENTATIONS[props.status].labelKey)}</Badge>;
};
