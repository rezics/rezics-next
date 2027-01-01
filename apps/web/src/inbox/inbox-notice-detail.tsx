import type { NoticeInboxItem } from '@rezics/client';
import type { MouseEventHandler, ReactNode, Ref } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { inboxOpenHref, inboxTargetContext, type InboxPageQuery, type InboxSelection } from './inbox-read';
import { InboxActorLabel, InboxNoticeActorVisual, inboxNoticeActorPresentation } from './inbox-notice-actor';
import type { InboxContentPort } from './ports/content';
import { inboxNoticeSummary, noticeDiscussionTitle, noticePlace } from './notice-summary';
import { inboxLinkVisit } from './inbox-return';
import { inboxNoticeDateFormat } from './notice-time';
import { InboxNoticeReason, inboxNoticeReason } from './notice-reason';

function inboxNoticeBackHref(selection: InboxSelection, cursor?: string, kind?: InboxPageQuery['kind']): string {
  const query = new URLSearchParams({ selection });
  if (kind !== undefined) query.set('kind', kind);
  if (cursor !== undefined) query.set('cursor', cursor);
  return localizeHref(`/inbox?${query.toString()}`);
}

export function InboxNoticeBackLink({
  ref,
  onBack,
  selection,
  cursor,
  kind,
}: {
  ref?: Ref<HTMLAnchorElement> | undefined;
  onBack?: MouseEventHandler<HTMLAnchorElement> | undefined;
  selection: InboxSelection;
  cursor?: string | undefined;
  kind?: InboxPageQuery['kind'];
}) {
  return (
    <a
      ref={ref}
      onClick={onBack}
      href={inboxNoticeBackHref(selection, cursor, kind)}
      className={buttonVariants({
        variant: 'link',
        className: 'h-auto min-h-11 min-w-11 w-fit max-w-full whitespace-normal',
      })}
    >
      <ArrowLeft aria-hidden="true" className="shrink-0 rtl:rotate-180" />
      <span className="min-w-0 wrap-anywhere">{m.inbox_notice_back()}</span>
    </a>
  );
}

export function inboxNoticeDetailHref(noticeId: string, { selection, kind, cursor }: InboxPageQuery): string {
  const query = new URLSearchParams({ noticeId, selection });
  if (kind !== undefined) query.set('kind', kind);
  if (cursor !== undefined) query.set('cursor', cursor);
  return localizeHref(`/inbox/notice?${query.toString()}`);
}

function destinationLabel(notice: NoticeInboxItem) {
  switch (notice.actions.open?.kind) {
    case 'thread_post':
      if (notice.actions.open.revisionId) return m.exact_revision_heading();
      return notice.kind === 'reply' || notice.kind === 'thread_watch'
        ? m.inbox_notice_open_reply()
        : m.inbox_notice_open_post();
    case 'thread':
      return m.inbox_notice_open_discussion();
    case 'report_outcome':
      return m.inbox_notice_open_report();
    case 'moderation_decision':
      return m.inbox_notice_open_decision();
    case 'subject':
      return m.inbox_notice_open_subject();
    default:
      return m.inbox_notice_open_destination();
  }
}

