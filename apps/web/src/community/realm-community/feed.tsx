import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { FeedActionBar } from '../../features/feed/action-bar';
import { FeedResults, type FeedItemPresentation } from '../../features/feed/feed-results';
import { boardOpeningReaction, type BoardOpeningReactionOrigin } from '../../threads/board-opening';
import {
  BoardPinBadge,
  BoardPinThreadControls,
  useBoardPinPage,
  useBoardPinVisit,
} from '../../threads/board-pins/controller';
import { threadCommentsHref, threadLocation } from '../../threads/thread-href';
import type { RealmBoard, RealmHome } from '../space';
import type { RealmBoardRecentThread } from './recent';
import { realmViewHref } from './views';
import { realmDiscussionPinProducer } from './publication-controls';

export type RealmDiscussionOrigin = BoardOpeningReactionOrigin & { signedIn: boolean; publicRealm: boolean };

export function realmDiscussionRow({
  thread,
  locale,
  boardHref,
  publicBoard,
  origin,
  context,
  pinControl,
}: {
  thread: RealmBoardRecentThread;
  locale: string;
  boardHref: string;
  publicBoard: boolean;
  origin: RealmDiscussionOrigin;
  context?: FeedItemPresentation['context'];
  pinControl?: ReactNode;
}) {
  const href = threadLocation(locale, thread, undefined, undefined, undefined, boardHref);
  const title = thread.title ?? m.threads_untitled();
  const compact = context === undefined;
  const shareAllowed = origin.publicRealm && publicBoard && thread.engagement?.actions.share === 'available';
  const canonicalHref = shareAllowed ? threadLocation(locale, thread) : undefined;
  const guardLink = (event: MouseEvent<HTMLLIElement>) => {
    if (event.target instanceof Element && event.target.closest('a') && !origin.isCurrent()) event.preventDefault();
  };
  return {
    title,
    href,
    context,
    'data-thread-id': thread.id,
    primaryLinkDataSlot: compact ? 'realm-board-recent-link' : 'realm-discussion-link',
    ...(compact ? { density: 'compact' as const } : {}),
    onClickCapture: guardLink,
    onAuxClickCapture: guardLink,
    onContextMenuCapture: guardLink,
    railPlacement: 'below',
    preview:
      !compact && thread.preview ? <p className="line-clamp-3 text-muted-foreground">{thread.preview}</p> : undefined,
    actions: (
      <>
        <FeedActionBar
          locale={locale}
          title={title}
          href={href}
          signedIn={origin.signedIn}
          origin={origin}
          layout="engagement"
          reaction={thread.engagement ? boardOpeningReaction(thread.engagement, origin.signedIn, origin) : undefined}
          reply={{ href: threadCommentsHref(href), public: true }}
          replyCount={thread.comments.state === 'current' ? thread.comments : undefined}
          shareUnavailable={!shareAllowed}
          {...(canonicalHref ? { publicShareHref: canonicalHref } : {})}
        />
        {pinControl}
      </>
    ),
  } satisfies FeedItemPresentation & { 'data-thread-id': string };
}

