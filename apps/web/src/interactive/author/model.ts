import {
  checkDocument,
  documentTextWithoutSpoilers,
  normalizeDocument,
  serializeDocument,
  type DocumentSnapshot,
} from '@rezics/document';
import type {
  InteractiveAttachment,
  InteractivePresentation,
  InteractiveRequest,
  InteractiveSubmission,
  InteractiveSummary,
  InteractiveTarget,
} from '@rezics/operations/interactive-post';
import { threadTitleCodeUnitLimit } from '../../threads/authoring-limits';

export type AuthorFields = {
  title?: string | undefined;
  body: DocumentSnapshot;
  licence?: string | undefined;
  subjectId?: string | undefined;
  subjectIds?: readonly string[] | undefined;
  mediaIds: string[];
};

export type AuthorSelection = {
  target: InteractiveTarget;
  licence?: string | undefined;
  coverImageId?: string | undefined;
  sealed?: Pick<InteractivePresentation, 'packageVersionId' | 'byteCount'> | undefined;
  review?: { summary: InteractiveSummary; fingerprint: string } | undefined;
};

export type AuthorEdit = Pick<AuthorFields, 'licence' | 'subjectIds' | 'title'> & {
  presentation?: InteractivePresentation | undefined;
  restoreSubjects?: ((ids: string[]) => void) | undefined;
};

export type AuthorRestore = Omit<InteractiveSubmission, 'target' | 'body'> & {
  target: InteractiveTarget;
  body: DocumentSnapshot;
};

export function targetKey(target: InteractiveTarget) {
  switch (target.kind) {
    case 'opening':
      return JSON.stringify(['opening', target.placeId, target.idempotencyKey]);
    case 'reply':
      return JSON.stringify(['reply', target.threadId, target.parentId]);
    case 'edit':
      return JSON.stringify(['edit', target.threadId, target.postId, target.baseRevisionId]);
  }
}

/** Only an explicit recovery action may replace a new opening's prospective command key. */
export function canResume(current: InteractiveTarget, previous: InteractiveTarget) {
  return current.kind === 'opening' && previous.kind === 'opening'
    ? current.placeId === previous.placeId
    : targetKey(current) === targetKey(previous);
}

export function restorableSubmission(
  submission: InteractiveSubmission,
  current: InteractiveTarget,
  subjectId: string | undefined,
  earlierRevisionId?: string,
): AuthorRestore | undefined {
  const { target, body } = submission;
  if (!checkDocument(body)) return;
  if (earlierRevisionId) {
    if (
      current.kind !== 'edit' ||
      submission.state !== 'published' ||
      !submission.earlier ||
      submission.threadId !== current.threadId ||
      submission.postId !== current.postId ||
      submission.revisionId !== earlierRevisionId ||
      earlierRevisionId === current.baseRevisionId
    )
      return;
    return { ...submission, target: current, body, earlier: true };
  }
  if (
    (target.kind === 'opening' && !('idempotencyKey' in target)) ||
    !canResume(current, target) ||
    (target.kind === 'opening' && submission.subjectId !== subjectId) ||
    !['pending', 'approved', 'rejected'].includes(submission.state)
  )
    return;
  return { ...submission, target, body };
}

/** Native review binds the exact runnable package to the ordinary Post fields. */
export function candidateRequest(
  selection: AuthorSelection,
  fields: AuthorFields,
): InteractiveRequest['submit'] | undefined {
  if (
    !selection.sealed ||
    (selection.coverImageId && !fields.mediaIds.includes(selection.coverImageId)) ||
    (fields.title !== undefined && (!fields.title.trim() || fields.title.length > threadTitleCodeUnitLimit)) ||
    !/[\p{L}\p{N}]/u.test(documentTextWithoutSpoilers(fields.body))
  )
    return;
  return {
    target: selection.target,
    packageVersionId: selection.sealed.packageVersionId,
    body: fields.body,
    licence: selection.licence ?? fields.licence ?? 'LicenseRef-rezics-terms',
    ...(fields.title === undefined ? {} : { title: fields.title }),
    ...(fields.subjectId ? { subjectId: fields.subjectId } : {}),
    ...(fields.subjectIds ? { subjectIds: [...fields.subjectIds] } : {}),
    mediaIds: fields.mediaIds,
    ...(selection.coverImageId ? { coverImageId: selection.coverImageId } : {}),
  };
}

export function reviewFingerprint(input: InteractiveRequest['submit']) {
  if (!checkDocument(input.body)) throw new Error('Invalid interactive Post document');
  return JSON.stringify([
    targetKey(input.target),
    input.packageVersionId,
    input.title,
    serializeDocument(normalizeDocument(input.body)),
    input.licence,
    input.target.kind === 'opening' ? input.subjectId : undefined,
    input.target.kind === 'reply'
      ? []
      : input.subjectId && input.target.kind === 'opening'
        ? [input.subjectId, ...(input.subjectIds ?? []).filter((id) => id !== input.subjectId)]
        : (input.subjectIds ?? []),
    input.mediaIds ?? [],
    input.coverImageId,
  ]);
}

export function resumedSelection(submission: AuthorRestore): AuthorSelection {
  const { title, ...fields } = submission;
  return {
    licence: submission.licence,
    target: submission.target,
    sealed: { packageVersionId: submission.packageVersionId, byteCount: submission.output.byteCount },
    coverImageId: submission.coverImageId,
    // A historical publication is a source for a new review, never authority to publish again.
    review: submission.earlier
      ? undefined
      : {
          summary: submission,
          fingerprint: reviewFingerprint({ ...fields, ...(title === null ? {} : { title }) }),
        },
  };
}

export function attachmentFor(
  selection: AuthorSelection,
  fingerprint: string | undefined,
): InteractiveAttachment | undefined {
  if (!selection.sealed) return;
  const approval = selection.review?.fingerprint === fingerprint ? selection.review?.summary : undefined;
  return {
    kind: 'web',
    version: 1,
    packageVersionId: selection.sealed.packageVersionId,
    ...(selection.coverImageId ? { coverImageId: selection.coverImageId } : {}),
    ...(approval?.state === 'approved' && approval.packageVersionId === selection.sealed.packageVersionId
      ? { approvalId: approval.approvalId }
      : {}),
  };
}
