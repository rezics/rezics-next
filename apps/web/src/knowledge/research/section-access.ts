import { useQueryClient } from '@tanstack/react-query';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { useWorkspaceAdmission } from '../../reader/workspace-admission';
import { sameReviewedSave } from '../parallel-writing';
import type { KnowledgePrivateAddress, KnowledgePrivateHead } from '../private-knowledge';
import { readKnowledgeNotebookMetadataVisit, readKnowledgePrivateVisit } from '../private-server';
import type { ReferenceDraft } from '../reference-model';
import type { RevisionTarget } from '../revision-destination';
import { useNoteAccess } from '../table/note-access';

export type SectionDestination = { head: RevisionTarget['head']; metadataRevisionId: string };
export type ReviewedSection = {
  destination: SectionDestination;
  writing: ReferenceDraft;
  current: () => boolean;
};
export type SectionArrival = ReviewedSection & { finish: (accepted: boolean) => void };

// The editor supplies its own newly admitted head and command binding.
export function sameSectionDestination(review: ReviewedSection, head: KnowledgePrivateHead) {
  const saved = review.destination.head;
  return (
    review.current() &&
    saved.accountId === head.accountId &&
    saved.notebookId === head.notebookId &&
    saved.publicationId === head.publicationId &&
    saved.placement.placementId === head.placement?.placementId &&
    saved.placement.structureRevisionId === head.placement.structureRevisionId &&
    saved.placement.notebookTitle === head.placement.notebookTitle &&
    saved.placement.notebookSubjectId === head.placement.notebookSubjectId &&
    sameReviewedSave(saved, head)
  );
}

const writes = ['knowledge_document.revise', 'knowledge_notebook.metadata'] as const;

export function useSectionAccess() {
  const notes = useNoteAccess();
  const { store, value } = useWorkspaceAdmission(writes);
  const source = readerSessionSource(useQueryClient());
  const revision = source.snapshot();
  const locale = getLocale();
  const viewer = value.subject;
  const headers = store.headers(viewer);
  const access = notes.access;
  if (!viewer || !headers || !access || !value.allowed.every(Boolean)) return null;
  const expected = { viewer, csrfToken: headers['x-csrf-token'] };
  const current = () =>
    source.snapshot() === revision &&
    locale === getLocale() &&
    store.read() === value &&
    store.headers(viewer)?.['x-csrf-token'] === expected.csrfToken &&
    access.current();
  async function notebook(notebookId: string) {
    if (!current()) return 'unavailable' as const;
    const info = await readKnowledgeNotebookMetadataVisit({ data: { notebookId, expected }, headers });
    if (!current() || info.state !== 'ready' || info.metadata.notebookId !== notebookId) return 'unavailable' as const;
    return info.metadata.unshared === true ? info.metadata : ('shared' as const);
  }
  async function inspect(address: KnowledgePrivateAddress) {
    const metadata = await notebook(address.notebookId);
    if (typeof metadata === 'string') return metadata;
    const read = await readKnowledgePrivateVisit({ data: { address, expected }, headers });
    if (!current() || read.state !== 'ready' || read.viewer !== viewer || read.csrfToken !== expected.csrfToken)
      return 'unavailable' as const;
    const { head } = read;
    const { placement } = head;
    if (
      head.accountId !== viewer ||
      head.documentId !== address.documentId ||
      head.notebookId !== address.notebookId ||
      !head.sha256 ||
      !placement ||
      metadata.title !== placement.notebookTitle ||
      metadata.subjectId !== placement.notebookSubjectId
    )
      return 'unavailable' as const;
    return { head: { ...head, placement }, metadataRevisionId: metadata.metadataRevisionId };
  }
  return {
    key: JSON.stringify([notes.key, value.dispatch, revision]),
    current,
    browse: access.browse,
    notebook,
    inspect,
  };
}

export type SectionAccess = NonNullable<ReturnType<typeof useSectionAccess>>;
