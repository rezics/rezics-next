import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { attachedDocumentPhotoAlts, documentText, documentTextWithoutSpoilers, parseDocument } from '@rezics/document';
import type { InteractiveSubmission, InteractiveSummary } from '@rezics/operations/interactive-post';
import { DisclosureSection, NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ActivityTime } from '@rezics/ui/relative-time';
import { useLayoutEffect, useRef, useState } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { threadLocation } from '../../threads/thread-href';
import { InteractivePlayer } from '../player';
import { ReviewCover } from './cover';
import { Decision } from './decision';
import { inspectable } from './management';
import { useReview, useReviewRead } from './session';
import { stateTitle } from './state';
import { CodePages, SourceFiles, type Preview } from './source';

export function Detail({ approvalId }: { approvalId: string }) {
  const { call, role, accountId, current } = useReview();
  const run = useOperationAdmission('interactive_post.admission', undefined, true);
  const [saved, receipt] = useState<InteractiveSummary>();
  const notice = useRef<HTMLParagraphElement>(null);
  async function read(signal: AbortSignal) {
    const submission = await call('inspect', { approvalId, role }, { signal });
    if (submission.approvalId !== approvalId || !inspectable(role, accountId, submission))
      throw new Error('Unexpected interactive submission');
    const body = parseDocument(submission.body);
    const alt =
      submission.coverImageId &&
      attachedDocumentPhotoAlts(body.doc, submission.mediaIds ?? [], false).get(submission.coverImageId);
    return { submission, text: documentTextWithoutSpoilers(body), full: documentText(body), alt };
  }
  const record = useReviewRead(approvalId, read);
  useLayoutEffect(() => {
    if (saved) notice.current?.focus();
  }, [saved]);
  const data = record.value;
  const launch: Preview | undefined =
    data &&
    (role === 'author'
      ? { purpose: 'author', packageVersionId: data.submission.packageVersionId }
      : { purpose: 'review', approvalId });

  return (
    <>
      {saved && (
        <p ref={notice} tabIndex={-1} role="status" className="font-medium">
          {m.studio_interactive_saved({ state: stateTitle(saved.state) })}
        </p>
      )}
      {record.notice}
      {data && launch && (
        <>
          <Summary submission={data.submission} announced={saved?.version === data.submission.version} />
          <section key={'text-' + data.submission.version} className="grid min-w-0 gap-2 border-t pt-4">
            <h2 className="text-lg font-semibold">{m.studio_interactive_text()}</h2>
            <p dir="auto" className="whitespace-pre-wrap">
              {data.text}
            </p>
            {data.full !== data.text && (
              <NativeDisclosure label={m.subject_spoiler_show()}>
                <p dir="auto" className="whitespace-pre-wrap">
                  {data.full}
                </p>
              </NativeDisclosure>
            )}
          </section>
          <div key={data.submission.version} className="min-w-0 divide-y border-y">
            {run === 'available' && ['pending', 'approved', 'published'].includes(data.submission.state) && (
              <div className="grid min-w-0">
                <InteractivePlayer
                  launch={launch}
                  byteCount={data.submission.output.byteCount}
                  title={data.submission.title ?? undefined}
                />
              </div>
            )}
            {role === 'reviewer' && data.submission.coverImageId && (
              <ReviewCover
                approvalId={approvalId}
                expectedVersion={data.submission.version}
                alt={data.alt || m.subject_cover()}
              />
            )}
            <SourceFiles submission={data.submission} launch={launch} />
            <References submission={data.submission} />
          </div>
          <Decision
            submission={data.submission}
            refresh={record.refresh}
            saved={(result) => {
              receipt(result);
              record.refresh();
            }}
            refuse={record.refuse}
            inspect={async (signal) => {
              const next = await read(signal);
              const fresh = next.submission;
              if (
                fresh.packageVersionId !== data.submission.packageVersionId ||
                fresh.authorId !== data.submission.authorId ||
                fresh.version < data.submission.version
              )
                throw new Error('Unexpected submission version');
              if (!signal.aborted && current()) {
                receipt(undefined);
                record.replace(next);
              }
              return fresh;
            }}
          />
        </>
      )}
    </>
  );
}

