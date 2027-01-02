import type { DocumentNode } from '@rezics/document';
import type { EditorEditPosition } from '@rezics/editor';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import { useDraftEditPosition } from './draft-edit-position';
import { editorWordTarget, useDraftWordTarget } from './draft-word-target';
import type { ManuscriptBinding, ManuscriptEditorVisit } from './manuscript-editor-visit';
import { manuscriptReturn } from './manuscript-return';

// Extension payloads can depend on reading order. A footnote definition can belong
// to another section. Keep ordinary links, images and spoiler marks on their nodes.
function independent(node: DocumentNode): boolean {
  switch (node.type) {
    case 'extensionBlock':
    case 'extensionInline':
    case 'footnoteReference':
    case 'footnoteDefinition':
      return false;
    default:
      return node.content?.every(independent) ?? true;
  }
}

/** One location per author, with caret and goal preferences per admitted document. */
export function useManuscriptProgress(
  visit: ManuscriptEditorVisit,
  binding: ManuscriptBinding,
  state: ReturnType<ManuscriptEditorVisit['snapshot']>,
  canResume: () => boolean,
) {
  const { viewer, locale } = binding;
  const body = state.working.body;
  const sections = useMemo(() => {
    if (visit.selection.kind !== 'chapter' || body.profile !== 'blocks' || !independent(body.doc)) return;
    const options = { locale };
    return {
      arrange: m.knowledge_page_sections_arrange({}, options),
      description: m.knowledge_page_sections_description({}, options),
      find: m.knowledge_page_sections_find({}, options),
      move: m.knowledge_page_sections_move({}, options),
      after: (title: string) => m.knowledge_page_sections_after({ title }, options),
      before: (title: string) => m.knowledge_page_sections_before({ title }, options),
      previous: m.editor_behavior_move_previous_page({}, options),
      next: m.editor_behavior_move_next_page({}, options),
      split: m.knowledge_page_sections_split({}, options),
      stale: m.knowledge_page_sections_stale({}, options),
      empty: m.editor_workbench_no_matches({}, options),
      close: m.editor_workbench_close({}, options),
      cancel: m.editor_cancel({}, options),
    };
  }, [body, locale, visit]);
  const target = visit.savedTarget();
  const catalogueId = target?.catalogueId;
  const documentId = target?.documentId;
  const identity = catalogueId && documentId ? { ...viewer, catalogueId, documentId } : null;
  const editPosition = useDraftEditPosition(identity, visit.isCurrent, canResume);
  const wordTarget = useDraftWordTarget(identity, visit.isCurrent);
  const pending = useRef<{ visit: ManuscriptEditorVisit; position: EditorEditPosition } | null>(null);

  useLayoutEffect(() => {
    if (!catalogueId || !documentId || !visit.isCurrent()) return;
    manuscriptReturn(viewer).remember({ catalogueId, documentId, placement: visit.returnPlacement() });
  }, [viewer, visit, catalogueId, documentId, state.saved, state.placed, state.outlineConflict]);

  // A new chapter has no durable identity until the creation command is acknowledged.
  useEffect(() => {
    if (identity && pending.current?.visit === visit && visit.isCurrent()) {
      editPosition.record(pending.current.position);
      pending.current = null;
    }
  }, [identity, editPosition, visit]);

  return {
    sections,
    editPosition,
    editorProps: {
      onEditPosition(position: EditorEditPosition) {
        if (!visit.isCurrent()) return;
        if (identity) editPosition.record(position);
        else pending.current = { visit, position };
      },
      outlineWordTarget: identity ? editorWordTarget(wordTarget, locale, true) : undefined,
    },
  };
}
