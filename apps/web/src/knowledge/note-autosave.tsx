import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Switch } from '@rezics/ui/shadcn/switch';
import type { KnowledgePrivateOperations } from './private-page';
import { isKnowledgeId, type KnowledgePrivateHead, type UnsharedDestination } from './private-knowledge';

// This read enables the control. Every write still checks the placement, grant and head atomically.
export function useAutosaveDestination(
  head: KnowledgePrivateHead | null,
  read: KnowledgePrivateOperations['readNotebook'],
  viewer: string,
  csrfToken: string,
  retire: (reason: 'retired' | 'signed-out') => void,
) {
  const [checked, setChecked] = useState<{ key: string; destination: UnsharedDestination }>();
  const placement = head?.placement;
  const notebookId = head?.notebookId;
  const { placementId, structureRevisionId, notebookTitle, notebookSubjectId } = placement ?? {};
  const key = JSON.stringify([notebookId, placementId, structureRevisionId, notebookTitle, notebookSubjectId]);
  const onRetire = useEffectEvent(retire);
  useEffect(() => {
    if (!read || !notebookId || !placementId || !structureRevisionId) return;
    setChecked(undefined);
    let current = true;
    void read(notebookId, { viewer, csrfToken })
      .then((result) => {
        if (!current) return;
        if (result.state === 'retired' || result.state === 'signed-out') return onRetire(result.state);
        if (result.state !== 'ready') return;
        const { metadata } = result;
        if (
          metadata.notebookId !== notebookId ||
          !metadata.unshared ||
          metadata.title !== notebookTitle ||
          metadata.subjectId !== notebookSubjectId ||
          !isKnowledgeId(metadata.metadataRevisionId)
        )
          return;
        setChecked({
          key,
          destination: {
            notebookId,
            placementId,
            structureRevisionId,
            metadataRevisionId: metadata.metadataRevisionId,
          },
        });
      })
      .catch(() => {
        // A missing metadata read leaves the ordinary manual revision workflow intact.
        if (current) setChecked(undefined);
      });
    return () => {
      current = false;
    };
  }, [read, key, notebookId, placementId, structureRevisionId, notebookTitle, notebookSubjectId, viewer, csrfToken]);
  return checked && checked.key === key ? checked.destination : undefined;
}

// These dialogs review a specific draft and revision. Do not change their base under them.
export function useWritingReview(open: boolean, reviewing?: (value: boolean) => void) {
  useLayoutEffect(() => {
    if (!open || !reviewing) return;
    reviewing(true);
    return () => reviewing(false);
  }, [open, reviewing]);
}

export function NoteAutosave({
  label,
  enabled,
  toggle,
  draft,
  ready,
  save,
}: {
  label: string;
  enabled: boolean;
  toggle: (value: boolean) => void;
  draft: object | null;
  ready: boolean;
  save: () => void;
}) {
  const firstChange = useRef<number | null>(null);
  const run = useEffectEvent(() => {
    if (ready && enabled) save();
  });
  useLayoutEffect(() => {
    if (!enabled || !draft) {
      firstChange.current = null;
      return;
    }
    if (!ready) return;
    const now = performance.now();
    firstChange.current ??= now;
    const timer = window.setTimeout(
      () => {
        firstChange.current = null;
        run();
      },
      Math.min(1500, Math.max(0, firstChange.current + 12000 - now)),
    );
    return () => window.clearTimeout(timer);
  }, [draft, ready, enabled]);
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm">
      <Switch checked={enabled} onCheckedChange={toggle} />
      {label}
    </label>
  );
}
