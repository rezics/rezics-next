import { subjectCommunityVisitReturn } from '../features/pages/subject-visit-navigation';
import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { FeedActionBar, feedFeedbackEntries } from '../features/feed/action-bar';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { BoardSortNav, type BoardSort } from './board-sort';
import { Byline, fullDateTime, timeText } from './byline';
import { threadLocation, threadTitle } from './thread-href';
import { CopyDiscussionLink } from './copy-discussion-link';
import {
  BoardPinBadge,
  BoardPinPageStatus,
  BoardPinThreadControls,
  boardPinVisitKey,
  useBoardPinPage,
  useBoardPinVisit,
} from './board-pins/controller';
import { productionBoardPinProducer } from './board-pins/producer';
import type { BoardPinProducer, BoardPinSender, BoardPinThread } from './board-pins/contract';
import {
  authorsForCurrentReading,
  boardPinAdviceSelection,
  boardPinThreadIds,
  boardThreadPreview,
  nativePinnedSection,
  ordinaryBoardThreads,
  type BoardFeedThread,
  type BoardFeedAuthors,
  type BoardOpeningCard,
  type BoardThreadPage,
  type CommunityBoardPage,
} from './board-feed-data';
import { captureBoardReadingReturn, disclosedBoardAuthorIds } from './board-reading';
import type { PageAuthors } from '../identity/read';
import {
  boardOpeningReaction,
  boardOpeningMatches,
  type BoardOpeningReactionOrigin,
  type ReceivedBoardOpeningPage,
} from './board-opening';
import {
  boardReturnAnchor,
  boardRowAnchor,
  boardRowReturn,
  boardPreparedSearch,
  boardContinuationSearch,
  boardOrderSearch,
  type BoardPreparedNavigation,
  type BoardRowOccurrence,
} from './board-navigation';
import { ConversationKind } from './conversation-presentation';
import { PostImageGallery } from './post-image-gallery';
import { boardPostPhotos } from './board-feed-data';
import { BoardQuestionBadge, BoardQuestionStatusNav } from './board-question-controls';
import type { BoardQuestionStatus } from './board-question-status';

const consumedContinuationStates = new WeakSet<object>();
let lastObservedHistoryIndex: number | null = null;
const readingIdentities = new WeakMap<object, number>();
let nextReadingIdentity = 0;
function readingIdentity(value: object | null | undefined): number {
  if (!value) return 0;
  let identity = readingIdentities.get(value);
  if (identity === undefined) readingIdentities.set(value, (identity = ++nextReadingIdentity));
  return identity;
}

