import type { JSX, ParentProps } from 'solid-js';
import { Dialog, DialogContent, DialogTitle } from './dialog';

/** A document as large as the screen allows, over the page. It closes on the X, on Escape and on a click outside. */
export function PaperDialog(props: ParentProps<{ open: boolean; onOpenChange: (open: boolean) => void; title: string; actions?: JSX.Element }>) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="flex max-h-[calc(100dvh-3rem)]! w-[calc(100%-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-xl p-0 md:w-[calc(100%-4rem)]">
        <div class="flex h-12 shrink-0 items-center gap-3 border-b pl-4 pr-12">
          <DialogTitle class="min-w-0 flex-1 truncate text-sm">{props.title}</DialogTitle>
          {props.actions}
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">{props.children}</div>
      </DialogContent>
    </Dialog>
  );
}
