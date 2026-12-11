import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { FeedActionBar } from '../../features/feed/action-bar';
import { ThreadCardMenu } from '../../features/feed/thread-card-menu';
import { FeedResults, type FeedItemPresentation } from '../../features/feed/feed-results';
import type { VerificationConfig } from '../../report/turnstile';
import { boardOpeningReaction, type BoardOpeningReactionOrigin } from '../../threads/board-opening';
import {
  BoardPinBadge,
  BoardPinThreadControls,
  useBoardPinPage,
  useBoardPinVisit,
} from '../../threads/board-pins/controller';
import { threadCommentsHref, threadLocation } from '../../threads/thread-href';
import type { RealmHome } from '../realm-page-model';
import type { RealmBoardRecentThread } from './recent';
import { realmViewHref } from './views';
import { realmDiscussionsHref } from './discussion-address';
import { useDiscoveryNavigation } from './discovery-navigation';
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
  verification,
}: {
  thread: RealmBoardRecentThread;
  locale: string;
  boardHref: string;
  publicBoard: boolean;
  origin: RealmDiscussionOrigin;
  context?: FeedItemPresentation['context'];
  pinControl?: ReactNode;
  verification?: VerificationConfig;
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
        allowGuestOverflow
        overflow={
          <ThreadCardMenu
            threadId={thread.id}
            title={title}
            href={href}
            origin={origin}
            reader={origin.reader}
            {...(canonicalHref ? { shareHref: canonicalHref } : {})}
            {...(verification ? { verification } : {})}
          />
        }
        moderation={pinControl}
      />
    ),
  } satisfies FeedItemPresentation & { 'data-thread-id': string };
}

export function RealmDiscussionFeed({
  realm,
  locale,
  path,
  origin,
  onPinsChanged,
  verification,
}: {
  realm: RealmHome;
  locale: string;
  path: string;
  origin: RealmDiscussionOrigin;
  onPinsChanged?: () => void;
  verification?: VerificationConfig;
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
  const discussion = realm.discussions;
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
  const rows = preview?.threads ?? [];
  const unavailable = discussion?.state !== 'current';
  const partial = preview?.complete === false;
  const home = realmViewHref(path, 'home');
  const categories = realmViewHref(path, 'categories');
  const navigation = useDiscoveryNavigation(JSON.stringify([realm.id, origin.reader]), sourceOrigin.isCurrent);
  const canBrowsePublicDiscussions = !partial && !unavailable && origin.publicRealm;
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const heading = m.realm_board_recent();
  const unavailableMessage = m.realm_board_recent_unavailable();

  function itemPresentation(thread: RealmBoardRecentThread) {
    const boardHref = home;
    const date = thread.createdAt && Date.parse(thread.createdAt);
    const pinRow = pins.state.state === 'ready' ? pins.state.byThreadId.get(thread.id) : undefined;
    const pinStatus = pins.rowStatuses[thread.id];
    return realmDiscussionRow({
      thread,
      locale,
      boardHref,
      publicBoard: origin.publicRealm,
      origin: sourceOrigin,
      ...(verification ? { verification } : {}),
      pinControl:
        pinStatus || (pinRow && pins.state.state === 'ready' && pins.state.management === 'allowed') ? (
          <BoardPinThreadControls
            menu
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
          <BoardPinBadge pinned={thread.pinned === true} />
          {typeof date === 'number' && Number.isFinite(date) ? (
            <time dateTime={thread.createdAt}>{dates.format(date)}</time>
          ) : null}
        </div>
      ),
    });
  }

  return (
    <div ref={navigation.root} data-slot="realm-discussion-feed" className="min-w-0 space-y-3">
      <h2 tabIndex={-1} data-history-return-heading className="text-lg font-semibold">
        {heading}
      </h2>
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
          sparse: m.board_threads_page_empty(),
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
        getItemKey={(thread) => thread.id}
        itemPresentation={itemPresentation}
        emptyActions={
          canBrowsePublicDiscussions ? (
            <a
              href={categories}
              onClick={navigation.guard}
              className={cn(buttonVariants({ variant: 'outline' }), 'pointer-coarse:min-h-11')}
            >
              {m.realm_view_categories()}
            </a>
          ) : undefined
        }
        nextControl={
          partial ? (
            <a
              href={realmDiscussionsHref(locale, realm.id)}
              data-history-return-key="all-discussions"
              onClick={navigation.visit}
              onAuxClick={navigation.guard}
              onContextMenu={navigation.guard}
              className={cn(buttonVariants({ variant: 'outline' }), 'w-full pointer-coarse:min-h-11')}
            >
              {m.rw_discover_all()}
            </a>
          ) : undefined
        }
      />
    </div>
  );
}
