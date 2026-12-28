import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { useWorkspaceAdmission } from '../../reader/workspace-admission';
import type { KnowledgeNavigationReader } from '../navigation-model';
import { isKnowledgeId } from '../private-knowledge';
import { inspectKnowledgePrivateReferenceRequest, readKnowledgeNavigationVisit } from '../private-server';
import type { ReferenceInspection } from '../reference-read';
import type { RowReference } from './records';

const operations = [
  'knowledge_document.private_read',
  'knowledge_notebook.owned_list',
  'knowledge_notebook.outline',
] as const;

export type NoteAccess = {
  current: () => boolean;
  browse: KnowledgeNavigationReader | null;
  inspect: (reference: RowReference) => Promise<ReferenceInspection>;
};

// Only the inspection retires when admission changes. The file and row drafts remain local.
export function useNoteAccess() {
  const source = readerSessionSource(useQueryClient());
  const revision = source.snapshot();
  const locale = getLocale();
  const { store, value } = useWorkspaceAdmission(operations);
  const [retired, setRetired] = useState<typeof value>();
  const viewer = value.subject;
  const headers = store.headers(viewer);
  const key = JSON.stringify([revision, value.observation?.id, value.dispatch, retired === value]);
  if (!isKnowledgeId(viewer) || !headers || !value.allowed[0] || retired === value) return { key, access: null };
  const expected = { viewer, csrfToken: headers['x-csrf-token'] };
  const current = () =>
    source.snapshot() === revision &&
    store.read() === value &&
    locale === getLocale() &&
    store.headers(viewer)?.['x-csrf-token'] === expected.csrfToken;
  function check<T extends { state: string }>(result: T) {
    if (!current()) return { state: 'retired' } as const;
    if (result.state === 'retired' || result.state === 'signed-out') setRetired(value);
    return result;
  }
  const access: NoteAccess = {
    current,
    browse:
      value.allowed[1] && value.allowed[2]
        ? async (request) => {
            if (!current()) return { state: 'retired' };
            return check(await readKnowledgeNavigationVisit({ data: { request, expected }, headers }));
          }
        : null,
    async inspect({ notebookId, target }) {
      if (!current()) return { state: 'retired' };
      return check(
        await inspectKnowledgePrivateReferenceRequest({
          data: { target, notebookId, locale, expected },
          headers,
        }).catch(() => ({ state: 'unavailable' as const })),
      );
    },
  };
  return { key, access };
}
