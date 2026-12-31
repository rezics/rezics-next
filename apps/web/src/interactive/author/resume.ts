import type { InteractiveSubmission, InteractiveTarget } from '@rezics/operations/interactive-post';
import { subjectPublicationHref } from '../../features/pages/subject-community-navigation';
import { getLocale } from '../../paraglide/runtime.js';
import { browserSessionOwner, type BrowserSessionOwnerSnapshot } from '../../session/browser-state';
import { threadLocation } from '../../threads/thread-href';
import { canResume } from './model';

type Resume =
  | { approvalId: string; target: InteractiveTarget; subjectId: string | undefined }
  | { approvalId: string; threadId: string; postId: string; earlierRevisionId: string };

// The Studio hands over only a locator. No body, package key, or private source enters history or browser storage.
const resumes = new WeakMap<BrowserSessionOwnerSnapshot, Resume>();

export function makeInteractiveResume(submission: InteractiveSubmission): string | null {
  const owner = browserSessionOwner.getSnapshot();
  const { target, approvalId, subjectId } = submission;
  if (!owner.client) return null;
  const locale = getLocale();
  if (submission.state === 'published' && submission.earlier && submission.postId && submission.revisionId) {
    const { postId, threadId, revisionId } = submission;
    resumes.set(owner, { approvalId, postId, threadId, earlierRevisionId: revisionId });
    return threadLocation(locale, { id: threadId }, undefined, postId);
  }
  if (
    !['pending', 'approved', 'rejected'].includes(submission.state) ||
    (target.kind === 'opening' && !('idempotencyKey' in target))
  )
    return null;
  resumes.set(owner, { approvalId, target, subjectId });
  if (target.kind === 'opening')
    return subjectId
      ? subjectPublicationHref({ locale, subjectId, placeId: target.placeId, kind: 'discussion' })
      : `/${locale}/discussions/new/${encodeURIComponent(target.placeId)}`;
  if (target.kind === 'edit' && submission.draft) return `/${locale}/drafts`;
  const postId = target.kind === 'edit' ? target.postId : target.parentId;
  return threadLocation(locale, { id: target.threadId }, undefined, postId ?? undefined);
}

export function interactiveResume(target: InteractiveTarget, subjectId: string | undefined) {
  const pending = resumes.get(browserSessionOwner.getSnapshot());
  if (!pending) return;
  if ('earlierRevisionId' in pending) {
    if (
      target.kind !== 'edit' ||
      target.threadId !== pending.threadId ||
      target.postId !== pending.postId ||
      pending.earlierRevisionId === target.baseRevisionId
    )
      return;
    return { approvalId: pending.approvalId, earlierRevisionId: pending.earlierRevisionId };
  }
  if (!canResume(target, pending.target)) return;
  if (target.kind === 'opening' && pending.subjectId !== subjectId) return;
  return { approvalId: pending.approvalId, earlierRevisionId: undefined };
}

export function dismissInteractiveResume(approvalId: string) {
  const owner = browserSessionOwner.getSnapshot();
  if (resumes.get(owner)?.approvalId === approvalId) resumes.delete(owner);
}
