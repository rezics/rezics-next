import type { NoticeInboxItem } from '@rezics/client';
import type { ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, Bell, ExternalLink, Flag, Gavel, MessageCircleReply } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { inboxOpenHref, inboxTargetContext, type InboxPageQuery, type InboxSelection } from './inbox-read';
import { InboxNoticeActorVisual, inboxNoticeActorPresentation } from './inbox-notice-actor';
import type { InboxContentPort } from './ports/content';
import { inboxNoticeSummary } from './notice-summary';
import { InboxNoticeReason, inboxNoticeReason } from './notice-reason';

export function inboxNoticeBackHref(selection: InboxSelection, cursor?: string, kind?: InboxPageQuery['kind']): string {
  const query = new URLSearchParams({ selection });
  if (kind !== undefined) query.set('kind', kind);
  if (cursor !== undefined) query.set('cursor', cursor);
  return localizeHref(`/inbox?${query.toString()}`);
}

export function inboxNoticeDetailHref(noticeId: string, { selection, kind, cursor }: InboxPageQuery): string {
  const query = new URLSearchParams({ noticeId, selection });
  if (kind !== undefined) query.set('kind', kind);
  if (cursor !== undefined) query.set('cursor', cursor);
  return localizeHref(`/inbox/notice?${query.toString()}`);
}

function eventKind(notice: NoticeInboxItem) {
  if (notice.reportId) return <Flag aria-hidden="true" size={18} />;
  if (notice.kind === 'moderation_decision') return <Gavel aria-hidden="true" size={18} />;
  if (notice.kind === 'thread_watch' || notice.kind === 'board_activity') return <Bell aria-hidden="true" size={18} />;
  return <MessageCircleReply aria-hidden="true" size={18} />;
}

function eventDate(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(getLocale(), { dateStyle: 'full', timeStyle: 'long' }).format(new Date(timestamp))
    : value;
}

/** Present only the actor, current context and destination admitted with this native notice. */
export function InboxNoticeDetailView({
  notice,
  selection,
  cursor,
  kind,
  content,
  acknowledgement,
}: {
  notice: NoticeInboxItem;
  selection: InboxSelection;
  cursor?: string;
  kind?: InboxPageQuery['kind'];
  content: InboxContentPort;
  acknowledgement?: ReactNode;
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

  return (
    <main aria-labelledby="inbox-notice-heading" className="min-h-screen w-full bg-background">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <Button
          variant="link"
          className="h-auto min-h-7 w-fit max-w-full whitespace-normal"
          nativeButton={false}
          render={<a href={inboxNoticeBackHref(selection, cursor, kind)} />}
        >
          <ArrowLeft aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 wrap-anywhere">{m.inbox_notice_back()}</span>
        </Button>
        <article className="grid min-w-0 gap-6 rounded-xl border border-border p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:gap-10">
          <div className="min-w-0 wrap-anywhere">
            <header className="max-w-prose">
              <p className="text-sm font-medium text-muted-foreground">{m.inbox_notice_detail_heading()}</p>
              <h1
                id="inbox-notice-heading"
                className="mt-2 font-display text-3xl font-semibold tracking-tight wrap-anywhere"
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
                    fallback={eventKind(notice)}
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
                    {eventDate(notice.createdAt)}
                  </time>
                </div>
              </div>
            </header>

            <section className="mt-7 max-w-prose border-s-2 border-border ps-4">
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
            {acknowledgement}
            <section
              aria-label={m.inbox_notice_destination()}
              className="grid min-w-0 content-start gap-3 rounded-xl border border-border bg-muted/40 p-4 sm:p-5"
            >
              <h2 className="text-base font-semibold wrap-anywhere">{m.inbox_notice_destination()}</h2>
              {destination ? (
                <Button
                  className="h-auto min-h-7 w-full max-w-full whitespace-normal"
                  nativeButton={false}
                  render={<a href={destination} />}
                >
                  <ExternalLink aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{m.inbox_notice_open_destination()}</span>
                </Button>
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
    </main>
  );
}
