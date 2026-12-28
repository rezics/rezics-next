import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useWorkspaceAdmission } from '../reader/workspace-admission';
import type { MemoOperations } from './memo-workspace';
import { readKnowledgeMemoVisit } from './private-server';

const sourceOperations = [
  'knowledge_memo.list',
  'knowledge_memo.read',
  'knowledge_memo.search',
  'knowledge_document.create',
  'knowledge_document.private_read',
  'knowledge_document.revise',
] as const;

export type NotebookMemoReader = Pick<MemoOperations, 'current' | 'can' | 'read'> & { key: string };

/** Keep the editor's visit and the picker separate. Losing search retires the picker, not ordinary writing. */
export function useNotebookMemoReader(
  viewer: string | null,
  csrfToken: string | null | undefined,
  revision: number,
  locale: string,
  resume: boolean,
) {
  const source = readerSessionSource(useQueryClient());
  const { store, value } = useWorkspaceAdmission(sourceOperations);
  return useMemo<NotebookMemoReader | undefined>(() => {
    const [list, read, , createDocument, readDocument, revise] = value.allowed;
    if (
      !viewer ||
      !csrfToken ||
      viewer !== value.subject ||
      !list ||
      !read ||
      !(resume ? revise : createDocument) ||
      !readDocument
    )
      return undefined;
    const current = () =>
      source.snapshot() === revision &&
      getLocale() === locale &&
      store.read() === value &&
      store.headers(viewer)?.['x-csrf-token'] === csrfToken;
    const expected = { viewer, csrfToken };
    const headers = { 'X-CSRF-Token': csrfToken };
    return {
      key: JSON.stringify([revision, value.dispatch]),
      current,
      can: (action) => store.allowed(`knowledge_memo.${action}`),
      async read(request) {
        if (!current()) return { state: 'retired' };
        if (
          request.kind !== 'active' &&
          !(request.kind === 'read' && !request.revisionId && request.resolveLinks === false) &&
          !(request.kind === 'search' && store.allowed('knowledge_memo.search'))
        )
          return { state: 'unavailable' };
        const result = await readKnowledgeMemoVisit({ data: { expected, request }, headers }).catch(() => ({
          state: 'unavailable' as const,
        }));
        return current() ? result : { state: 'retired' };
      },
    };
  }, [source, revision, viewer, csrfToken, locale, store, value, resume]);
}
