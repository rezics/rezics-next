import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { StudioDocument, StudioSelection } from './contract';
import {
  hostedChapterFor,
  hostedTarget,
  sameHostedTarget,
  type HostedOwnedBook,
  type HostedOwnerBook,
  type HostedTarget,
  type HostedTargetResolver,
} from './hosted-contract';
import type { ManuscriptNative } from './manuscript-contract';
import type { HostedDraftPicker } from './hosted-draft-picker';
import { hostedFailure } from './hosted-native';
import type { HostedStudioInput, StudioDocumentPort } from './hosted-workspace';

/** The shared document list is a Post editor. ManuscriptBookTools owns an original's opening. */
export async function hostedBookInput(
  book: HostedOwnerBook,
  visitKey: string,
  documents: Pick<StudioDocumentPort, 'open'>,
  locale: Locale,
  signal: AbortSignal,
): Promise<HostedStudioInput> {
  let initialSelection: StudioSelection | undefined;
  const items: StudioDocument[] = [];
  if (book.threadId !== null) {
    const opened = await documents.open({ projectId: book.catalogueId, postId: book.catalogueId }, signal);
    if (opened.ok) initialSelection = opened.value;
    const revision = initialSelection?.revision;
    items.push({
      postId: book.catalogueId,
      title: revision?.title ?? book.title ?? '',
      revisionId: revision?.exact.revisionId ?? book.postRevisionId,
      updatedAt: revision?.savedAt ?? book.createdAt,
      state: initialSelection?.visibility ?? book.postVisibility,
    });
  }
  return {
    visitKey,
    projectId: book.catalogueId,
    title:
      initialSelection?.revision.title.trim() || book.title?.trim() || m.studio_workspace_book_title({}, { locale }),
    documents: { items, nextCursor: null },
    publications: { items: [], nextCursor: null },
    ...(initialSelection ? { initialSelection } : {}),
    canCreateDraft: false,
  };
}

/** Consult the current outline and explicit picker admission each time, including after edits. */
export function hostedBookSources(
  { item: book, viewer }: HostedOwnedBook,
  manuscripts: Pick<ManuscriptNative, 'readDocument'>,
  attached: () => readonly HostedTarget[],
  picker: () => Pick<HostedDraftPicker, 'admitsPost' | 'target'> | null,
  isCurrent: () => boolean,
  locale: Locale,
) {
  function postThread(postId: string) {
    if (book.threadId !== null && postId === book.catalogueId) return book.threadId;
    for (const target of attached()) {
      if ('postId' in target && target.postId === postId) return target.threadId;
    }
    return null;
  }
  const resolveTarget: HostedTargetResolver = async (document, signal) => {
    if (signal.aborted || !isCurrent()) return hostedFailure('denied', m.studio_workspace_ended({}, { locale }));
    if ('documentId' in document) {
      if (book.threadId !== null || !v.is(hostedTarget, document) || !hostedChapterFor(book.catalogueId, document))
        return hostedFailure('invalid', m.studio_workspace_book_unavailable({}, { locale }));
      const { catalogueId, documentId, revisionId } = document;
      const exact = await manuscripts.readDocument(
        { expectedViewer: viewer, locale, catalogueId, documentId, revisionId },
        signal,
      );
      if (signal.aborted || !isCurrent()) return hostedFailure('denied', m.studio_workspace_ended({}, { locale }));
      if (!exact.ok) return exact;
      if (exact.value.authorId !== viewer.accountId || !sameHostedTarget(document, exact.value))
        return hostedFailure('stale', m.studio_document_stale({}, { locale }));
      return { ok: true, value: document };
    }
    const threadId = postThread(document.postId);
    const target = threadId ? { ...document, threadId } : picker()?.target(document);
    return target
      ? { ok: true, value: target }
      : hostedFailure('unavailable', m.studio_workspace_open_saved({}, { locale }));
  };
  return {
    admitsPost: (postId: string) => isCurrent() && Boolean(postThread(postId) || picker()?.admitsPost(postId)),
    resolveTarget,
  };
}