function Summary({ submission, announced }: { submission: InteractiveSubmission; announced: boolean }) {
  const { target, placeId, postId, revisionId, authorId, state, licence, reason } = submission;
  const locale = getLocale();
  const destination =
    target.kind === 'opening'
      ? m.own_drafts_opening()
      : target.kind === 'reply'
        ? m.own_drafts_reply()
        : submission.draft
          ? m.creator_editions_draft()
          : m.thread_content_edit();
  const context =
    target.kind === 'reply'
      ? threadLocation(locale, { id: target.threadId }, undefined, target.parentId ?? undefined)
      : target.kind === 'edit' && !submission.draft
        ? exactRevisionHref({ postId: target.postId, revisionId: target.baseRevisionId }, locale)
        : undefined;

  return (
    <header className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        {!announced && <span className="font-semibold">{stateTitle(state)}</span>}
        <span className="text-muted-foreground">
          {announced && m.av_updated() + ' '}
          <ActivityTime value={submission.updatedAt} locale={locale} inspect />
        </span>
      </div>
      <PageHeading>
        <bdi>{submission.title || submission.excerpt || m.threads_untitled()}</bdi>
      </PageHeading>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {context ? (
          <a className="ui-touch-target font-medium text-foreground underline underline-offset-4" href={context}>
            {destination}
          </a>
        ) : (
          <span>{destination}</span>
        )}
        <span>
          {placeId === PAGE_GLOBAL_CONTEXT ? (
            m.subject_discussion_global()
          ) : (
            <>
              {m.music_context_place()} <ResourceIdentifier label={m.music_context_place()} value={placeId} />
            </>
          )}
        </span>
        <span>
          {m.realm_question_author()} <ResourceIdentifier label={m.realm_question_author()} value={authorId} />
        </span>
        <span>
          {m.candidate_licence()} <bdi>{licence}</bdi>
        </span>
        {postId && revisionId && (
          <a
            href={exactRevisionHref({ postId, revisionId }, locale)}
            className="ui-touch-target font-medium text-foreground underline underline-offset-4"
          >
            {m.studio_interactive_published_revision()}
          </a>
        )}
      </div>
      {reason && (
        <div className="grid min-w-0 gap-1 border-s-2 ps-3">
          <h2 className="text-sm font-semibold">{m.moderation_reason_label()}</h2>
          <p dir="auto" className="whitespace-pre-wrap">
            {reason}
          </p>
        </div>
      )}
    </header>
  );
}

function References({ submission }: { submission: InteractiveSubmission }) {
  const [open, toggle] = useState(false);
  const { target, source, output, coverImageId, subjectId, subjectIds, mediaIds } = submission;
  const subjects = new Set([...(subjectId ? [subjectId] : []), ...(subjectIds ?? [])]);
  return (
    <DisclosureSection
      label={m.draft_preview_technical_details()}
      hint={m.creator_editions_version({ version: submission.version })}
      onToggle={(event) => toggle(event.currentTarget.open)}
    >
      {open && (
        <div className="grid min-w-0 gap-3">
          <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
            <IdentifierDetail label={m.studio_interactive_submission()} value={submission.approvalId} />
            <IdentifierDetail label={m.studio_interactive_package()} value={submission.packageVersionId} />
            <IdentifierDetail label={m.knowledge_history_source_digest()} value={source.sha256} />
            <IdentifierDetail label={m.studio_interactive_output()} value={output.sha256} />
            <IdentifierDetail label={m.own_drafts_thread()} value={submission.threadId} />
            {target.kind === 'reply' && target.parentId && (
              <IdentifierDetail label={m.conversation_reply()} value={target.parentId} />
            )}
            {target.kind === 'edit' && (
              <>
                <IdentifierDetail label={m.studio_revision_post()} value={target.postId} />
                <IdentifierDetail label={m.studio_revision_id()} value={target.baseRevisionId} />
              </>
            )}
            {coverImageId && <IdentifierDetail label={m.subject_cover()} value={coverImageId} />}
            {[...subjects].map((id) => (
              <IdentifierDetail key={id} label={m.draft_preview_subject_id()} value={id} />
            ))}
            {mediaIds?.map((id) => (
              <IdentifierDetail key={id} label={m.thread_inspection_media()} value={id} />
            ))}
          </dl>
          <CodePages
            bytes={new TextEncoder().encode(JSON.stringify(submission.body))}
            label={m.studio_interactive_text() + ' · JSON'}
          />
        </div>
      )}
    </DisclosureSection>
  );
}