function ThreadCard({
  thread,
  openingCard,
  authors,
  now,
  pin,
  pinControl,
  signedIn,
  origin,
  occurrence,
  boardReturn,
  questionStatus,
}: {
  thread: BoardFeedThread;
  openingCard?: BoardOpeningCard;
  authors: BoardFeedAuthors;
  now: string;
  pin?: BoardPinThread;
  pinControl?: ReactNode;
  signedIn: boolean;
  origin: BoardOpeningReactionOrigin;
  occurrence: BoardRowOccurrence;
  boardReturn?: string | undefined;
  questionStatus?: BoardQuestionStatus | undefined;
}) {
  const locale = getLocale();
  const available = thread.availability === 'available';
  const canonicalHref = threadLocation(locale, {
    id: openingCard?.target.id ?? thread.id,
    title: available ? threadTitle(thread) : null,
  });
  const href = threadLocation(
    locale,
    {
      id: openingCard?.target.id ?? thread.id,
      title: available ? threadTitle(thread) : null,
    },
    undefined,
    undefined,
    undefined,
    boardReturn,
  );
  const [revealed, setRevealed] = useState(false);
  const photos = useMemo(() => boardPostPhotos(thread, openingCard), [thread, openingCard]);
  const safePreview = boardThreadPreview(thread);
  const revealedPreview = boardThreadPreview(thread, true);
  const textSpoiler = safePreview !== revealedPreview;
  const hasSpoilers = textSpoiler || photos.all.length !== photos.visible.length;
  const preview = revealed ? revealedPreview : safePreview;
  const title = available ? (thread.title ?? preview ?? m.threads_untitled()) : m.thread_post_deleted();
  const openingUnavailable = available && thread.firstPost.availability !== 'available';
  const previewContent: ReactNode =
    preview || openingUnavailable ? (
      <>
        {preview ? (
          <p className="line-clamp-3 max-w-[65ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
            {preview}
          </p>
        ) : null}
        {openingUnavailable ? (
          <p className="text-sm text-muted-foreground">{m.board_feed_opening_unavailable()}</p>
        ) : null}
      </>
    ) : null;
  const comments = openingCard?.comments.state === 'current' ? openingCard.comments : undefined;
  const replyCount = comments?.count;
  const lastActivityAt = comments?.lastActivityAt ?? null;
  const counts = openingCard?.interaction.counts;
  const votesCurrent =
    counts?.state === 'as-of' && counts.values.upvote !== undefined && counts.values.downvote !== undefined;
  const reply =
    openingCard?.actions.reply === 'allowed' || openingCard?.actions.reply === 'sign-in'
      ? { href: `${href}${href.includes('#') ? '' : '#reply'}` }
      : undefined;
  const author = openingCard
    ? openingCard.authors.thread.state === 'available'
      ? openingCard.authors.thread
      : undefined
    : authors?.[thread.authorId];
  const openingAuthor = openingCard?.authors.openingPost;

  return (
    <li
      id={boardRowAnchor(thread.id, occurrence)}
      data-thread-id={thread.id}
      data-board-occurrence={`${occurrence.section}-${occurrence.index}`}
      tabIndex={-1}
      className="min-w-0 rounded-2xl bg-card px-4 py-5 [overflow-wrap:anywhere] sm:px-5"
    >
      <header data-slot="board-thread-meta" className="min-w-0 space-y-2">
        {available ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <ConversationKind kind={thread.kind} />
            {pin?.pinned ? <BoardPinBadge pinned /> : null}
            {questionStatus ? <BoardQuestionBadge status={questionStatus} /> : null}
          </div>
        ) : null}
        <h3 className="min-w-0 max-w-full break-words text-lg leading-snug font-semibold [overflow-wrap:anywhere]">
          <a
            href={href}
            data-slot="board-feed-card"
            className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {title}
          </a>
        </h3>
        {available ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <Byline author={author} createdAt={thread.createdAt} now={now} size="sm" className="min-w-0 max-w-full" />
          </div>
        ) : null}
      </header>
      {available ? (
        <div data-slot="board-thread-content" className="mt-3 min-w-0 max-w-full space-y-3">
          {previewContent}
          {hasSpoilers ? (
            <Button
              type="button"
              variant="ghost"
              className="max-w-full whitespace-normal"
              aria-expanded={revealed}
              onClick={() => setRevealed((value) => !value)}
            >
              {revealed ? m.subject_spoiler_hide() : m.thread_reveal_spoiler()}
            </Button>
          ) : null}
          {thread.firstPost.availability === 'available' &&
          openingAuthor?.state === 'available' &&
          openingAuthor.id !== thread.authorId ? (
            <Byline author={openingAuthor} createdAt={thread.firstPost.createdAt} now={now} size="sm" />
          ) : null}
          <PostImageGallery
            images={revealed ? photos.all : textSpoiler ? [] : photos.visible}
            locale={locale}
            href={href}
          />
          {openingCard?.media.state === 'unavailable' ? (
            <p className="text-sm text-muted-foreground">{m.content_edition_image_unavailable()}</p>
          ) : null}
        </div>
      ) : null}
      <div data-slot="board-thread-actions" className="mt-4 min-w-0 max-w-full border-t border-border pt-3">
        {available ? (
          <FeedActionBar
            locale={locale}
            title={title}
            href={href}
            signedIn={signedIn}
            origin={origin}
            reactionPresentation={openingCard && !votesCurrent ? 'chips' : 'vote'}
            {...(replyCount === undefined ? {} : { replyCount })}
            {...(openingCard ? { reaction: boardOpeningReaction(openingCard, signedIn, origin) } : {})}
            {...(reply ? { reply } : {})}
            replyUnavailable={!!openingCard && !reply}
            publicShareHref={canonicalHref}
            allowGuestOverflow
            overflow={
              <CopyDiscussionLink
                href={canonicalHref}
                extraEntries={
                  signedIn
                    ? []
                    : [
                        { type: 'link', label: m.report_action(), href: websiteSignInHref(canonicalHref) },
                        ...feedFeedbackEntries(locale, false, canonicalHref),
                      ]
                }
              />
            }
          >
            {counts?.state === 'unavailable' ? (
              <span className="text-xs text-muted-foreground">{m.feed_action_votes_unavailable()}</span>
            ) : null}
            {counts?.state === 'as-of' && !votesCurrent
              ? Object.entries(counts.values)
                  .filter(([, value]) => value === 0)
                  .map(([kind]) => {
                    const labels = {
                      upvote: m.reaction_upvote(),
                      downvote: m.reaction_downvote(),
                      like: m.reaction_like(),
                      love: m.reaction_love(),
                      laugh: m.reaction_laugh(),
                      insightful: m.reaction_insightful(),
                      sad: m.reaction_sad(),
                    };
                    return (
                      <span key={kind} className="text-xs text-muted-foreground">
                        {labels[kind as keyof typeof labels]} {new Intl.NumberFormat(locale).format(0)}
                      </span>
                    );
                  })
              : null}
            {pinControl}
            {lastActivityAt ? (
              <time
                dateTime={lastActivityAt}
                title={fullDateTime(lastActivityAt, locale)}
                className="min-w-0 max-w-full text-xs"
              >
                {m.board_thread_last_activity({ time: timeText(lastActivityAt, now, locale) })}
              </time>
            ) : null}
          </FeedActionBar>
        ) : (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <CopyDiscussionLink href={canonicalHref} />
            {pinControl}
          </div>
        )}
      </div>
    </li>
  );
}

