import { findSnapshotPassages, type EditorEditPositionRestorer } from '@rezics/editor';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useLayoutEffect, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { knowledgeNavigationReturn } from './navigation-return-link';
import type { KnowledgePrivateHead } from './private-knowledge';

/** The exact read owns the body. Never use a stale excerpt or apply the query to a replacement draft. */
export function BodyArrival({
  head,
  binding,
  editor,
  locale,
}: {
  head: KnowledgePrivateHead;
  binding: string;
  editor: RefObject<EditorEditPositionRestorer | null>;
  locale: string;
}) {
  const client = useContext(QueryClientContext);
  const [missed, setMissed] = useState(false);
  useLayoutEffect(() => {
    if (!client) return;
    const frame = requestAnimationFrame(() => {
      const intent = knowledgeNavigationReturn(client).takePassage(binding, head);
      if (!intent) return;
      const passage =
        intent.revisionId === head.revisionId ? findSnapshotPassages(head.body, intent.q, 0, 1).passages[0] : undefined;
      if (!passage || !editor.current?.(passage)) return setMissed(true);
      const range = window.getSelection();
      if (!range?.rangeCount) return;
      const rect = range.getRangeAt(0).getBoundingClientRect();
      window.scrollBy({ top: rect.top - (window.innerHeight - rect.height) / 2, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [head, binding, client, editor]);
  return missed ? <p role="status">{m.knowledge_body_missed({}, { locale: locale as never })}</p> : null;
}
