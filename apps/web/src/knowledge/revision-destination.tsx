import { revisionAudience } from './revision-audience';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { KnowledgeDestinationReview } from './authoring-controls';
import type { KnowledgePrivateHead, UnsharedDestination } from './private-knowledge';
import { knowledgeControl } from './workspace';

export type RevisionTarget = {
  head: KnowledgePrivateHead & { placement: NonNullable<KnowledgePrivateHead['placement']> };
  title: string;
  subjectIds: readonly string[];
};

export function RevisionLocation({ target, locale }: { target: RevisionTarget; locale: string }) {
  const { head, title, subjectIds } = target;
  const { placement } = head;
  return (
    <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
      <KnowledgeDestinationReview
        locale={locale}
        destination={{
          notebookId: head.notebookId,
          notebookTitle: placement.notebookTitle,
          subjectId: placement.notebookSubjectId,
          structureRevisionId: placement.structureRevisionId,
          parentPlacementId: placement.placementId,
          parentTitle: head.title,
        }}
        documentId={head.documentId}
        subjectIds={subjectIds}
        sourceRevisionId={head.revisionId}
      />
      {title !== head.title && (
        <div>
          {m.knowledge_private_document_title()} · <bdi>{title || '—'}</bdi>
        </div>
      )}
    </div>
  );
}

export type DestinationCheck = 'shared' | 'failed' | 'conflict' | UnsharedDestination;

export function ReviewPrivateRevision({
  target,
  locale,
  check,
  close,
  changed,
  save,
}: {
  target: RevisionTarget;
  locale: string;
  check: () => Promise<DestinationCheck>;
  close: () => void;
  changed: () => void;
  save: (destination: UnsharedDestination) => void;
}) {
  const options = { locale: locale as Locale };
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const [result, setResult] = useState<DestinationCheck>();
  const inspect = useEffectEvent(check);
  useLayoutEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      void inspect().then(
        (value) => {
          if (!live) return;
          if (value === 'conflict') changed();
          else setResult(value);
        },
        () => {
          if (live) setResult('failed');
        },
      );
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          close();
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) opener.current?.focus();
          });
        }
      }}
      title={m.knowledge_private_save({}, options)}
      description={revisionAudience(locale).guard}
      closeLabel={m.editor_workbench_close({}, options)}
      finalFocus={() => opener.current ?? false}
      className="sm:max-w-lg"
    >
      <div className="space-y-4">
        <RevisionLocation target={target} locale={locale} />
        {!result ? (
          <p role="status">{m.knowledge_private_preparing({}, options)}</p>
        ) : typeof result === 'string' ? (
          <p role="alert">
            {result === 'shared'
              ? revisionAudience(locale).shared
              : result === 'failed'
                ? m.knowledge_private_unavailable({}, options)
                : m.knowledge_private_conflict({}, options)}
          </p>
        ) : (
          <Button type="button" className={knowledgeControl} onClick={() => save(result)}>
            {m.knowledge_private_save({}, options)}
          </Button>
        )}
      </div>
    </ResponsiveDialog>
  );
}
