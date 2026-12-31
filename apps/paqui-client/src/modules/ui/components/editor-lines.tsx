import type { ParentProps } from 'solid-js';
import { For } from 'solid-js';
import { cn } from '@/modules/shared/style/cn';

// The lines of a document (products, due dates) inside an EditorSection: a row under a header with the name of each
// column and, when that does not fit (a phone), two rows with the name over each field.

/** A field of a line. Under the header it reads as text, its box shows when it is pointed at or being edited */
export const LINE_FIELD_CLASS = 'h-10 px-2 text-ellipsis @[500px]:(border-transparent bg-transparent shadow-none hover:border-input focus:bg-field)';

export type LineColumn = { label: string; isNumber?: boolean };

export function LinesHeader(props: { columns: LineColumn[]; class: string }) {
  return (
    // Each field carries its own name, this one is for the eyes
    <div aria-hidden="true" class={cn('hidden gap-x-1 border-b pb-2 text-xs font-medium text-muted-foreground @[500px]:grid', props.class)}>
      <For each={props.columns}>
        {column => <span class={cn('truncate px-2', column.isNumber && 'text-right')}>{column.label}</span>}
      </For>
    </div>
  );
}

export function LineCell(props: ParentProps<{ label: string; class?: string; isNumber?: boolean }>) {
  return (
    <label class={cn('relative block min-w-0', props.class)}>
      <span class={cn('mb-1 block truncate text-xs text-muted-foreground @[500px]:sr-only', props.isNumber && 'text-right')}>{props.label}</span>
      {props.children}
    </label>
  );
}

/** What a line adds up to, in line with its fields */
export function LineTotal(props: { label: string; value: string; class?: string }) {
  return (
    <div class={cn('relative min-w-0 text-right', props.class)}>
      <span class="mb-1 block truncate text-xs text-muted-foreground @[500px]:sr-only">{props.label}</span>
      <div class="flex h-10 items-center justify-end whitespace-nowrap text-sm font-medium tabular-nums @[500px]:pr-2">{props.value}</div>
    </div>
  );
}

export function AddLineButton(props: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" class="flex items-center gap-1.5 py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:(outline-none text-foreground underline) disabled:(pointer-events-none opacity-50) @[500px]:px-2" disabled={props.disabled} onClick={() => props.onClick()}>
      <div class="i-tabler-plus size-4" />
      {props.label}
    </button>
  );
}
