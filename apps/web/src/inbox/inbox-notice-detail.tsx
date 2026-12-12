import type { NoticeInboxItem } from '@rezics/client';
import type { MouseEventHandler, ReactNode, Ref } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { inboxOpenHref, inboxTargetContext, type InboxPageQuery, type InboxSelection } from './inbox-read';
import { InboxNoticeActorVisual, inboxNoticeActorPresentation } from './inbox-notice-actor';
import type { InboxContentPort } from './ports/content';
import { inboxNoticeSummary } from './notice-summary';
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
      className={buttonVariants({ variant: 'link', className: 'h-auto min-h-11 w-fit max-w-full whitespace-normal' })}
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

/** Present only the actor, current context and destination admitted with this native notice. */
export function InboxNoticeDetailView({
  notice,
  selection,
  cursor,
  kind,
  content,
  acknowledgement,
  continuationRef,
  onBack,
}: {
  notice: NoticeInboxItem;
  selection: InboxSelection;
  cursor?: string;
  kind?: InboxPageQuery['kind'];
  content: InboxContentPort;
  acknowledgement?: ReactNode;
  continuationRef?: Ref<HTMLAnchorElement>;
  onBack?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  const destination = inboxOpenHref(notice, content.threadHref);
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
  const context = inboxTargetContext(notice.target);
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
        <article className="grid min-w-0 gap-5">
          <div className="min-w-0 wrap-anywhere">
            <header className="max-w-prose">
              <h1
                id="inbox-notice-heading"
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight wrap-anywhere"
              >
                {inboxNoticeSummary(notice)}
              </h1>
              <div className="mt-5 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
                <div className="flex min-w-0 items-center gap-3">
                  <InboxNoticeActorVisual
                    presentation={actorPresentation}
                    size="default"
                    avatarClassName="shrink-0"
                    fallbackClassName="mt-1 shrink-0 text-muted-foreground"
                    notice={notice}
                  />
                  <div className="min-w-0">
                    <p className="wrap-anywhere font-medium">{actorPresentation.label}</p>
                    {actorPresentation.handle ? (
                      <p className="wrap-anywhere text-sm text-muted-foreground">@{actorPresentation.handle}</p>
                    ) : actorPresentation.unavailable ? (
                      <p role="status" className="text-sm text-muted-foreground">
                        {m.inbox_notice_actor_unavailable()}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{m.inbox_notice_event_time()}</p>
                  <time className="wrap-anywhere text-sm text-muted-foreground" dateTime={notice.createdAt}>
                    {timeLabel}
                  </time>
                </div>
              </div>
            </header>

            <section className="mt-5 max-w-prose">
              <h2 className="text-sm font-semibold text-muted-foreground">{m.inbox_notice_context()}</h2>
              {notice.target.state === 'available' && context ? (
                <p className="mt-2 wrap-anywhere leading-relaxed">{context}</p>
              ) : (
                <p role="status" className="mt-2 text-sm text-muted-foreground">
                  {m.inbox_notice_target_unavailable()}
                </p>
              )}
            </section>
          </div>

          <div className="min-w-0 space-y-5">
            <section
              aria-label={m.inbox_notice_destination()}
              className="flex min-w-0 flex-wrap items-start gap-2 border-y py-4"
            >
              {acknowledgement}
              {destination ? (
                <a
                  ref={continuationRef}
                  href={destination}
                  className={buttonVariants({ className: 'h-auto min-h-11 max-w-full whitespace-normal' })}
                >
                  <ArrowRight aria-hidden="true" className="shrink-0 rtl:rotate-180" />
                  <span className="min-w-0 wrap-anywhere">{m.inbox_notice_open_destination()}</span>
                </a>
              ) : (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.inbox_notice_destination_unavailable()}
                </p>
              )}
            </section>
            {reason ? (
              <section className="max-w-prose text-sm">
                <h2 className="font-semibold">{m.inbox_notice_reason_heading()}</h2>
                <div className="mt-2 leading-relaxed">
                  <InboxNoticeReason reason={reason} />
                </div>
              </section>
            ) : null}
          </div>
        </article>
      </div>
    </section>
  );
}