/** Present only the actor, current context and destination admitted with this native notice. */
export function InboxNoticeDetailView({
  notice,
  selection,
  cursor,
  kind,
  content,
  acknowledgement,
  confirmed,
  conversationMute,
  continuationRef,
  onOpen,
  onBack,
}: {
  notice: NoticeInboxItem;
  selection: InboxSelection;
  cursor?: string;
  kind?: InboxPageQuery['kind'];
  content: InboxContentPort;
  acknowledgement?: ReactNode;
  confirmed?: boolean;
  conversationMute?: ReactNode;
  continuationRef?: Ref<HTMLAnchorElement>;
  onOpen?: (href: string) => void;
  onBack?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  const destination = inboxOpenHref(notice, content.threadHref);
  const open = notice.actions.open;
  const currentPost = destination && open?.kind === 'thread_post' && open.revisionId
    ? content.threadHref(getLocale(), { id: open.threadId, title: notice.target.threadTitle, postId: open.postId })
    : undefined;
  const actor = notice.actor;
  const actorPresentation = inboxNoticeActorPresentation(
    {
      actor,
      actorId: actor.state === 'available' ? actor.accountId : null,
      kind: notice.kind,
      reportId: notice.reportId,
    },
    content.initials,
  );
  const title = noticeDiscussionTitle(notice);
  const context =
    title || !notice.target.threadTitle?.trim()
      ? noticePlace(notice.target, content.realmReference)
      : inboxTargetContext(notice.target);
  const summary = inboxNoticeSummary(notice);
  const reason = inboxNoticeReason(notice, !!destination);
  const date = new Date(notice.createdAt);
  const timeLabel = Number.isFinite(date.getTime())
    ? inboxNoticeDateFormat(getLocale()).format(date)
    : notice.createdAt;

  return (
    <section aria-labelledby="inbox-notice-heading" className="min-w-0">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
        <InboxNoticeBackLink
          onBack={onBack}
          ref={destination ? undefined : continuationRef}
          selection={selection}
          cursor={cursor}
          kind={kind}
        />
        <article className="grid min-w-0 gap-4">
          <div className="min-w-0 wrap-anywhere">
            <header className="max-w-prose">
              <h1
                id="inbox-notice-heading"
                className="font-display text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl"
              >
                {title ?? summary}
              </h1>
              {context && context !== summary ? (
                <p className="mt-1 leading-relaxed">
                  <span className="sr-only">{m.inbox_notice_context()} </span>
                  <bdi>{context}</bdi>
                </p>
              ) : !context && notice.target.state === 'withheld' ? (
                <p role="status" className="mt-1 text-sm text-muted-foreground">
                  {m.inbox_notice_target_unavailable()}
                </p>
              ) : null}
              <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <div className="flex min-w-0 items-center gap-3">
                  <InboxNoticeActorVisual
                    presentation={actorPresentation}
                    avatarClassName="shrink-0"
                    fallbackClassName="mt-1 shrink-0 text-muted-foreground"
                    notice={notice}
                  />
                  <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 wrap-anywhere">
                    <span>
                      <InboxActorLabel actor={actorPresentation} />
                    </span>
                    {title ? <span className="text-sm text-muted-foreground">{summary}</span> : null}
                    {notice.target.state === 'available' && notice.target.publishedByDelegate && (
                      <span className="text-sm text-muted-foreground">{m.publishing_byline()}</span>
                    )}
                  </p>
                </div>
                <time className="wrap-anywhere text-sm text-muted-foreground" dateTime={notice.createdAt}>
                  <span className="sr-only">{m.inbox_notice_event_time()} </span>
                  {timeLabel}
                </time>
                <span role="status" className="text-sm text-muted-foreground">
                  {confirmed
                    ? m.inbox_notice_marked_seen()
                    : notice.unread
                      ? m.inbox_notice_unread()
                      : m.inbox_notice_read()}
                </span>
              </div>
            </header>
          </div>

          <div className="min-w-0 space-y-4">
            {destination || acknowledgement || context ? (
              <section
                aria-label={m.inbox_notice_destination()}
                className="flex min-w-0 flex-wrap items-center gap-2 border-b pb-4"
              >
                {destination ? (
                  <a
                    ref={continuationRef}
                    href={destination}
                    onClick={inboxLinkVisit(destination, onOpen)}
                    className={buttonVariants({ className: 'h-auto min-h-11 min-w-11 max-w-full whitespace-normal' })}
                  >
                    <span className="min-w-0 wrap-anywhere">{destinationLabel(notice)}</span>
                    <ArrowRight aria-hidden="true" className="shrink-0 rtl:rotate-180" />
                  </a>
                ) : context ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.inbox_notice_destination_unavailable()}
                  </p>
                ) : null}
                {currentPost && (
                  <a
                    href={currentPost}
                    onClick={inboxLinkVisit(currentPost, onOpen)}
                    className={buttonVariants({ variant: 'link', className: 'h-auto min-h-11 max-w-full whitespace-normal' })}
                  >
                    {m.exact_revision_open_post()}
                  </a>
                )}
                {acknowledgement}
              </section>
            ) : null}
            {reason ? (
              <section className="max-w-prose text-sm">
                <h2 className="font-semibold">
                  {reason.preference ? m.inbox_notification_preferences() : m.inbox_notice_reason_heading()}
                </h2>
                <div className="mt-1 leading-relaxed text-muted-foreground">
                  <InboxNoticeReason reason={reason} onOpen={onOpen}>
                    {conversationMute}
                  </InboxNoticeReason>
                </div>
              </section>
            ) : null}
          </div>
        </article>
      </div>
    </section>
  );
}
