import { cn } from '@/modules/shared/style/cn';

/** A big button in a dialog, one per way to finish (send, download, print...): hard to hit the wrong one on a phone */
export function ChoiceTile(props: { icon: string; primary?: boolean; disabled?: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={() => props.onClick()}
      class={cn(
        'flex min-h-14 w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm font-medium transition-colors disabled:(cursor-not-allowed opacity-50)',
        props.primary ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'hover:bg-muted',
      )}
    >
      <div class={cn('size-5 shrink-0', props.icon)} />
      <span class="min-w-0 [overflow-wrap:anywhere]">{props.children}</span>
    </button>
  );
}