export function RealmDiscussionFeed({
  realm,
  locale,
  path,
  origin,
  onPinsChanged,
}: {
  realm: RealmHome;
  locale: string;
  path: string;
  origin: RealmDiscussionOrigin;
  onPinsChanged?: () => void;
}) {
  const instance = useId();
  const latest = useRef({ realm, generation: 0 });
  if (latest.current.realm !== realm) latest.current = { realm, generation: latest.current.generation + 1 };
  const source = latest.current;
  const sourceOrigin = {
    ...origin,
    key: JSON.stringify([origin.key, instance, source.generation]),
    isCurrent: () => latest.current === source && origin.isCurrent(),
  };
  const discussion = realm.boards.find((board) => board.defaultDiscussion)?.recent;
  const preview = discussion?.state === 'current' ? discussion : null;
  const selected =
    preview?.threads.flatMap((thread) =>
      thread.sourceRevisionId
        ? [{ threadId: thread.id, placeId: realm.id, sourceRevisionId: thread.sourceRevisionId }]
        : [],
    ) ?? [];
  const pinVisit = useBoardPinVisit();
  const pins = useBoardPinPage({
    boardId: realm.id,
    threadIds: selected.map(({ threadId }) => threadId),
    ...(onPinsChanged && preview?.pinRevision && selected.length === preview.threads.length
      ? { adviceSelection: { selected, pinRevision: preview.pinRevision } }
      : {}),
    producer: realmDiscussionPinProducer,
    visit: pinVisit,
    sourceCurrent: sourceOrigin.isCurrent,
    ...(onPinsChanged ? { onApplied: onPinsChanged } : {}),
  });
  const pinOrder = new Map(
    preview?.threads.flatMap((thread, index) => (thread.pinned ? [[thread.id, index] as const] : [])),
  );
  const rows = realm.boards
    .flatMap((board) =>
      board.recent?.state === 'current' ? board.recent.threads.map((thread) => ({ board, thread })) : [],
    )
    .sort(
      (a, b) =>
        (pinOrder.get(a.thread.id) ?? Number.MAX_SAFE_INTEGER) -
          (pinOrder.get(b.thread.id) ?? Number.MAX_SAFE_INTEGER) ||
        (b.thread.createdAt ?? '').localeCompare(a.thread.createdAt ?? ''),
    );
  const unavailable =
    Boolean(realm.unavailableBoards) || realm.boards.some((board) => board.recent?.state !== 'current');
  const partial =
    Boolean(realm.boardNext) ||
    realm.boards.some((board) => board.recent?.state === 'current' && !board.recent.complete);
  const home = realmViewHref(path, 'home');
  const categories = realmViewHref(path, 'categories');
  const canBrowsePublicDiscussions =
    !partial &&
    !unavailable &&
    origin.publicRealm &&
    realm.boards.some((board) => board.purpose === 'discussion' && board.visibility === 'published');
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const heading = m.realm_board_recent();
  const unavailableMessage = m.realm_board_recent_unavailable();

  function itemPresentation({ board, thread }: { board: RealmBoard; thread: RealmBoardRecentThread }) {
    const boardHref = home;
    const date = thread.createdAt && Date.parse(thread.createdAt);
    const pinRow =
      board.defaultDiscussion && pins.state.state === 'ready' ? pins.state.byThreadId.get(thread.id) : undefined;
    const pinStatus = pins.rowStatuses[thread.id];
    return realmDiscussionRow({
      thread,
      locale,
      boardHref,
      publicBoard: board.visibility === 'published',
      origin: sourceOrigin,
      pinControl:
        pinStatus || (pinRow && pins.state.state === 'ready' && pins.state.management === 'allowed') ? (
          <BoardPinThreadControls
            discussionTitle={thread.title ?? m.threads_untitled()}
            {...(pinRow ? { row: pinRow } : {})}
            {...(pinStatus ? { status: pinStatus } : {})}
            management={pins.state.state === 'ready' ? pins.state.management : null}
            sender={pins.sender}
            onChange={(action) => pins.start(thread.id, action)}
            onRetry={() => pins.retry(thread.id)}
            onRefresh={() => onPinsChanged?.()}
          />
        ) : null,
      context: (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {board.defaultDiscussion && <BoardPinBadge pinned={thread.pinned === true} />}
          {typeof date === 'number' && Number.isFinite(date) ? (
            <time dateTime={thread.createdAt}>{dates.format(date)}</time>
          ) : null}
        </div>
      ),
    });
  }

  return (
    <div data-slot="realm-discussion-feed" className="min-w-0 space-y-3">
      <h2 className="text-lg font-semibold">{heading}</h2>
      <FeedResults
        regionLabel={heading}
        listAs="ol"
        itemHeadingLevel={3}
        emptyHeadingLevel={3}
        result={{
          state: 'ready',
          items: rows,
          hasNext: partial,
          availability: { state: unavailable ? (rows.length ? 'partial' : 'unavailable') : 'complete' },
        }}
        messages={{
          loading: m.home_feed_loading(),
          empty: m.realm_board_recent_empty(),
          partial: unavailableMessage,
          sparse: unavailableMessage,
          retry: m.library_follow_retry(),
          restart: m.home_feed_restart(),
          failure: {
            request: unavailableMessage,
            auth: unavailableMessage,
            denied: unavailableMessage,
            closed: unavailableMessage,
            cursor: unavailableMessage,
            deadline: unavailableMessage,
            unavailable: unavailableMessage,
          },
        }}
        getItemKey={({ thread }) => thread.id}
        itemPresentation={itemPresentation}
        emptyActions={
          canBrowsePublicDiscussions ? (
            <a href={categories} className={cn(buttonVariants({ variant: 'outline' }), 'pointer-coarse:min-h-11')}>
              {m.realm_view_categories()}
            </a>
          ) : undefined
        }
        nextControl={
          partial ? (
            <a
              href={categories}
              className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
            >
              {m.realm_view_categories()}
            </a>
          ) : undefined
        }
      />
    </div>
  );
}