/** A community feed composes shared rows, menus and buttons; shadcn has no domain feed or signed continuation. */
type BoardFeedProps = {
  boardId: string;
  sort: BoardSort;
  page: CommunityBoardPage['threads'];
  openingCards?: CommunityBoardPage['openingCards'];
  openingRows?: CommunityBoardPage['openingRows'];
  navigation?: BoardPreparedNavigation;
  reactionOrigin?: BoardOpeningReactionOrigin;
  authors: BoardFeedAuthors;
  now: string;
  cursor?: string;
  questionStatus?: BoardQuestionStatus;
  onOpeningRead?: (page: ReceivedBoardOpeningPage) => void;
  pinProducer?: BoardPinProducer;
  pinSender?: BoardPinSender;
};

function applyBoardPinReading(
  page: BoardThreadPage,
  result: {
    pinnedThreads: readonly unknown[];
    threads: readonly unknown[];
    next: string | null;
    rankRefreshedAt: string | null;
    pinRevision?: string;
    opening?: ReceivedBoardOpeningPage;
  },
): BoardThreadPage {
  const { questions: _questions, ...retained } = page;
  const questions = result.opening?.threads.questions;
  return {
    ...retained,
    pinnedThreads: result.pinnedThreads as BoardThreadPage['pinnedThreads'],
    threads: result.threads as BoardThreadPage['threads'],
    next: result.next,
    rankRefreshedAt: result.rankRefreshedAt,
    ...(result.pinRevision === undefined ? {} : { pinRevision: result.pinRevision }),
    ...(questions === undefined ? {} : { questions }),
  };
}

