import type { Component } from 'solid-js';
import type { Document } from '../documents.types';
import { createSignal, Show } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { Button } from '@/modules/ui/components/button';
import { PaperDialog } from '@/modules/ui/components/paper-dialog';
import { DocumentSidePreview } from './document-side-preview';

/** The paper in the summary of an editor, to check the form against it. A click opens it as large as the screen */
export const DocumentPaperPanel: Component<{ document: Document }> = (props) => {
  const { t } = useI18n();
  const [isExpanded, setIsExpanded] = createSignal(false);

  return (
    <div>
      <div class="mb-2 flex items-center justify-between gap-3">
        <h3 class="text-sm font-semibold">{t('documents.preview.paper')}</h3>
        <Button type="button" variant="ghost" size="sm" class="-mr-2 h-7 gap-1.5 px-2 text-xs" onClick={() => setIsExpanded(true)}>
          <div class="i-tabler-arrows-maximize size-3.5" />
          {t('documents.preview.expand')}
        </Button>
      </div>
      <div class="overflow-hidden rounded-lg border bg-card">
        <DocumentSidePreview document={props.document} onExpand={() => setIsExpanded(true)} />
      </div>
      <PaperDialog open={isExpanded()} onOpenChange={setIsExpanded} title={props.document.name}>
        <Show when={isExpanded()}>
          <DocumentSidePreview document={props.document} />
        </Show>
      </PaperDialog>
    </div>
  );
};
