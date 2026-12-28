import type { Component } from 'solid-js';
import type { Connection } from '../connections.services';
import { useMutation, useQuery } from '@tanstack/solid-query';
import { For, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useConfirmModal } from '@/modules/shared/confirm';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { queryClient } from '@/modules/shared/query/query-client';
import { Button } from '@/modules/ui/components/button';
import { SettingsSection, SettingsSections } from '@/modules/ui/components/settings-section';
import { createToast } from '@/modules/ui/components/sonner';
import { ConnectAgentInstructions, CopyableText } from '../components/connect-agent.component';
import { deleteConnection, fetchConnections } from '../connections.services';

const ConnectionRow: Component<{ connection: Connection }> = (props) => {
  const { t, formatRelativeTime } = useI18n();
  const { confirm } = useConfirmModal();
  const { getErrorMessage } = useI18nApiErrors({ t });

  const deleteMutation = useMutation(() => ({
    mutationFn: deleteConnection,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['connections'] });
      createToast({ message: t('connections.remove.success'), type: 'success' });
    },
    onError: error => createToast({ message: getErrorMessage({ error }), type: 'error' }),
  }));

  const remove = async () => {
    const confirmed = await confirm({
      title: t('connections.remove.confirm.title', { name: props.connection.name }),
      message: t('connections.remove.confirm.message'),
      confirmButton: { text: t('connections.remove.confirm.cta'), variant: 'destructive' },
      cancelButton: { text: t('connections.remove.confirm.cancel') },
    });

    if (confirmed) {
      deleteMutation.mutate({ connectionId: props.connection.id });
    }
  };

  return (
    <li class="flex items-center gap-3 py-3 first:pt-0">
      <div class="i-tabler-plug-connected size-5 shrink-0 text-primary" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium">{props.connection.name}</p>
        <p class="text-xs text-muted-foreground">
          {t(props.connection.access === 'full' ? 'connections.access.full' : 'connections.access.read')}
          {' · '}
          {props.connection.lastUsedAt
            ? t('connections.last-used', { when: formatRelativeTime(new Date(props.connection.lastUsedAt)) })
            : t('connections.never-used')}
        </p>
      </div>
      <Button variant="ghost" size="sm" isLoading={deleteMutation.isPending} onClick={() => void remove()}>
        {t('connections.remove.cta')}
      </Button>
    </li>
  );
};

/** The apps connected to Paqui through its MCP server, and how to connect another one. */
export const ConnectionsPage: Component = () => {
  const { t } = useI18n();
  const query = useQuery(() => ({
    queryKey: ['connections'],
    queryFn: fetchConnections,
    // Connecting happens in the other app: the list is up to date when the user comes back
    refetchOnWindowFocus: true,
  }));

  return (
    <div class="page-narrow">
      <h1 class="text-2xl font-semibold mb-1">{t('connections.title')}</h1>
      <p class="text-muted-foreground mb-6">{t('connections.description')}</p>

      <SettingsSections>
        <Show when={query.data?.connections.length}>
          <SettingsSection title={t('connections.list.title')} description={t('connections.list.description')}>
            <ul class="divide-y">
              <For each={query.data?.connections}>
                {connection => <ConnectionRow connection={connection} />}
              </For>
            </ul>
          </SettingsSection>
        </Show>

        <SettingsSection title={t('connections.connect.title')} description={t('connections.connect.description')}>
          <ConnectAgentInstructions />
        </SettingsSection>

        <SettingsSection title={t('connections.ideas.title')} description={t('connections.ideas.description')}>
          <CopyableText text={t('connections.ideas.last-month')} />
          <CopyableText text={t('connections.ideas.unpaid')} />
          <CopyableText text={t('connections.ideas.invoice')} />
          <CopyableText text={t('connections.setup-prompt')} />
        </SettingsSection>
      </SettingsSections>
    </div>
  );
};
