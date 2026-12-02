import type { BoardPageResponse } from '@rezics/client';
import { boardCommunitySource } from './board-community-source';
import { validBoardPinRevision } from './board-pins/contract';
import { matchesBoardQuestionStatus, receiveBoardQuestions, type BoardQuestionStatus } from './board-question-status';

const unavailableReactionCounts = Object.freeze({});

export type BoardOpeningCard = BoardPageResponse['threads'][number];
export type BoardOpeningReactionOrigin = Readonly<{
  key: string;
  reader: string | null;
  isCurrent(): boolean;
}>;
type AvailableAuthor = Extract<BoardOpeningCard['authors']['thread'], { state: 'available' }>;

function visibleBoardThreadIds(threads: readonly BoardOpeningCard['thread'][]): ReadonlySet<string> {
  return new Set(
    threads.flatMap((thread) =>
      thread.availability === 'available' && thread.firstPost.availability === 'available' ? [thread.id] : [],
    ),
  );
}

function retainOpeningCard(card: BoardOpeningCard): BoardOpeningCard {
  const counts = card.interaction.counts;
  const comments = card.comments;
  return {
    ...card,
    actions: { ...card.actions },
    interaction: {
      ...card.interaction,
      target: { ...card.interaction.target },
      counts:
        counts.state === 'as-of'
          ? { ...counts, values: { ...counts.values }, source: { ...counts.source } }
          : { ...counts },
      viewer: { ...card.interaction.viewer },
    },
    comments:
      comments.state === 'current'
        ? { ...comments, count: { ...comments.count }, source: { ...comments.source } }
        : { ...comments },
  };
}

/** Exact source pairing survives route serialization without replacing duplicate occurrences by ID. */
export function boardOpeningMatches(card: BoardOpeningCard, thread: BoardOpeningCard['thread']): boolean {
  const source = card.thread;
  return (
    card.target.id === thread.id &&
    card.target.boardId === thread.boardId &&
    source.id === thread.id &&
    source.boardId === thread.boardId &&
    source.firstPost.id === thread.firstPost.id &&
    source.securityRevision === thread.securityRevision &&
    source.availability === thread.availability &&
    source.firstPost.availability === thread.firstPost.availability &&
    (source.firstPost.availability !== 'available' ||
      thread.firstPost.availability !== 'available' ||
      (source.firstPost.revisionId === thread.firstPost.revisionId &&
        source.firstPost.sha256 === thread.firstPost.sha256 &&
        source.firstPost.securityRevision === thread.firstPost.securityRevision))
  );
}

/** One supplied response, one replacing page. No identity or media enrichment. */
export function receiveBoardOpeningPage(response: BoardPageResponse, now = new Date().toISOString()) {
  const openingRows = {
    pinnedThreads: response.pinnedThreads.map(retainOpeningCard),
    threads: response.threads.map(retainOpeningCard),
  };
  const openingCards: Record<string, BoardOpeningCard> = {};
  const authors: Record<string, AvailableAuthor> = {};
  for (const card of [...openingRows.pinnedThreads, ...openingRows.threads]) {
    // The initial pin observation wins an overlapping ordinary identity.
    if (Object.hasOwn(openingCards, card.thread.id)) continue;
    const selected = card;
    openingCards[selected.thread.id] = selected;
    if (selected.thread.availability !== 'available') continue;
    for (const author of [selected.authors.thread, selected.authors.openingPost])
      if (author.state === 'available') authors[author.id] ??= author;
  }
  // BoardPageResponse is the installed root contract. Keep its observed generation intact;
  // a malformed HTTP response is rejected instead of opening an unbound pin-management visit.
  const pinRevision = response.pinRevision;
  if (!validBoardPinRevision(pinRevision)) throw new Error('Invalid Board page pin revision');
  const questions = receiveBoardQuestions(
    response.questions,
    visibleBoardThreadIds(
      [...openingRows.pinnedThreads, ...openingRows.threads].flatMap(({ thread }) =>
        thread.boardId === response.board.id && thread.kind === 'discussion' ? [thread] : [],
      ),
    ),
  );
  return {
    board: response.board,
    community: boardCommunitySource(response.board),
    openingCards,
    openingRows,
    viewer: response.viewer,
    actions: response.actions,
    threads: {
      pinnedThreads: response.pinnedThreads.map((card) => card.thread),
      threads: response.threads.map((card) => card.thread),
      next: response.next,
      rankRefreshedAt: response.rankRefreshedAt,
      pinRevision,
      ...(questions === undefined ? {} : { questions }),
    },
    authors,
    now,
  };
}

export type ReceivedBoardOpeningPage = ReturnType<typeof receiveBoardOpeningPage>;

export function boardOpeningMatchesQuestionStatus(
  page: ReceivedBoardOpeningPage,
  expected: BoardQuestionStatus | undefined,
): boolean {
  if (expected === undefined) return true;
  const rows = visibleBoardThreadIds([...page.threads.pinnedThreads, ...page.threads.threads]);
  return matchesBoardQuestionStatus(page.threads.questions, expected, rows.size);
}

/** Advice never opens a signed-in mutation slot without the reaction owner's reconciliation contract. */
export function boardOpeningReaction(
  card: Pick<BoardOpeningCard, 'interaction' | 'actions'>,
  signedIn: boolean,
  origin: BoardOpeningReactionOrigin,
) {
  const counts = card.interaction.counts;
  const admitted =
    signedIn &&
    card.actions.react === 'allowed' &&
    card.interaction.viewer.state === 'current' &&
    origin.reader !== null &&
    origin.isCurrent();
  return {
    target: card.interaction.target,
    // Keep the retained map identity so a row rerender preserves the settled point read.
    counts: counts.state === 'as-of' ? counts.values : unavailableReactionCounts,
    completeCounts: false,
    value: card.interaction.viewer.state === 'current' ? card.interaction.viewer.reaction : null,
    personalReady: admitted,
    signInAllowed: card.actions.react === 'sign-in',
    settleWithRead: admitted,
    reactionOrigin: { ...origin },
    ...(counts.state === 'as-of' ? { sourceWatermark: { ...counts.source } } : {}),
  };
}
