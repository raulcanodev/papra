import type { JSX, ParentComponent } from 'solid-js';
import { children, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { cn } from '@/modules/shared/style/cn';
import { Button } from './button';

// Everything here follows the width of the workspace, not of the screen: the menu and the assistant take part of it

/** What the bar repeats from the summary (save, issue) while the summary has no column of its own and is under the form */
export const EDITOR_STACKED_ONLY_CLASS = '@[760px]:hidden';

/** The fields of a section: one per row on a phone, two when they fit */
export const EDITOR_FIELDS_CLASS = 'grid gap-4 @[420px]:grid-cols-2';

/**
 * The page of an editor (an invoice, a purchase, a delivery note): the sections of the form and, on its right, a
 * summary that stays in sight with the total and the buttons. Without room for it, the summary goes under the form.
 */
export const EditorPage: ParentComponent<{
  bar: JSX.Element;
  /** Warnings and callouts, before the first section */
  notices?: JSX.Element;
  summary: JSX.Element;
  /** The buttons under the summary, always in sight */
  actions?: JSX.Element;
  /** The summary shows the paper: its column is wider */
  hasPaper?: boolean;
}> = (props) => {
  return (
    <div class="editor-page mx-auto w-full max-w-[88rem] px-4 pb-24 pt-6 sm:px-6 lg:(px-8 pb-10)">
      <div class="@container">
        {props.bar}
        <div class={cn('grid gap-8', props.hasPaper ? '@[760px]:grid-cols-[minmax(0,1fr)_19rem] @[1240px]:grid-cols-[minmax(0,1fr)_25rem]' : '@[760px]:grid-cols-[minmax(0,1fr)_18rem]')}>
          <div class="@container min-w-0">
            {/* The space goes with each notice: one that shows nothing leaves no gap */}
            <div class="flex flex-col [&>*]:mb-5">{props.notices}</div>
            <div class="flex flex-col divide-y">{props.children}</div>
          </div>

          <aside class="min-w-0 border-t pt-7 @[760px]:(border-l border-t-0 pl-8 pt-0)">
            {/* As tall as the screen at most: a long paper or list of due dates scrolls, the buttons do not */}
            <div class="flex flex-col gap-6 @[760px]:(sticky top-6 max-h-[calc(100dvh-7rem)])">
              <div class="min-h-0 @[760px]:(-mx-1 overflow-x-hidden overflow-y-auto px-1)">{props.summary}</div>
              <div class="flex shrink-0 flex-col gap-2 empty:hidden">{props.actions}</div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

/** A section of an editor: what it is about on the left, its fields on the right. On a narrow page the title goes on top. */
export const EditorSection: ParentComponent<{ title: JSX.Element; description?: JSX.Element; class?: string }> = (props) => {
  const description = children(() => props.description);

  return (
    <section class={cn('grid gap-x-6 gap-y-4 py-7 first:pt-0 last:pb-0 @[720px]:grid-cols-[8.5rem_minmax(0,1fr)]', props.class)}>
      <div class="min-w-0">
        <h2 class="text-[15px] font-semibold">{props.title}</h2>
        <Show when={description()}>
          <div class="mt-1 text-sm text-muted-foreground">{description()}</div>
        </Show>
      </div>
      <div class="@container min-w-0">{props.children}</div>
    </section>
  );
};

/** A section with what is rarely changed, folded until it is needed */
export const EditorFoldedSection: ParentComponent<{ title: string; description?: string; isOpen: boolean; onOpenChange: (isOpen: boolean) => void }> = (props) => {
  const { t } = useI18n();

  return (
    <EditorSection title={props.title} description={props.description}>
      <div class={cn('flex @[500px]:justify-end', props.isOpen && 'mb-4')}>
        <Button type="button" variant="ghost" size="sm" class="-ml-3 gap-1.5 @[500px]:ml-0" aria-expanded={props.isOpen} aria-label={`${props.isOpen ? t('layout.editor.hide') : t('layout.editor.show')}: ${props.title}`} onClick={() => props.onOpenChange(!props.isOpen)}>
          <div class={cn('i-tabler-chevron-down size-4 transition-transform', props.isOpen && 'rotate-180')} />
          {props.isOpen ? t('layout.editor.hide') : t('layout.editor.show')}
        </Button>
      </div>
      <Show when={props.isOpen}>{props.children}</Show>
    </EditorSection>
  );
};

/** The main figure of a summary, with a line under it */
export function EditorSummaryTotal(props: { label: string; value: string }) {
  return (
    <div>
      <div class="text-sm text-muted-foreground">{props.label}</div>
      <div class="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]">{props.value}</div>
    </div>
  );
}

export function EditorSummaryRow(props: { label: JSX.Element; value: string; isStrong?: boolean }) {
  return (
    <div class={cn('flex items-baseline justify-between gap-4 text-sm', props.isStrong && 'font-semibold')}>
      <span class={cn('min-w-0', !props.isStrong && 'text-muted-foreground')}>{props.label}</span>
      <span class="max-w-[75%] shrink-0 truncate tabular-nums" title={props.value}>{props.value}</span>
    </div>
  );
}
