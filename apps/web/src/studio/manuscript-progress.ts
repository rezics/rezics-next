import type { EditorEditPosition } from '@rezics/editor';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useDraftEditPosition } from './draft-edit-position';
import { editorWordTarget, useDraftWordTarget } from './draft-word-target';
import type { ManuscriptBinding, ManuscriptEditorVisit } from './manuscript-editor-visit';
import { manuscriptReturn } from './manuscript-return';

/** One location per author, with caret and goal preferences per admitted document. */
export function useManuscriptProgress(
  visit: ManuscriptEditorVisit,
  binding: ManuscriptBinding,
  state: ReturnType<ManuscriptEditorVisit['snapshot']>,
) {
  const { viewer, locale } = binding;
  const target = visit.savedTarget();
  const catalogueId = target?.catalogueId;
  const documentId = target?.documentId;
  const identity = catalogueId && documentId ? { ...viewer, catalogueId, documentId } : null;
  const editPosition = useDraftEditPosition(identity, visit.isCurrent);
  const wordTarget = useDraftWordTarget(identity, visit.isCurrent);
  const pending = useRef<{ visit: ManuscriptEditorVisit; position: EditorEditPosition } | null>(null);

  useLayoutEffect(() => {
    if (!catalogueId || !documentId || !visit.isCurrent()) return;
    manuscriptReturn(viewer).remember({ catalogueId, documentId, placement: visit.returnPlacement() });
  }, [viewer, visit, catalogueId, documentId, state.saved, state.placed]);

  // A new chapter has no durable identity until the creation command is acknowledged.
  useEffect(() => {
    if (identity && pending.current?.visit === visit && visit.isCurrent()) {
      editPosition.record(pending.current.position);
      pending.current = null;
    }
  }, [identity, editPosition, visit]);

  return {
    editPosition,
    editorProps: {
      onEditPosition(position: EditorEditPosition) {
        if (!visit.isCurrent()) return;
        if (identity) editPosition.record(position);
        else pending.current = { visit, position };
      },
      editPositionRef: editPosition.restoreRef,
      outlineWordTarget: identity ? editorWordTarget(wordTarget, locale, true) : undefined,
    },
  };
}
