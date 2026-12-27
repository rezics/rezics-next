import { discussionSubjectLimit, isPublicationScopeId } from './publication-scope';
import type { ReadingPage, ThreadPost } from './thread-page';

export type OpeningReferences = {
  threadId: string;
  postId: string;
  revisionId: string;
  authorId: string;
  primarySubjectId: string | null;
  subjectIds: readonly string[];
};

export function sameSubjectOrder(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

/** Only the live author proof grants this edit. Delegate attribution describes the original publication. */
export function openingReferenceSource(page: ReadingPage): OpeningReferences | undefined {
  const { openingReferences: proof, thread, viewer, currentness, target } = page;
  const post = thread.firstPost;
  if (
    !proof ||
    currentness.source !== 'current' ||
    currentness.place !== 'current' ||
    target.threadId !== thread.id ||
    target.boardId !== thread.boardId ||
    thread.kind !== 'discussion' ||
    thread.availability !== 'available' ||
    thread.visibility !== 'published' ||
    viewer.kind !== 'account' ||
    !viewer.id ||
    viewer.id !== thread.authorId ||
    post.availability !== 'available' ||
    post.visibility !== 'published' ||
    post.authorId !== viewer.id ||
    post.threadId !== thread.id ||
    post.boardId !== thread.boardId ||
    post.parentId !== null ||
    !post.revisionId ||
    proof.revisionId !== post.revisionId ||
    !Array.isArray(thread.subjectIds) ||
    !Array.isArray(post.subjectIds) ||
    post.subjectIds.length > discussionSubjectLimit ||
    !post.subjectIds.every(isPublicationScopeId) ||
    new Set(post.subjectIds).size !== post.subjectIds.length ||
    !sameSubjectOrder(post.subjectIds, thread.subjectIds) ||
    (proof.primarySubjectId !== null &&
      (!isPublicationScopeId(proof.primarySubjectId) || proof.primarySubjectId !== post.subjectIds[0]))
  )
    return;
  return {
    threadId: thread.id,
    postId: post.id,
    revisionId: post.revisionId,
    authorId: viewer.id,
    primarySubjectId: proof.primarySubjectId,
    subjectIds: post.subjectIds,
  };
}

export function matchesOpening(source: OpeningReferences, post: ThreadPost, reader: string | undefined) {
  return (
    post.availability === 'available' &&
    post.visibility === 'published' &&
    post.id === source.postId &&
    post.threadId === source.threadId &&
    post.revisionId === source.revisionId &&
    post.authorId === reader &&
    source.authorId === reader &&
    Array.isArray(post.subjectIds) &&
    sameSubjectOrder(source.subjectIds, post.subjectIds)
  );
}

/** Restore an original in its own slot. New links follow surviving originals in the order chosen. */
export function changeOpeningLinks(
  source: OpeningReferences,
  selected: readonly string[],
  id: string,
  action: 'remove' | 'add',
): string[] | undefined {
  if (!isPublicationScopeId(id) || id === source.primarySubjectId) return;
  if (action === 'remove') return selected.includes(id) ? selected.filter((item) => item !== id) : undefined;
  if (selected.includes(id) || selected.length >= discussionSubjectLimit) return;
  if (!source.subjectIds.includes(id)) return [...selected, id];
  const retained = new Set([...selected, id]);
  const originals = new Set(source.subjectIds);
  return [
    ...source.subjectIds.filter((item) => retained.has(item)),
    ...selected.filter((item) => !originals.has(item)),
  ];
}
