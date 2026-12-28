import { parseDocument } from '@rezics/document';
import { Tombstone } from '@rezics/ui/tombstone';
import { Withheld } from '@rezics/ui/withheld';
import { lazy, Suspense, type ReactNode } from 'react';
import { DocumentBody } from '../document-body';
import { FicPostLink, isFicDocument } from '../library/fic/community/href';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { Byline } from '../threads/byline';
import { PostImageSources } from '../threads/document-image-credit';
import { NativeDocumentImage } from '../threads/document-media';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { revisionDocumentImage } from '../threads/exact-revision-media';
import { threadLocation } from '../threads/thread-href';
import type { Report, ReportTargetValue, ResolvedReportTarget } from './reports-read';
import { isReporterStatusId } from './reporter-status-model';
import { moderationEvidence, type ModerationEvidence } from './target-context';

const FicReview = lazy(() =>
  import('../library/fic/community/moderation').then(({ FicReview }) => ({ default: FicReview })),
);

export type ModerationTarget = ResolvedReportTarget;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function nativeTarget(target: ModerationTarget) {
  const envelope = object(target.value);
  return object(envelope?.[target.kind] ?? envelope);
}

function availablePost(value: Record<string, unknown> | null) {
  return value?.availability === 'available' && !value.removed && value.body ? value : null;
}

// Keep the title subject to the same current target and reader as the evidence.
export function ModerationTargetName({ target, id }: { target: ModerationTarget; id: string }) {
  const session = useSession();
  if (target.kind !== 'thread' || target.key !== 'thread:' + id) return null;
  const evidence = moderationEvidence(target.value);
  if (evidence) {
    if (
      evidence.state !== 'available' ||
      evidence.exact ||
      evidence.kind !== 'thread' ||
      evidence.id !== id ||
      evidence.thread?.id !== id ||
      session.state !== 'signed-in' ||
      session.subject !== evidence.viewerId
    )
      return null;
    return evidence.thread.title ? <bdi>{evidence.thread.title}</bdi> : null;
  }
  const thread = nativeTarget(target);
  return thread?.id === id &&
    thread.availability === 'available' &&
    !thread.removed &&
    typeof thread.title === 'string' &&
    thread.title ? (
    <bdi>{thread.title}</bdi>
  ) : null;
}

/** Use only the current document on screen, never the separately submitted report revision. */
export function reviewedModerationRevision(target: ModerationTarget): string | null {
  const evidence = moderationEvidence(target.value);
  if (evidence) {
    const revision = evidence.post?.revisionId;
    return evidence.state === 'available' &&
      !evidence.exact &&
      evidence.kind === target.kind &&
      `${evidence.kind}:${evidence.id}` === target.key &&
      isReporterStatusId(revision)
      ? revision
      : null;
  }
  const current = nativeTarget(target);
  if (
    !current ||
    current.availability !== 'available' ||
    current.removed ||
    `${target.kind}:${current.id}` !== target.key
  )
    return null;
  const post = target.kind === 'thread' ? availablePost(object(current.firstPost)) : availablePost(current);
  if (!post || (target.kind === 'thread' && post.threadId !== current.id)) return null;
  return readableRevision(post);
}

export function canReviewReportedPost(report: Report, revision: ReportTargetValue | null | undefined) {
  const post = availablePost(object(revision));
  return (
    report.target.kind === 'post' &&
    !!report.revisionId &&
    !!post &&
    post.id === report.target.id &&
    readableRevision(post) === report.revisionId
  );
}

function readableRevision(post: Record<string, unknown>): string | null {
  if (!isReporterStatusId(post.revisionId)) return null;
  try {
    if (typeof post.body !== 'string') parseDocument(post.body);
    return post.revisionId;
  } catch {
    return null;
  }
}

/** A reported thread revision belongs to its opening post, whose ID differs from the thread ID. */
export function reportedContent(report: Report, revision: ReportTargetValue): ReactNode {
  const post = object(revision);
  const opening = report.target.kind === 'thread' && post?.threadId === report.target.id;
  const postId = opening && typeof post?.id === 'string' ? post.id : report.target.id;
  const content = moderationTargetContent({ key: `post:${postId}`, kind: 'post', value: revision });
  const revisionId = report.revisionId;
  if (
    !isReporterStatusId(postId) ||
    !isReporterStatusId(revisionId) ||
    !availablePost(post) ||
    post?.id !== postId ||
    post.revisionId !== revisionId ||
    (report.target.kind !== 'post' && !opening)
  )
    return content;
  return (
    <>
      {content}
      <a
        className="mt-2 flex ui-control w-fit items-center underline underline-offset-4"
        href={exactRevisionHref({ postId, revisionId }, getLocale())}
        target="_blank"
        rel="noopener noreferrer"
      >
        {m.revision_history_open_exact()}
      </a>
    </>
  );
}

