import { ArrowDownIcon, RefreshCwIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import type { QueryKey } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { formatConversationReplyCount, type ConversationActivityDisplay } from '../activity';
import type { LoadedThreadPage } from '../thread-page';
import { useThreadActivityCurrent } from './current';

/** Presentation only: the existing page reader owns admission, session retirement and refresh. */
export function ThreadActivity({
  activity,
  replyAccess,
  firstAnchor,
  current,
  onRetry,
  isCurrent,
  queryKey,
  publication,
}: {
  firstAnchor?: string | undefined;
  activity: ConversationActivityDisplay | undefined;
  replyAccess?: 'denied' | 'unavailable' | undefined;
  current: boolean;
  onRetry: () => Promise<unknown>;
  isCurrent: () => boolean;
  queryKey?: QueryKey | undefined;
  publication?: Partial<Pick<LoadedThreadPage, 'thread' | 'posts'>>;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const locale = getLocale();
  const options = { locale };
  const activityCurrent = useThreadActivityCurrent(publication ?? activity, queryKey);
  const visible = current && activityCurrent && !pending && !failed ? activity : undefined;

  // The opening appears on every native page. It cannot establish that a reply is readable.
  const openingId = publication?.thread?.firstPost.id;
  const page = publication?.posts;
  const canRecheckPage =
    current &&
    (activityCurrent || pending) &&
    activity?.state === 'current' &&
    openingId !== undefined &&
    page !== undefined &&
    (!page.next || !page.posts.some((post) => post.id !== openingId && post.availability === 'available'));

  // Only a current page can request this recovery. Its activity may belong to a different viewer.
  const canRetry = current || !!replyAccess;
  async function retry() {
    if (inFlight.current || !canRetry || !isCurrent()) return;
    inFlight.current = true;
    setPending(true);
    setFailed(false);
    try {
      await onRetry();
    } catch {
      if (isCurrent()) setFailed(true);
    } finally {
      inFlight.current = false;
      if (isCurrent()) setPending(false);
    }
  }

  const count = visible?.state === 'current' ? visible.count : undefined;
  const label = count ? (
    <>
      <span aria-hidden={count.kind === 'lower-bound'}>
        {m.board_thread_replies({ count: formatConversationReplyCount(count, locale) }, options)}
      </span>
      {count.kind === 'lower-bound' && (
        <span className="sr-only">
          {m.board_thread_replies_lower_bound({ count: new Intl.NumberFormat(locale).format(count.value) }, options)}
        </span>
      )}
    </>
  ) : (
    m.thread_posts_heading()
  );
  const jump =
    firstAnchor && current ? (
      <a
        className="ui-touch-target inline-flex items-center gap-1 rounded-sm text-base font-semibold text-foreground tabular-nums underline-offset-4 hover:underline"
        href={`#${firstAnchor}`}
        aria-description={m.rw_discussion_first_reply()}
        title={m.rw_discussion_first_reply()}
      >
        {label}
        <ArrowDownIcon className="size-4" aria-hidden />
      </a>
    ) : null;
  return (
    <div
      data-slot="thread-activity"
      data-state={visible?.state ?? 'unavailable'}
      className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-sm text-muted-foreground"
    >
      <div role="status" aria-atomic="true" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        {pending && canRetry ? (
          m.thread_activity_refreshing({}, options)
        ) : visible?.state === 'current' ? (
          <>
            {jump ?? <span className="text-base font-semibold text-foreground tabular-nums">{label}</span>}
            {visible.lastActivityAt !== null ? (
              <time dateTime={visible.lastActivityAt} className="sr-only">
                {m.board_thread_last_activity(
                  {
                    time: new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'long',
                      timeZone: 'UTC',
                    }).format(new Date(visible.lastActivityAt)),
                  },
                  options,
                )}
              </time>
            ) : null}
          </>
        ) : (
          <>
            {jump}
            {current || !replyAccess ? m.board_thread_activity_unavailable({}, options) : null}
          </>
        )}
        {!pending && replyAccess ? (
          <span>
            {replyAccess === 'denied'
              ? m.thread_reading_reply_denied({}, options)
              : m.thread_reading_participation_unavailable({}, options)}
          </span>
        ) : null}
      </div>
      {visible?.state !== 'current' || canRecheckPage || replyAccess ? (
        <Button
          type="button"
          variant={replyAccess ? 'outline' : 'ghost'}
          size={replyAccess ? 'sm' : 'icon-sm'}
          className={replyAccess ? 'ui-control-sm h-auto max-w-full whitespace-normal' : 'ui-touch-target rounded-full'}
          title={m.thread_answer_refresh({}, options)}
          aria-busy={pending}
          disabled={!canRetry || pending}
          onClick={() => void retry()}
        >
          <RefreshCwIcon aria-hidden="true" className="size-4" />
          <span className={replyAccess ? undefined : 'sr-only'}>{m.thread_answer_refresh({}, options)}</span>
        </Button>
      ) : null}
    </div>
  );
}