export function BoardFeed(props: BoardFeedProps) {
  const pinProducer = props.pinProducer ?? productionBoardPinProducer;
  const visit = useBoardPinVisit(props.pinSender);
  const key = boardPinVisitKey({
    boardId: props.boardId,
    sort: props.sort,
    ...(props.cursor === undefined ? {} : { cursor: props.cursor }),
    ...(props.questionStatus === undefined ? {} : { questionStatus: props.questionStatus }),
    producer: pinProducer,
    visit,
  });
  return (
    <BoardFeedVisit
      key={`${key}:${readingIdentity(props.page)}:${readingIdentity(props.openingCards)}:${readingIdentity(props.openingRows)}:${readingIdentity(props.authors)}`}
      {...props}
      pinProducer={pinProducer}
      visit={visit}
    />
  );
}

function BoardFeedVisit({
  boardId,
  sort,
  page,
  openingCards,
  openingRows,
  navigation,
  reactionOrigin,
  authors: initialAuthors,
  now,
  cursor,
  questionStatus,
  onOpeningRead,
  pinProducer,
  visit,
}: BoardFeedProps & {
  pinProducer: BoardPinProducer;
  visit: ReturnType<typeof useBoardPinVisit>;
}) {
  const headingId = useId();
  const pinHeadingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const focusRecoveryTarget = useRef<HTMLDivElement>(null);
  const pinFocusIntent = useRef<{
    threadId: string;
    control: 'toggle' | 'retry' | 'refresh';
  } | null>(null);
  const [focusRecovery, setFocusRecovery] = useState(false);
  const locale = getLocale();
  const location = useLocation();
  const [reading, setReading] = useState(page);
  const [authors, setAuthors] = useState(initialAuthors);
  const [cards, setCards] = useState(openingCards);
  const [rows, setRows] = useState(openingRows);
  const section = useMemo(() => nativePinnedSection(reading.pinnedThreads), [reading.pinnedThreads]);
  const ordinarySource = useMemo(() => ordinaryBoardThreads(reading), [reading]);
  const pinVisitKey = boardPinVisitKey({
    boardId,
    sort,
    ...(cursor === undefined ? {} : { cursor }),
    ...(questionStatus === undefined ? {} : { questionStatus }),
    producer: pinProducer,
    visit,
  });
  const threadIds = useMemo(() => boardPinThreadIds(reading), [reading]);
  const adviceSelection = boardPinAdviceSelection(boardId, reading);
  const pins = useBoardPinPage({
    boardId,
    threadIds,
    sort,
    ...(cursor === undefined ? {} : { cursor }),
    ...(questionStatus === undefined ? {} : { questionStatus }),
    ...(adviceSelection === undefined ? {} : { adviceSelection }),
    producer: pinProducer,
    visit,
    onBoardRead: (result) => {
      const next = applyBoardPinReading(page, result);
      if (result.opening && onOpeningRead) {
        onOpeningRead(result.opening);
        return boardPinAdviceSelection(boardId, next);
      }
      setCards(result.opening?.openingCards);
      setRows(result.opening?.openingRows);
      setReading(next);
      const ordinary = ordinaryBoardThreads(next);
      const ids = disclosedBoardAuthorIds(next.pinnedThreads, ordinary.threads);
      setAuthors((previous) => authorsForCurrentReading(previous, result.authors as PageAuthors | null, ids));
      return boardPinAdviceSelection(boardId, next);
    },
  });
  const ordinary = pins.needsRestart ? { ...ordinarySource, next: null } : ordinarySource;
  const origin: BoardOpeningReactionOrigin = {
    key: `${pinVisitKey}:${reactionOrigin?.key ?? 'unbound'}`,
    reader: reactionOrigin?.reader ?? null,
    isCurrent: () => visit.observation.snapshot() === visit.revision && (reactionOrigin?.isCurrent() ?? true),
  };
  const signedIn = !!pins.sender;
  const returnAddress = captureBoardReadingReturn({
    boardId,
    sort,
    locale,
    ...(subjectCommunityVisitReturn(location.search.returnTo, locale)
      ? { returnTo: subjectCommunityVisitReturn(location.search.returnTo, locale)! }
      : {}),
    ...(cursor === undefined ? {} : { cursor }),
    ...(questionStatus === undefined ? {} : { questionStatus }),
  });
  useLayoutEffect(() => {
    const state = location.state;
    const continuationState = state as unknown as Record<string, unknown>;
    const currentIndex = state.__TSR_index;
    const previousIndex = lastObservedHistoryIndex;
    lastObservedHistoryIndex = currentIndex;
    const returnedAnchor = boardReturnAnchor(location.hash);
    if (returnedAnchor) {
      const returned = document.getElementById(returnedAnchor);
      const legacy = [...(list.current?.querySelectorAll<HTMLElement>('[data-thread-id]') ?? [])].find(
        (row) => `board-thread-${row.dataset.threadId}` === returnedAnchor,
      );
      (returned && list.current?.contains(returned) ? returned : (legacy ?? heading.current))?.focus();
    }
    if (continuationState.__boardNextPage !== true || consumedContinuationStates.has(state)) return;
    if (previousIndex !== null && currentIndex > previousIndex) {
      consumedContinuationStates.add(state);
      heading.current?.focus();
    }
    const browserState = window.history.state;
    if (browserState && typeof browserState === 'object') {
      const current = browserState as Record<string, unknown>;
      if (current.__boardNextPage === true) window.history.replaceState({ ...current, __boardNextPage: false }, '');
    }
  }, [location.state, location.hash]);
  useLayoutEffect(() => {
    const focused = typeof document === 'undefined' ? null : document.activeElement;
    if (!(focused instanceof HTMLElement) || !list.current?.contains(focused)) return;
    const row = focused.closest('[data-thread-id]');
    const id = row?.getAttribute('data-thread-id');
    if (!id || threadIds.includes(id)) return;
    setFocusRecovery(true);
  }, [threadIds]);
  useLayoutEffect(() => {
    const intent = pinFocusIntent.current;
    if (!intent) return;
    const status = pins.rowStatuses[intent.threadId];
    if (pins.state.state === 'preparing' || status?.state === 'submitting') return;
    const row = [...(list.current?.querySelectorAll<HTMLElement>('[data-thread-id]') ?? [])].find(
      (item) => item.dataset.threadId === intent.threadId,
    );
    const control =
      status?.state === 'unknown' || status?.state === 'unavailable'
        ? 'retry'
        : status?.state === 'denied' || status?.state === 'conflict'
          ? 'refresh'
          : intent.control;
    const target =
      row?.querySelector<HTMLElement>(`[data-board-pin-focus="${control}"]`) ??
      row?.querySelector<HTMLElement>('[data-board-pin-focus="toggle"]') ??
      row?.querySelector<HTMLElement>('a[href]');
    pinFocusIntent.current = null;
    if (target) {
      target.focus();
      setFocusRecovery(false);
    } else setFocusRecovery(true);
  }, [pins.state, pins.rowStatuses, pins.needsRestart, reading]);
  useLayoutEffect(() => {
    if (focusRecovery) focusRecoveryTarget.current?.focus();
  }, [focusRecovery]);
  const refreshedAt =
    sort !== 'new' && reading.rankRefreshedAt && !Number.isNaN(Date.parse(reading.rankRefreshedAt))
      ? reading.rankRefreshedAt
      : null;
  const requestSearch = {
    ...boardPreparedSearch(navigation, locale),
    ...(questionStatus === undefined ? {} : { questionStatus }),
  };
  const questionStatuses = useMemo(
    () => new Map(reading.questions?.map(({ threadId, status }) => [threadId, status])),
    [reading.questions],
  );
  const headingText = reading.questions === undefined ? m.board_threads_heading() : m.board_question_heading();
  const guardReadingNavigation = (event: MouseEvent) => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('a')?.getAttribute('href')?.includes('/threads/') &&
      !origin.isCurrent()
    )
      event.preventDefault();
  };
  const beginPinChange = (threadId: string, action: 'pin' | 'unpin') => {
    pinFocusIntent.current = { threadId, control: 'toggle' };
    if (!pins.start(threadId, action)) pinFocusIntent.current = null;
  };
  const retryPinChange = (threadId: string) => {
    pinFocusIntent.current = { threadId, control: 'retry' };
    if (!pins.retry(threadId)) pinFocusIntent.current = null;
  };
  const refreshPinChange = (threadId: string) => {
    pinFocusIntent.current = { threadId, control: 'refresh' };
    pins.refresh();
  };
  const openingCohorts = useMemo(() => {
    if (!rows) return;
    const pinnedIds = new Set(reading.pinnedThreads?.map((pin) => pin.id));
    return {
      pinned: rows.pinnedThreads.filter((card) => card.thread.availability === 'available'),
      ordinary: rows.threads.filter((card) => !pinnedIds.has(card.thread.id)),
    };
  }, [reading.pinnedThreads, rows]);
  const card = (thread: BoardFeedThread, occurrence: BoardRowOccurrence, pinnedRow?: BoardPinThread) => {
    // Pair the supplied occurrence, rather than borrowing the first row with this ID.
    const selected = openingCohorts?.[occurrence.section][occurrence.index];
    const openingCard =
      selected && boardOpeningMatches(selected, thread) ? selected : rows ? undefined : cards?.[thread.id];
    const row =
      pinnedRow ??
      (thread.availability === 'available' && pins.state.state === 'ready'
        ? pins.state.byThreadId.get(thread.id)
        : undefined);
    const rowStatus = pins.rowStatuses[thread.id];
    const reportsHref =
      pins.sender && row?.reportsReadable === true
        ? `/${locale}/boards/${encodeURIComponent(boardId)}/moderation?thread=${encodeURIComponent(thread.id)}`
        : null;
    const pinControl =
      row || rowStatus ? (
        <>
          <BoardPinThreadControls
            discussionTitle={thread.title ?? m.threads_untitled()}
            {...(row === undefined ? {} : { row })}
            management={pins.state.state === 'ready' ? pins.state.management : null}
            sender={pins.sender}
            {...(rowStatus === undefined ? {} : { status: rowStatus })}
            onChange={(action) => beginPinChange(thread.id, action)}
            onRetry={() => retryPinChange(thread.id)}
            onRefresh={() => refreshPinChange(thread.id)}
          />
          {reportsHref && (
            <a href={reportsHref} className={buttonVariants({ size: 'sm', variant: 'ghost' })}>
              {m.moderation_reports_heading()}
            </a>
          )}
        </>
      ) : null;
    return (
      <ThreadCard
        key={`${boardId}:${thread.id}:${occurrence.section}:${occurrence.index}:${thread.availability}`}
        occurrence={occurrence}
        boardReturn={returnAddress ? boardRowReturn(returnAddress, thread.id, occurrence, navigation) : undefined}
        questionStatus={questionStatuses.get(thread.id)}
        thread={thread}
        {...(openingCard ? { openingCard } : {})}
        authors={authors}
        now={now}
        {...(row === undefined ? {} : { pin: row })}
        pinControl={pinControl}
        signedIn={signedIn}
        origin={origin}
      />
    );
  };
  return (
    <section
      ref={list}
      className="min-w-0 space-y-3 [overflow-wrap:anywhere]"
      aria-labelledby={headingId}
      onClick={guardReadingNavigation}
    >
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 ref={heading} id={headingId} tabIndex={-1} className="min-w-0 max-w-full text-lg font-semibold">
          {headingText}
        </h2>
        <div
          data-slot="board-sort-toolbar"
          className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-2"
        >
          <BoardSortNav
            boardId={boardId}
            sort={sort}
            returnTo={requestSearch.returnTo}
            questionStatus={questionStatus}
          />
          {refreshedAt ? (
            <details className="min-w-0 max-w-full text-xs text-muted-foreground sm:max-w-prose">
              <summary className="cursor-pointer content-center rounded-lg px-2 whitespace-normal hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <time dateTime={refreshedAt} title={fullDateTime(refreshedAt, locale)}>
                  {m.board_feed_order_help()}
                </time>
              </summary>
              <p className="px-2 py-2">{m.board_rank_refreshed({ time: timeText(refreshedAt, now, locale) })}</p>
            </details>
          ) : null}
        </div>
      </div>
      {reading.questions === undefined ? null : (
        <BoardQuestionStatusNav boardId={boardId} search={boardOrderSearch(requestSearch, sort)} />
      )}
      {focusRecovery ? (
        <div
          ref={focusRecoveryTarget}
          data-slot="board-pin-focus-recovery"
          role="status"
          tabIndex={-1}
          className="min-w-0 max-w-full text-sm text-muted-foreground"
        >
          {m.board_pin_focus_recovery()}
        </div>
      ) : null}
      {pins.malformed ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2" data-slot="board-reading-malformed" role="status">
          <p className="min-w-0 text-sm text-muted-foreground">{m.board_reading_malformed()}</p>
          <Button type="button" variant="outline" onClick={pins.refresh}>
            {m.board_community_retry()}
          </Button>
        </div>
      ) : (
        <BoardPinPageStatus state={pins.state} onRetry={pins.refresh} />
      )}
      {pins.needsRestart ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2" data-slot="board-reading-restart" role="status">
          <p className="min-w-0 text-sm text-muted-foreground">{m.board_reading_restart_help()}</p>
          <Link
            to="/boards/$id"
            params={{ id: boardId }}
            search={boardOrderSearch(requestSearch, sort)}
            className={buttonVariants({
              variant: 'outline',
              className: 'h-auto min-h-7 max-w-full whitespace-normal',
            })}
          >
            {m.board_reading_restart()}
          </Link>
        </div>
      ) : null}
      {section.state === 'ready' ? (
        <div role="region" aria-labelledby={pinHeadingId} data-slot="board-pin-section" className="min-w-0 space-y-2">
          <p id={pinHeadingId} className="min-w-0 max-w-full text-base font-semibold">
            {m.board_pin_section_heading()}
          </p>
          <ul className="space-y-2">
            {section.threads.map((thread, index) => {
              const fromProducer = pins.state.state === 'ready' ? pins.state.byThreadId.get(thread.id) : undefined;
              return card(
                thread,
                { section: 'pinned', index },
                fromProducer ?? { threadId: thread.id, pinned: true, actions: [] },
              );
            })}
          </ul>
        </div>
      ) : section.state === 'unavailable' ? (
        <BoardPinPageStatus state={{ state: 'unavailable' }} onRetry={pins.refresh} />
      ) : null}
      {ordinary.threads.length ? (
        <ul className="space-y-2">
          {ordinary.threads.map((thread, index) => card(thread, { section: 'ordinary', index }))}
        </ul>
      ) : section.state === 'ready' ? null : (
        <div data-slot="board-feed-empty" className="rounded-2xl bg-muted/40 px-4 py-8 text-center sm:px-6 sm:py-10">
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground sm:text-base">
            {ordinary.next !== null
              ? m.board_threads_page_empty()
              : questionStatus
                ? m.board_question_empty()
                : m.board_threads_empty()}
          </p>
        </div>
      )}
      {ordinary.next !== null ? (
        <nav aria-label={headingText} className="pt-3">
          <Link
            to="/boards/$id"
            params={{ id: boardId }}
            search={boardContinuationSearch(
              { ...requestSearch, ...(sort === 'active' ? {} : { sort }) },
              ordinary.next,
            )}
            state={{ __boardNextPage: true } as never}
            className={buttonVariants({
              variant: 'outline',
              className: 'h-auto min-h-7 w-full max-w-full whitespace-normal',
            })}
          >
            {m.threads_next_page()}
          </Link>
        </nav>
      ) : null}
    </section>
  );
}
