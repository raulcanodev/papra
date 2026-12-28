import type { Component } from 'solid-js';
import { createSignal } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { Button } from '@/modules/ui/components/button';
import { UserSettingsDropdown } from '@/modules/users/components/user-settings.component';
import { useCurrentUser } from '@/modules/users/composables/useCurrentUser';
import { ChoiceCards } from './onboarding-fields';

export type SetupMode = 'agent' | 'guided';

/** The first question of the onboarding: let their own agent fill everything in, or go step by step. */
export const SetupChoice: Component<{ onChoose: (mode: SetupMode) => void }> = (props) => {
  const { t } = useI18n();
  const { user } = useCurrentUser();
  const [getMode, setMode] = createSignal<SetupMode>('agent');

  return (
    <div class="relative min-h-svh flex items-center justify-center bg-background px-4 py-16">
      <div class="absolute top-4 right-4">
        <UserSettingsDropdown userId={user.id} userName={user.name} userEmail={user.email} />
      </div>

      <div class="w-full max-w-lg">
        <img src="/logo.svg" alt="" width="48" height="48" class="size-12 [image-rendering:pixelated]" />
        <h1 class="mt-6 text-2xl font-semibold tracking-tight">{t('onboarding.choice.title')}</h1>
        <p class="mt-1.5 text-sm text-muted-foreground">{t('onboarding.choice.description')}</p>

        <div class="mt-8">
          <ChoiceCards
            value={getMode()}
            onChange={setMode}
            options={[
              { id: 'agent', icon: 'i-tabler-sparkles', title: t('onboarding.choice.agent.title'), description: t('onboarding.choice.agent.description') },
              { id: 'guided', icon: 'i-tabler-list-check', title: t('onboarding.choice.guided.title'), description: t('onboarding.choice.guided.description') },
            ]}
          />
        </div>

        <div class="mt-8 flex justify-end">
          <Button variant="primary" class="min-w-28" onClick={() => props.onChoose(getMode())}>{t('onboarding.actions.continue')}</Button>
        </div>
      </div>
    </div>
  );
};