/** Production presentation boundary shared by reports, appeals and their canonical stories. */
export function moderationTargetContent(target: ModerationTarget | undefined): ReactNode {
  const evidence = moderationEvidence(target?.value);
  if (evidence) {
    if (target?.kind !== evidence.kind || target.key !== `${evidence.kind}:${evidence.id}`)
      return m.moderation_target_unavailable();
    return <EvidenceContent evidence={evidence} />;
  }
  if (!target?.value || typeof target.value !== 'object') return m.moderation_target_unavailable();
  const resource = nativeTarget(target);
  if (!resource) return m.moderation_target_unavailable();
  if (resource.id !== undefined && target.key !== `${target.kind}:${resource.id}`)
    return m.moderation_target_unavailable();
  if (resource.availability === 'withheld') return withheld();
  if (resource.availability === 'erased' || resource.availability === 'deleted' || resource.removed)
    return erased(target.kind);
  if (resource.availability !== undefined && resource.availability !== 'available')
    return m.moderation_target_unavailable();
  if (target.kind !== 'post') {
    const title = typeof resource.title === 'string' && resource.title ? resource.title : m.threads_untitled();
    const opening = target.kind === 'thread' ? availablePost(object(resource.firstPost)) : null;
    if (!opening || opening.threadId !== resource.id) return title;
    try {
      return (
        <div className="space-y-3">
          <p className="font-medium">{title}</p>
          {typeof opening.body === 'string' ? opening.body : <DocumentBody document={parseDocument(opening.body)} />}
        </div>
      );
    } catch {
      return title;
    }
  }
  const revision =
    resource.revision && typeof resource.revision === 'object'
      ? (resource.revision as Record<string, unknown>)
      : resource;
  if (revision.availability === 'withheld') return withheld();
  if (revision.availability === 'erased' || revision.availability === 'deleted' || revision.removed)
    return erased(target.kind);
  if (revision.availability !== undefined && revision.availability !== 'available')
    return m.moderation_target_unavailable();
  const body = revision.body ?? resource.body;
  try {
    return typeof body === 'string' ? (
      body
    ) : body ? (
      <>
        <DocumentBody document={parseDocument(body)} />
        {isFicDocument(body) && isReporterStatusId(resource.id) && isReporterStatusId(revision.revisionId) ? (
          <Suspense fallback={null}>
            <FicReview postId={resource.id} revisionId={revision.revisionId} />
          </Suspense>
        ) : null}
      </>
    ) : (
      m.moderation_target_unavailable()
    );
  } catch {
    return m.moderation_target_unavailable();
  }
}

function withheld() {
  return <Withheld shape="passage" labels={{ withheld: m.moderation_target_withheld() }} />;
}
function erased(kind: ModerationTarget['kind']) {
  return (
    <Tombstone
      shape={kind === 'post' ? 'post' : 'row'}
      reason="deleted"
      labels={{ deleted: m.moderation_target_deleted() }}
    />
  );
}
function EvidenceContent({ evidence }: { evidence: ModerationEvidence['moderationEvidence'] }) {
  const session = useSession();
  const locale = getLocale();
  if (session.state !== 'unknown' && (session.state !== 'signed-in' || session.subject !== evidence.viewerId))
    return m.moderation_target_unavailable();
  if (evidence.state === 'withheld') return withheld();
  if (evidence.state === 'erased') return erased(evidence.kind);
  if (evidence.state !== 'available') return m.moderation_target_unavailable();
  const post = evidence.post;
  const thread = evidence.thread;
  const postId = evidence.kind === 'post' ? post?.id : undefined;
  // Evidence can belong to a different page of the current thread reader.
  // Keep its anchored identity and let the existing point locator admit that page.
  // Thread and board evidence still link to the thread beginning.
  const destination = thread ? threadLocation(locale, thread, undefined, postId) : undefined;
  return (
    <div className="w-full min-w-0 max-w-prose space-y-3 [overflow-wrap:anywhere]">
      {thread ? (
        <a className="block text-sm underline underline-offset-4" href={destination}>
          {thread.title || m.threads_untitled()}
        </a>
      ) : null}
      {post ? (
        <PostImageSources locale={locale} enabled={post.mediaIds.length > 0} headingLevel={4}>
          <Byline
            historical
            author={evidence.author ?? undefined}
            createdAt={post.revisedAt ?? post.createdAt}
            now={evidence.now}
            size="sm"
          />
          <DocumentBody
            className="mx-0! w-full min-w-0 overflow-x-auto [overflow-wrap:anywhere]"
            document={post.body}
            locale={locale}
            renderImage={(occurrence) => (
              <NativeDocumentImage
                image={revisionDocumentImage(evidence.documentMedia, post, occurrence.mediaId)}
                occurrence={occurrence}
                alt={occurrence.alt}
                locale={locale}
              />
            )}
          />
          {isFicDocument(post.body) ? (
            <>
              <Suspense fallback={null}>
                <FicReview postId={post.id} revisionId={post.revisionId} />
              </Suspense>
              {!evidence.exact && <FicPostLink postId={post.id} />}
            </>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {m.thread_history_licence()}: {post.licence}
          </p>
          {evidence.exact ? (
            <a
              className="inline-flex items-center text-sm underline underline-offset-4"
              href={exactRevisionHref({ postId: post.id, revisionId: post.revisionId }, locale)}
            >
              {m.moderation_reported_revision_label()}
            </a>
          ) : null}
        </PostImageSources>
      ) : null}
    </div>
  );
}
