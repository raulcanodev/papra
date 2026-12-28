import type { Component } from 'solid-js';
import type { TranslationKeys } from '@/modules/i18n/locales.types';
import { createSignal, For, Show } from 'solid-js';
import { buildTimeConfig } from '@/modules/config/config';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { CopyButton } from '@/modules/shared/utils/copy';
import { Button } from '@/modules/ui/components/button';
import { Tabs, TabsIndicator, TabsList, TabsTrigger } from '@/modules/ui/components/tabs';

type AgentId = 'chatgpt' | 'claude' | 'other';

const AGENTS: { id: AgentId; labelKey: TranslationKeys; href?: string; stepKeys: TranslationKeys[] }[] = [
  { id: 'chatgpt', labelKey: 'connections.agent.chatgpt', href: 'https://chatgpt.com/plugins', stepKeys: ['connections.chatgpt.step-1', 'connections.chatgpt.step-2', 'connections.chatgpt.step-3'] },
  { id: 'claude', labelKey: 'connections.agent.claude', href: 'https://claude.ai/settings/connectors', stepKeys: ['connections.claude.step-1', 'connections.claude.step-2', 'connections.claude.step-3'] },
  { id: 'other', labelKey: 'connections.agent.other', stepKeys: ['connections.other.step-1', 'connections.other.step-2'] },
];

export const getMcpUrl = () => `${buildTimeConfig.baseApiUrl.replace(/\/+$/, '')}/mcp`;

/** A value to take to another app, with its copy button. */
export const CopyableText: Component<{ text: string; isCode?: boolean }> = (props) => {
  const { t } = useI18n();

  return (
    <div class="flex items-start gap-2 rounded-lg bg-muted py-1.5 pl-3 pr-1.5">
      <p class="min-w-0 flex-1 self-center py-1 text-sm [overflow-wrap:anywhere]" classList={{ 'font-mono text-xs!': props.isCode }}>{props.text}</p>
      <CopyButton type="button" variant="ghost" size="sm" class="shrink-0" text={props.text} label={t('connections.copy')} copiedLabel={t('connections.copied')} />
    </div>
  );
};

/** How to connect Paqui to the agent of the user: the address and where it goes in each app. */
export const ConnectAgentInstructions: Component = () => {
  const { t } = useI18n();
  const [getAgentId, setAgentId] = createSignal<AgentId>('chatgpt');
  const agent = () => AGENTS.find(({ id }) => id === getAgentId())!;

  return (
    <div class="grid gap-4">
      <Tabs value={getAgentId()} onChange={value => setAgentId(value as AgentId)}>
        <TabsList>
          <For each={AGENTS}>
            {item => <TabsTrigger value={item.id}>{t(item.labelKey)}</TabsTrigger>}
          </For>
          <TabsIndicator />
        </TabsList>
      </Tabs>

      <CopyableText text={getMcpUrl()} isCode />

      <ol class="grid gap-2 text-sm">
        <For each={agent().stepKeys}>
          {(stepKey, index) => (
            <li class="flex gap-2.5">
              <span class="w-4 shrink-0 text-right tabular-nums text-muted-foreground">{index() + 1}</span>
              <span>{t(stepKey)}</span>
            </li>
          )}
        </For>
      </ol>

      <Show when={agent().href}>
        {href => (
          <Button as="a" href={href()} target="_blank" rel="noopener noreferrer" variant="outline" class="w-fit">
            {t('connections.open', { app: t(agent().labelKey) })}
            <div class="i-tabler-external-link ml-2 size-4" />
          </Button>
        )}
      </Show>
    </div>
  );
};
