import type { ParentProps } from 'solid-js';
import { createSignal, onCleanup, onMount } from 'solid-js';
import { cn } from '@/modules/shared/style/cn';

// An A4 page in PDF points, the size of the page the server draws
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;

/**
 * A sheet of paper with the document being edited, white whatever the app theme. It is laid out at its real size and
 * scaled as a whole to the width available, so the text keeps its proportion to the paper on a phone as on a wide screen.
 */
export function PaperPage(props: ParentProps<{ class?: string }>) {
  const [scale, setScale] = createSignal(1);
  const [pageHeight, setPageHeight] = createSignal(PAGE_HEIGHT);
  let frameRef: HTMLDivElement | undefined;
  let pageRef: HTMLDivElement | undefined;

  onMount(() => {
    const observer = new ResizeObserver(() => {
      setScale((frameRef?.clientWidth ?? PAGE_WIDTH) / PAGE_WIDTH);
      setPageHeight(pageRef?.offsetHeight ?? PAGE_HEIGHT);
    });
    observer.observe(frameRef!);
    observer.observe(pageRef!);
    onCleanup(() => observer.disconnect());
  });

  return (
    <div
      ref={frameRef}
      class="w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(0_0_0/0.12)] dark:border-white/10"
      style={{ 'height': `${pageHeight() * scale()}px`, 'box-sizing': 'content-box' }}
    >
      <div
        ref={pageRef}
        class={cn('relative flex origin-top-left flex-col p-12', props.class)}
        style={{ 'width': `${PAGE_WIDTH}px`, 'min-height': `${PAGE_HEIGHT}px`, 'transform': `scale(${scale()})` }}
      >
        {props.children}
      </div>
    </div>
  );
}
