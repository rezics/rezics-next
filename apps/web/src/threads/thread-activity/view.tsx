import { RefreshCwIcon } from 'lucide-react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useMemo, useRef, useState, type RefObject } from 'react';
import type { QueryKey } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentActionMenu } from '@rezics/ui/content-actions';
import type { MenuEntry } from '@rezics/ui/menu';
import { FeedActionBar } from '../../features/feed/action-bar';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { ConversationActivityDisplay } from '../activity';
import type { LoadedThreadPage } from '../thread-page';
import { useThreadActivityCurrent } from './current';

/** Presentation only: the existing page reader owns admission, session retirement and refresh. */
export function useThreadActivity({
  activity,
  replyAccess,
  interrupted,
  locked,
  revision,
  current,
  onRetry,
  isCurrent,
  queryKey,
  publication,
}: {
  revision: string;
  activity: ConversationActivityDisplay | undefined;
  replyAccess?: 'denied' | 'unavailable' | undefined;
  interrupted?: object | undefined;
  locked?: boolean;
  current: boolean;
  onRetry: () => Promise<unknown>;
  isCurrent: () => boolean;
  queryKey?: QueryKey | undefined;
  publication?: Partial<Pick<LoadedThreadPage, 'thread' | 'posts'>>;
}) {
  // Keep the observation and retry slot outside post menus and action-bar remounts.
  const visit = useMemo(() => ({ inFlight: false }), [revision]);
  const [retryState, setRetryState] = useState<{ visit: typeof visit; failed: boolean; automatic?: boolean }>();
  const pending = retryState?.visit === visit && !retryState.failed;
  const failed = retryState?.visit === visit && retryState.failed;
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
    (locked || !page.next || !page.posts.some((post) => post.id !== openingId && post.availability === 'available'));

  // Only a current page can request this recovery. Its activity may belong to a different viewer.
  const canRetry = current || !!replyAccess;
  async function retry(automatic = false) {
    if (visit.inFlight || !canRetry || !isCurrent()) return;
    visit.inFlight = true;
    setRetryState({ visit, failed: false, automatic });
    try {
      await onRetry();
      if (isCurrent()) setRetryState(undefined);
    } catch {
      if (isCurrent()) setRetryState({ visit, failed: true });
    } finally {
      visit.inFlight = false;
    }
  }

  // A public fallback can finish before the member response arrives. Limit
  // recovery across reader replacements, not just one response revision.
  const checked = useRef<object>(null);
  const restoring = !!interrupted && checked.current !== interrupted && replyAccess === 'unavailable';
  useVisibleRead(visit, restoring ? 0 : null, () => {
    if (!interrupted || !restoring || !isCurrent()) return;
    checked.current = interrupted;
    void retry(true);
  });

  const count = visible?.state === 'current' ? visible.count : undefined;
  const lastActivityAt = visible?.state === 'current' ? visible.lastActivityAt : null;
  const refreshEntry: MenuEntry | undefined =
    canRecheckPage && visible?.state === 'current' && !replyAccess
      ? {
          type: 'item',
          label: m.thread_answer_refresh({}, options),
          icon: <RefreshCwIcon />,
          onSelect: () => void retry(),
        }
      : undefined;
  const refreshLabel = replyAccess
    ? m.thread_answer_refresh({}, options)
    : m.thread_activity_refresh_count({}, options);
  const feedback = (
    <div
      data-slot="thread-activity"
      data-state={visible?.state ?? 'unavailable'}
      className={
        pending || replyAccess || visible?.state !== 'current'
          ? 'order-last flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground'
          : 'contents'
      }
    >
      {lastActivityAt ? (
        <time dateTime={lastActivityAt} className="sr-only">
          {m.board_thread_last_activity(
            {
              time: new Intl.DateTimeFormat(locale, {
                dateStyle: 'medium',
                timeStyle: 'long',
                timeZone: 'UTC',
              }).format(new Date(lastActivityAt)),
            },
            options,
          )}
        </time>
      ) : null}
      {pending && canRetry
        ? m.thread_activity_refreshing({}, options)
        : !count && (current || !replyAccess)
          ? m.board_thread_activity_unavailable({}, options)
          : null}
      {!pending && !restoring && replyAccess ? (
        <span>
          {replyAccess === 'denied'
            ? m.thread_reading_reply_denied({}, options)
            : m.thread_reading_participation_unavailable({}, options)}
        </span>
      ) : null}
      {!restoring && !(pending && retryState?.automatic) && (visible?.state !== 'current' || replyAccess) ? (
        <Button
          type="button"
          variant={replyAccess ? 'outline' : 'ghost'}
          size="sm"
          className="ui-control-sm"
          aria-busy={pending}
          disabled={!canRetry || pending}
          onClick={(event) => {
            // A replacement can remove Refresh. Preserve focus on its owning post or empty-page region.
            const control = event.currentTarget;
            if (control.ownerDocument.activeElement === control) {
              control.closest<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true });
            }
            void retry();
          }}
        >
          <RefreshCwIcon aria-hidden="true" className="size-4" />
          {refreshLabel}
        </Button>
      ) : null}
    </div>
  );
  return (firstAnchor?: string) => ({
    refreshEntry,
    replyCount: count,
    reply: { public: true as const, href: firstAnchor && current ? `#${firstAnchor}` : undefined, activity: feedback },
  });
}

export type OpeningActions = ReturnType<ReturnType<typeof useThreadActivity>> & {
  erasureEntry: MenuEntry | undefined;
  menuButton: RefObject<HTMLButtonElement | null>;
};

/** A sparse page or a removed opening still owns the same activity and recovery. */
export function UnavailableOpeningActions({
  actions,
  signedIn,
  onCopyLink,
}: {
  actions: OpeningActions;
  signedIn: boolean;
  onCopyLink?: (() => void) | undefined;
}) {
  const entries: MenuEntry[] = [];
  if (onCopyLink) entries.push({ type: 'item', label: m.thread_content_copy_link(), onSelect: onCopyLink });
  if (actions.refreshEntry) entries.push(actions.refreshEntry);
  if (actions.erasureEntry) entries.push(actions.erasureEntry);
  return (
    <FeedActionBar
      locale={getLocale()}
      title={m.threads_untitled()}
      signedIn={signedIn}
      layout="detail"
      reply={actions.reply}
      replyCount={actions.replyCount}
      overflow={
        entries.length ? (
          <ContentActionMenu
            title={m.thread_content_more_actions()}
            triggerRef={actions.menuButton}
            entries={entries}
            closeOnNavigation
          />
        ) : null
      }
    />
  );
}
