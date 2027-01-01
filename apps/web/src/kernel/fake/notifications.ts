import { SESSION_HEADER } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import type { FakeRoute } from '../fake-modules.ts';
import { authoredReadingPage, prepareLinkedDiscussion } from './thread-reading-page';
import { interfaceRealmAddress, interfaceRealmId, interfaceRealmTitle } from './realm-home-interface';
import type { ReadingPage } from '../../threads/thread-page';
import { pendingDecisionId } from './moderation-decisions';
import { nativeInboxEnvelope } from '../../inbox/inbox-decode';
import { inboxPageSearch } from '../../inbox/route-search';
import { INBOX_PAGE_SIZE } from '../../inbox/inbox-work';
import type { ReporterStatus } from '../../moderation/reporter-status-model';
import recordedAccounts from '../recorded/accounts.json';
import recordedPosts from '../recorded/thread-posts.json';
import recordedThread from '../recorded/thread.json';

export const inboxStoryRecipient = '01a17a3b-0884-721b-91ef-d7ffd7bb58f6';
export type ReplyOpening = 'discussion-lost' | 'interrupted' | 'expired-position';
let inboxVisit: {
  fixture: string;
  reportTargetAvailable: boolean;
  replyWithdrawn: boolean;
  opening: ReplyOpening | undefined;
  attempted: boolean;
} | null = null;

export function prepareInboxVisit(fixture: string, opening?: ReplyOpening) {
  const visit = {
    fixture,
    reportTargetAvailable: fixture !== 'report-unavailable',
    replyWithdrawn: false,
    opening,
    attempted: false,
  };
  inboxVisit = visit;
  resetInboxTriageStory();
  return () => {
    if (inboxVisit !== visit) return;
    inboxVisit = null;
    resetInboxTriageStory();
  };
}

function storyFixture(request: Request): string | null {
  const context = (globalThis as typeof globalThis & { __rezicsStoryContext?: { url: string } }).__rezicsStoryContext;
  return (
    (context ? new URL(context.url, request.url).searchParams.get('fixture') : null) ?? inboxVisit?.fixture ?? null
  );
}

const accountRoute = /^\/v1\/accounts\/[^/]+\/notifications(?:\/count)?$/;
const storyActor = '01a17a3b-0884-721b-91ef-d7ffd7bb58f0';
const storyThread = '01a17a3b-0884-721b-91ef-d7ffd7bb58f1';
const storyPost = '01a17a3b-0884-721b-91ef-d7ffd7bb58f2';
const storyReport = '01a17a3b-0884-721b-91ef-d7ffd7bb58f3';
const storyTransaction = '01a17a3b-0884-721b-91ef-d7ffd7bb58f4';
const storyBoard = '01a17a3b-0884-721b-91ef-d7ffd7bb58f7';
const ownReport: ReporterStatus = {
  id: storyReport,
  target: { kind: 'post', id: storyPost },
  revisionId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f6',
  reason: 'spam',
  evidence: 'Repeated advertising in this discussion.',
  reporterId: storyActor,
  createdAt: '2026-10-27T08:00:00.000Z',
  outcome: 'actioned',
  resolvedAt: '2026-10-28T08:00:00.000Z',
  targetAvailability: 'available',
};
function availableActor(accountId: string) {
  const actor = recordedAccounts.accounts.find((account) => account.id === accountId);
  return {
    state: 'available' as const,
    accountId,
    displayName: actor?.displayName ?? 'Momo',
    handle: actor?.handle ?? 'momo',
    avatar: null,
    avatarUrl: null,
    automated: false,
  };
}
const withheldActor = {
  state: 'withheld' as const,
  displayName: 'Former or unavailable account' as const,
  handle: null,
  avatar: null,
  avatarUrl: null,
};
const systemActor = {
  state: 'system' as const,
  displayName: 'Moderation team' as const,
  handle: null,
  avatar: null,
  avatarUrl: null,
};
const withheldTarget = {
  state: 'withheld' as const,
  threadId: null,
  postId: null,
  boardId: null,
  threadTitle: null,
  boardTitle: null,
};

function composeNotice(
  item: {
    id: string;
    kind:
      | 'reply'
      | 'mention'
      | 'moderation_decision'
      | 'thread_watch'
      | 'publication_activity'
      | 'answer_change'
      | 'status_change'
      | 'discussion_view';
    createdAt: string;
    actorId: string | null;
    threadId: string | null;
    postId: string | null;
    decisionId: string | null;
    reportId: string | null;
    unread: boolean;
    publishedByDelegate?: true;
    actorState?: 'available' | 'withheld' | 'system';
    threadTitle?: string;
    summary?: string;
  },
  accountId: string,
) {
  const report = item.kind === 'moderation_decision' && item.reportId;
  if (report && inboxVisit?.reportTargetAvailable) {
    item = { ...item, threadId: storyThread, postId: storyPost };
  }
  const decision = item.kind === 'moderation_decision' && item.decisionId;
  const board = item.kind === 'publication_activity';
  const open = report
    ? { kind: 'report_outcome' as const, reportId: item.reportId! }
    : decision
      ? { kind: 'moderation_decision' as const, decisionId: item.decisionId! }
      : item.threadId && item.postId
        ? { kind: 'thread_post' as const, threadId: item.threadId, postId: item.postId,
            ...(item.kind === 'answer_change' ? { revisionId: recordedReply.revisionId } : {}) }
        : board && item.threadId
          ? { kind: 'thread' as const, threadId: item.threadId }
          : null;
  const { actorState, threadTitle, publishedByDelegate, ...wire } = item;
  const actor =
    actorState === 'withheld' || (!item.actorId && actorState !== 'system' && item.kind !== 'moderation_decision')
      ? withheldActor
      : item.actorId
        ? availableActor(item.actorId)
        : systemActor;
  return {
    ...wire,
    actor,
    target: item.threadId
      ? {
          state: 'available' as const,
          threadId: item.threadId,
          postId: item.postId,
          ...((item.kind === 'reply' || item.kind === 'thread_watch') && { place: { kind: 'global' as const } }),
          ...(['answer_change', 'status_change', 'discussion_view'].includes(item.kind) && {
            place: {
              kind: 'realm' as const,
              id: interfaceRealmId,
              title: interfaceRealmTitle,
              address: interfaceRealmAddress,
            },
          }),
          ...(item.kind === 'status_change' && { status: 'Fixed' }),
          ...(publishedByDelegate ? { publishedByDelegate } : {}),
          boardId: board ? storyBoard : null,
          threadTitle: threadTitle ?? (item.threadId === storyThread ? 'Reading together' : 'Current discussion'),
          boardTitle: board ? 'Books' : null,
        }
      : withheldTarget,
    summary:
      item.summary ??
      (item.kind === 'moderation_decision'
        ? report
          ? 'your report was actioned'
          : 'a moderation outcome was recorded'
        : summaries[item.kind]),
    actions: {
      open,
      markSeen: { method: 'POST' as const, path: `/v1/accounts/${accountId}/notifications/${item.id}:markSeen` },
    },
  };
}

export const largeInboxNoticeCount = 247;
const largeInboxTopics = [
  'Reading together',
  'Translations we compared at the library',
  'Notes from a winter reading group and the passages that changed when we read them aloud',
  'New editions and their illustrations',
  'Letters from B-612',
  'The book club’s next meeting',
  'How do you keep track of borrowed copies?',
  'Library hours this weekend',
];
const activities = [
  [0, 'reply'],
  [1, 'mention'],
  [2, 'publication_activity'],
  [0, 'mention'],
  [3, 'thread_watch'],
  [4, 'reply'],
  [5, 'publication_activity'],
  [3, 'reply'],
  [6, 'mention'],
  [7, 'thread_watch'],
] as const;
const summaries = {
  reply: 'replied in a discussion',
  mention: 'mentioned you',
  thread_watch: 'new activity in a watched discussion',
  publication_activity: 'new discussion in a watched place',
  answer_change: 'accepted an answer',
  status_change: 'changed the discussion status',
  discussion_view: 'new match for a saved view',
};
const storyId = (value: number) => `01a17a3b-0884-721b-91ef-${value.toString(16).padStart(12, '0')}`;
export const recordedReply = recordedPosts.posts.find((post) => post.parentId === recordedThread.thread.firstPost.id)!;
const replyTarget = {
  actorId: recordedReply.authorId,
  threadId: recordedReply.threadId,
  threadTitle: recordedThread.thread.title,
  postId: recordedReply.id,
};
// This old notice names a post that has left the recorded discussion before the reader arrives.
export const withdrawnReplyId = storyId(40_127);

const largeInboxRows = Array.from(
  { length: largeInboxNoticeCount - 2 },
  (_, index): Parameters<typeof composeNotice>[0] => {
    const [topic, kind] = activities[index % activities.length]!;
    // Page two of Unread replies includes the recorded pair and another same-title discussion.
    if (index === 120 || index === 121 || index === 122) {
      const otherReply = recordedPosts.posts.find(
        (post) => post.id !== recordedThread.thread.firstPost.id && post.id !== recordedReply.id,
      )!;
      return {
        ...replyTarget,
        ...(index === 121 ? { postId: otherReply.id, actorId: otherReply.authorId } : {}),
        ...(index === 122 ? { threadId: storyId(31_000), postId: storyId(41_000) } : {}),
        id: storyId(20_000 + index),
        kind: 'reply',
        summary: summaries.reply,
        createdAt: new Date(Date.UTC(2026, 10, 26, 18, 0, 0, 900) - (index - 120) * 300).toISOString(),
        decisionId: null,
        reportId: null,
        unread: true,
      };
    }
    return {
      id: storyId(20_000 + index),
      kind,
      summary: summaries[kind],
      createdAt: new Date(Date.UTC(2026, 10, 30, 12) - index * 45 * 60_000).toISOString(),
      actorId: index % 7 === 6 ? null : index % 2 ? storyActor : recordedAccounts.accounts[0]!.id,
      threadId: storyId(30_000 + topic + Math.floor(index / activities.length) * activities.length),
      postId: storyId(40_000 + index),
      decisionId: null,
      reportId: null,
      unread: index % 3 !== 2,
      threadTitle: largeInboxTopics[topic]!,
      // A grouped arrival and a read reply two screens into page two open actual recorded posts.
      ...(index === 0 ? replyTarget : {}),
      ...(index === 3
        ? { ...replyTarget, postId: recordedThread.thread.firstPost.id, actorId: recordedThread.thread.authorId }
        : {}),
      ...(index === 29 ? { ...replyTarget, kind: 'reply', summary: summaries.reply } : {}),
      ...(index === 127 ? { ...replyTarget, postId: withdrawnReplyId } : {}),
    };
  },
);

// More than one mixed page precedes the watched replies. Two posts by the same
// author land in the same second on page two of Unread → Watched replies.
const watchRows = Array.from({ length: 45 }, (_, index): Parameters<typeof composeNotice>[0] => {
  const kind = index < 21 ? (index % 2 ? 'reply' : 'mention') : 'thread_watch';
  const post =
    index === 41
      ? recordedReply
      : index === 42
        ? recordedPosts.posts.find(
            (candidate) => candidate.id !== recordedThread.thread.firstPost.id && candidate.id !== recordedReply.id,
          )
        : undefined;
  return {
    id: storyId(85_000 + index),
    kind,
    createdAt: new Date(
      Date.UTC(2026, 10, 29, 15, 0, 0, 900) - (index === 42 ? 41 : index) * 60_000 - (index === 42 ? 100 : 0),
    ).toISOString(),
    unread: true,
    summary: summaries[kind],
    decisionId: null,
    reportId: null,
    actorId: post?.authorId ?? (index % 2 ? storyActor : recordedAccounts.accounts[0]!.id),
    postId: post?.id ?? storyId(86_000 + index),
    threadId: post?.threadId ?? storyId(87_000 + Math.floor(index / 2)),
    threadTitle: post
      ? recordedThread.thread.title
      : largeInboxTopics[Math.floor(index / 2) % largeInboxTopics.length]!,
  };
});

export const reportTitle = 'Page numbers missing in shared lists';
const fixtureRows = {
  'discussion-alerts': (['status_change', 'answer_change', 'discussion_view'] as const).map((kind, index) => ({
    ...replyTarget,
    threadTitle: reportTitle,
    id: storyId(80_000 + index),
    kind,
    actorId: recordedThread.thread.authorId,
    postId: kind === 'answer_change' ? recordedReply.id : recordedThread.thread.firstPost.id,
    createdAt: new Date(Date.parse('2026-11-03T09:45:00.000Z') - 86_400_000 * index).toISOString(),
    decisionId: null,
    reportId: null,
    unread: index < 2,
  })),
  mixed: [
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5801',
      kind: 'reply' as const,
      createdAt: '2026-10-29T09:45:00.000Z',
      ...replyTarget,
      publishedByDelegate: true as const,
      decisionId: null,
      reportId: null,
      unread: true,
    },
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5802',
      kind: 'moderation_decision' as const,
      createdAt: '2026-10-28T08:00:00.000Z',
      actorId: null,
      threadId: null,
      postId: null,
      decisionId: null,
      reportId: storyReport,
      unread: true,
    },
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5803',
      kind: 'moderation_decision' as const,
      createdAt: '2026-10-01T09:30:00.000Z',
      actorId: null,
      threadId: null,
      postId: null,
      decisionId: pendingDecisionId,
      summary: 'your content was taken down',
      reportId: null,
      unread: false,
    },
  ],
  unavailable: [
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5804',
      kind: 'moderation_decision' as const,
      createdAt: '2026-10-29T09:45:00.000Z',
      actorId: null,
      threadId: null,
      postId: null,
      decisionId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f5',
      reportId: null,
      unread: false,
    },
  ],
  many: [
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5805',
      kind: 'reply' as const,
      createdAt: '2026-10-29T09:45:00.000Z',
      actorId: storyActor,
      threadId: storyThread,
      postId: storyPost,
      decisionId: null,
      reportId: null,
      unread: true,
    },
  ],
  'thread-watch': [
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5811',
      kind: 'thread_watch' as const,
      createdAt: '2026-11-04T10:00:00.000Z',
      actorId: storyActor,
      threadId: storyThread,
      postId: storyPost,
      decisionId: null,
      reportId: null,
      unread: true,
    },
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5812',
      kind: 'mention' as const,
      createdAt: '2026-11-04T09:00:00.000Z',
      actorId: null,
      threadId: storyThread,
      postId: storyPost,
      decisionId: null,
      reportId: null,
      unread: true,
      actorState: 'withheld' as const,
    },
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5813',
      kind: 'moderation_decision' as const,
      createdAt: '2026-11-04T08:00:00.000Z',
      actorId: null,
      threadId: null,
      postId: null,
      decisionId: pendingDecisionId,
      summary: 'your content was taken down',
      reportId: null,
      unread: false,
    },
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5814',
      kind: 'publication_activity' as const,
      createdAt: '2026-11-04T07:00:00.000Z',
      actorId: storyActor,
      threadId: storyThread,
      postId: storyPost,
      decisionId: null,
      reportId: null,
      unread: true,
    },
  ],
  'row-overlay': [
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5806',
      kind: 'reply' as const,
      createdAt: '2026-10-29T09:45:00.000Z',
      ...replyTarget,
      decisionId: null,
      reportId: null,
      unread: true,
    },
    {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb5807',
      kind: 'moderation_decision' as const,
      createdAt: '2026-10-28T08:00:00.000Z',
      actorId: null,
      threadId: null,
      postId: null,
      decisionId: null,
      reportId: storyReport,
      unread: false,
    },
  ],
};

// Older than twelve pages of discussion activity, with both read states and distinct receipts.
largeInboxRows.push(fixtureRows.mixed[1]!, fixtureRows.mixed[2]!);

function currentInboxRows(fixture: string | null) {
  if (fixture === 'reply-desk') return watchRows;
  return inboxVisit?.replyWithdrawn ? largeInboxRows.filter((row) => row.postId !== withdrawnReplyId) : largeInboxRows;
}

const originalReadStates = [
  ...largeInboxRows,
  ...watchRows,
  fixtureRows.mixed[0]!,
  ...fixtureRows['thread-watch'],
  ...fixtureRows['discussion-alerts'],
].map((row) => [row, row.unread] as const);

export const inboxNoticeStoryIds = {
  reply: fixtureRows.mixed[0]!.id,
  reportOutcome: fixtureRows.mixed[1]!.id,
};

function mixedRows() {
  return inboxVisit?.opening === 'discussion-lost' && inboxVisit.attempted
    ? fixtureRows.mixed.filter((row) => row.threadId !== recordedReply.threadId)
    : fixtureRows.mixed;
}

const noticeDetail: FakeRoute = {
  method: 'GET',
  path: /^\/v1\/accounts\/([^/]+)\/notifications\/([^/]+)$/,
  story: ({ request, match }) => {
    const accountId = match?.[1];
    const item = [
      ...mixedRows(),
      ...fixtureRows['thread-watch'],
      ...fixtureRows['discussion-alerts'],
      ...largeInboxRows,
      ...watchRows,
    ].find(({ id }) => id === match?.[2]);
    if (accountId && item) {
      if (inboxVisit?.replyWithdrawn && item.postId === withdrawnReplyId) return { status: 404, code: 'not_found' };
      const notice =
        item.reportId && storyFixture(request) === 'report-unavailable'
          ? { ...item, summary: 'your report was dismissed' }
          : item;
      return { status: 200, viewer: { state: 'current' }, notice: composeNotice(notice, accountId) };
    }
  },
};

function listPage(request: Request, rows: readonly Parameters<typeof composeNotice>[0][], next: string | null) {
  const url = new URL(request.url);
  const accountId = url.pathname.split('/')[3]!;
  const { selection, kind } = inboxPageSearch(Object.fromEntries(url.searchParams));
  const visible = rows.filter((item) => (selection === 'all' || item.unread) && (!kind || item.kind === kind));
  return {
    status: 200,
    ...nativeInboxEnvelope(
      visible.map((row) => composeNotice(row, accountId)),
      next,
      accountId,
      selection,
      kind,
    ),
  };
}

export const inboxReadRecoveryStory = { reads: 0 };
export const inboxSeenRecoveryStory = { commands: [] as { through: unknown; key: string | null }[] };
export const inboxSeenAccessStory = { pageReads: 0, sessionReads: 0 };
export const inboxTriageStory = {
  sparseCounts: 0,
  pageReads: 0,
  writes: [] as { through: unknown; key: string | null; body: unknown }[],
  denyNextRead: false,
};

export function inboxTriageVisit() {
  resetInboxTriageStory();
  return resetInboxTriageStory;
}

export function resetInboxTriageStory() {
  inboxTriageStory.sparseCounts = 0;
  inboxTriageStory.pageReads = 0;
  inboxTriageStory.writes = [];
  inboxTriageStory.denyNextRead = false;
  muteId = null;
  for (const [row, unread] of originalReadStates) row.unread = unread;
}

function seenAccessRows() {
  return inboxSeenAccessStory.pageReads > 2 ? [fixtureRows.many[0]!, ...fixtureRows.mixed] : fixtureRows.mixed;
}

function fixtureUnreadCount(fixture: string | null) {
  if (!fixture) return;
  if (fixture === 'large-inbox' || fixture === 'reply-desk')
    return currentInboxRows(fixture).filter((row) => row.unread).length;
  if (fixture === 'many') return 100;
  if (fixture === 'withheld-watch') return 2;
  const unread = (rows: readonly { unread: boolean }[]) => rows.filter((row) => row.unread).length;
  if (fixture === 'mixed') return unread(mixedRows());
  if (fixture === 'seen-access-recovery') return unread(seenAccessRows());
  if (fixture.startsWith('seen-') || fixture === 'sparse-unread') return unread(fixtureRows.mixed);
  if (fixture === 'observation-recovery' || fixture === 'watch-recovery') return unread(fixtureRows['thread-watch']);
  if (fixture === 'keyboard-return') return unread(fixtureRows['thread-watch'].slice(0, 1));
  if (fixture.startsWith('report-')) return unread(fixtureRows.mixed.slice(1, 2));
  if (fixture === 'triage-journey') return unread(fixtureRows.mixed.slice(1));
  if (Object.hasOwn(fixtureRows, fixture)) return unread(fixtureRows[fixture as keyof typeof fixtureRows]);
}

const list: FakeRoute = {
  method: 'GET',
  path: accountRoute,
  story: ({ request, recordings }) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/count')) {
      const fixture = url.searchParams.get('fixture') ?? storyFixture(request);
      if (fixture === 'observation-recovery' && inboxTriageStory.writes.length > 0)
        return {
          status: 503,
          code: 'deadline_exceeded',
          retryable: true,
          request_id: 'story-inbox-count-observation',
        };
      const count =
        fixture === 'sparse-unread' && ++inboxTriageStory.sparseCounts === 1 ? 0 : fixtureUnreadCount(fixture);
      return count !== undefined
        ? {
            status: 200,
            count: Math.min(count, 100),
            capped: count > 100,
            basis: 'current-visible-unread',
            witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
          }
        : (recordings['notifications-count'] ?? {
            status: 200,
            count: 0,
            capped: false,
            basis: 'current-visible-unread',
            witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
          });
    }
    const fixture = url.searchParams.get('fixture') ?? storyFixture(request);
    if (fixture === 'mixed') return listPage(request, mixedRows(), null);
    if (fixture === 'large-inbox' || fixture === 'reply-desk') {
      const { selection, kind } = inboxPageSearch(Object.fromEntries(url.searchParams));
      const scope = kind ? `${selection}/${kind}` : selection;
      const rows = currentInboxRows(fixture).filter(
        (row) => (!kind || row.kind === kind) && (selection === 'all' || row.unread),
      );
      const cursor = url.searchParams.get('cursor');
      const match = cursor && new RegExp(`^inbox/${scope}\\+([1-9][0-9]*)=$`).exec(cursor);
      const offset = match ? Number(match[1]) : 0;
      if (cursor !== null && (!match || offset % INBOX_PAGE_SIZE !== 0 || offset >= rows.length))
        return { status: 400, code: 'invalid_cursor' };
      const next = offset + INBOX_PAGE_SIZE;
      return listPage(request, rows.slice(offset, next), next < rows.length ? `inbox/${scope}+${next}=` : null);
    }
    if (fixture === 'seen-access-recovery') {
      inboxSeenAccessStory.pageReads++;
      if (inboxSeenAccessStory.pageReads === 2)
        return { status: 403, code: 'forbidden', retryable: false, request_id: 'story-inbox-read-denied' };
      return listPage(request, seenAccessRows(), null);
    }
    if (fixture === 'triage-journey') {
      inboxTriageStory.pageReads++;
      if (inboxTriageStory.denyNextRead) {
        inboxTriageStory.denyNextRead = false;
        return { status: 403, code: 'forbidden', retryable: false, request_id: 'story-inbox-triage-read-denied' };
      }
      if (url.searchParams.get('cursor') === 'story-triage-older')
        return listPage(request, [fixtureRows.mixed[1]!, fixtureRows.mixed[2]!], null);
      return listPage(request, [{ ...fixtureRows.mixed[0]!, unread: false }], 'story-triage-older');
    }
    if (fixture === 'sparse-unread')
      return listPage(
        request,
        url.searchParams.has('cursor') ? fixtureRows.mixed : [],
        url.searchParams.has('cursor') ? null : 'story-sparse-unread',
      );
    if (fixture === 'all-read')
      return listPage(
        request,
        url.searchParams.get('selection') === 'unread'
          ? []
          : fixtureRows.mixed.map((notice) => ({ ...notice, unread: false })),
        null,
      );
    if (fixture?.startsWith('seen-'))
      return url.searchParams.has('cursor')
        ? listPage(request, fixtureRows.unavailable, null)
        : listPage(request, fixtureRows.mixed, fixture === 'seen-wait' ? 'story-seen-next' : null);
    if (fixture === 'keyboard-return') {
      const { id, title, firstPost } = recordedThread.thread;
      return listPage(
        request,
        [
          {
            ...fixtureRows['thread-watch'][0]!,
            actorId: firstPost.authorId,
            threadId: id,
            postId: firstPost.id,
            threadTitle: title,
          },
        ],
        null,
      );
    }
    if (fixture === 'thread-watch' || fixture === 'watch-recovery')
      return listPage(request, fixtureRows['thread-watch'], null);
    if (fixture === 'observation-recovery') {
      inboxTriageStory.pageReads++;
      if (inboxTriageStory.writes.length > 0)
        return {
          status: 503,
          code: 'deadline_exceeded',
          retryable: true,
          request_id: 'story-inbox-page-observation',
        };
      return listPage(request, fixtureRows['thread-watch'], null);
    }
    if (fixture === 'retry-after') {
      inboxReadRecoveryStory.reads += 1;
      if (inboxReadRecoveryStory.reads > 1) return listPage(request, [], null);
      return {
        status: 503,
        headers: { 'Retry-After': '2' },
        type: 'https://rezics.com/problems/deadline_exceeded',
        code: 'deadline_exceeded',
        retryable: true,
        request_id: 'story-inbox-deadline',
      };
    }
    if (fixture === 'preparing')
      return {
        status: 503,
        type: 'https://rezics.com/problems/dependency_unavailable',
        code: 'dependency_unavailable',
        retryable: true,
        request_id: 'story-inbox-preparing',
      };
    if (fixture === 'closed')
      return {
        status: 403,
        type: 'https://rezics.com/problems/platform_closed',
        code: 'platform_closed',
        retryable: false,
        request_id: 'story-inbox-closed',
      };
    if (fixture === 'unavailable-operation')
      return {
        status: 500,
        type: 'https://rezics.com/problems/internal_error',
        code: 'internal_error',
        retryable: true,
        request_id: 'story-inbox-unavailable',
      };
    if (fixture === 'report-unavailable')
      return listPage(request, [{ ...fixtureRows.mixed[1]!, summary: 'your report was dismissed' }], null);
    if (fixture?.startsWith('report-')) return listPage(request, [fixtureRows.mixed[1]!], null);
    return fixture === 'empty' || !fixture
      ? listPage(request, [], null)
      : listPage(request, fixtureRows[fixture as keyof typeof fixtureRows] ?? [], null);
  },
  fixture: ({ request }) => {
    const path = new URL(request.url).pathname;
    return path.endsWith('/count')
      ? {
          status: 200,
          count: 0,
          capped: false,
          basis: 'current-visible-unread',
          witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
        }
      : listPage(request, [], null);
  },
};

const storyTargets: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/threads/${recordedReply.threadId}/posts/${recordedReply.id}/location`,
    story: () => {
      if (inboxVisit?.opening === 'discussion-lost') return { status: 404, code: 'not_found' };
      if (inboxVisit?.opening === 'expired-position' && !inboxVisit.attempted)
        return { status: 200, cursor: 'previous-reply-window' };
    },
  },
  {
    method: 'GET',
    path: `/v1/threads/${recordedReply.threadId}/reading-page`,
    story: ({ request }) => {
      if (inboxVisit?.fixture === 'discussion-alerts') {
        const original = recordedThread.thread;
        const answer =
          'Open the list menu and choose Show page numbers. We fixed the missing default for newly shared lists.';
        const thread = {
          ...original,
          title: reportTitle,
          question: true,
          placeId: interfaceRealmId,
          subjectIds: [],
          firstPost: {
            ...original.firstPost,
            subjectIds: [],
            body: fromPlainText(
              'After I shared our reading list, the page numbers disappeared. How can I get them back?',
            ),
          },
        } as ReadingPage['thread'];
        const reply = {
          ...recordedReply,
          subjectIds: [],
          authorId: inboxStoryRecipient,
          body: fromPlainText(answer),
        } as ReadingPage['replies']['items'][number];
        const page = authoredReadingPage(
          thread,
          [reply],
          [
            { id: original.authorId, displayName: 'Mira Okabe', handle: 'mira', avatar: null },
            { id: inboxStoryRecipient, displayName: 'Ellis Chen', handle: null, avatar: null },
          ],
        );
        if (!prepareLinkedDiscussion(request, page)) return;
        const acceptedAnswer = { postId: reply.id, revisionId: recordedReply.revisionId, excerpt: answer };
        return { status: 200, __responseBody: { ...page, acceptedAnswer } };
      }
      if (!inboxVisit?.opening) return;
      const first = !inboxVisit.attempted;
      inboxVisit.attempted = true;
      if (inboxVisit.opening === 'discussion-lost') return { status: 404, code: 'not_found' };
      if (inboxVisit.opening === 'interrupted' && first)
        return { status: 503, code: 'deadline_exceeded', retryable: true, request_id: 'story-reply-opening' };
      if (new URL(request.url).searchParams.get('cursor') === 'previous-reply-window')
        return { status: 400, code: 'invalid_cursor' };
    },
  },
  {
    method: 'GET',
    path: `/v1/threads/${recordedReply.threadId}/posts/${withdrawnReplyId}/location`,
    story: () => {
      if (inboxVisit?.fixture === 'large-inbox') inboxVisit.replyWithdrawn = true;
      return { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/posts/${storyPost}$`),
    story: () => ({
      status: 200,
      post: {
        threadId: storyThread,
        body: fromPlainText('The last train leaves at midnight.'),
      },
    }),
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/reports/${storyReport}$`),
    story: ({ request }) => {
      const fixture = storyFixture(request);
      if (fixture === 'report-moderator') {
        const { targetAvailability: _availability, ...report } = ownReport;
        return { status: 200, report: { ...report, partition: 1, transactionId: storyTransaction } };
      }
      if (
        inboxVisit &&
        (!request.headers.has('authorization') || new URL(request.url).searchParams.get('view') !== 'reporter')
      )
        return { status: 403, code: 'forbidden' };
      // Access to the original post changes during this visit. The recipient keeps their receipt.
      if (inboxVisit?.fixture === 'large-inbox') inboxVisit.reportTargetAvailable = false;
      return {
        status: 200,
        ...(inboxVisit && {
          headers: { [SESSION_HEADER]: 'story-inbox-reporter', 'cache-control': 'private, no-store' },
        }),
        report: {
          ...ownReport,
          ...(inboxVisit && { reporterId: inboxStoryRecipient }),
          ...(inboxVisit && !inboxVisit.reportTargetAvailable && { targetAvailability: 'unavailable' }),
          ...(fixture === 'report-unavailable' ? { targetAvailability: 'unavailable', outcome: 'dismissed' } : {}),
        },
      };
    },
  },
];

const seen: FakeRoute = {
  method: 'POST',
  path: /^\/v1\/accounts\/[^/]+\/notifications:markSeen$/,
  story: async ({ request }) => {
    const fixture = storyFixture(request);
    if (
      fixture === 'large-inbox' ||
      fixture === 'reply-desk' ||
      fixture === 'mixed' ||
      fixture === 'thread-watch' ||
      fixture === 'discussion-alerts'
    ) {
      const rows =
        fixture === 'large-inbox' || fixture === 'reply-desk' ? currentInboxRows(fixture) : fixtureRows[fixture];
      const { through } = (await request.json()) as { through: string };
      const index = rows.findIndex((row) => row.id === through);
      if (index < 0) return { status: 404 };
      for (const row of rows.slice(index)) row.unread = false;
      return { status: 204 };
    }
    if (fixture === 'triage-journey') {
      const body = (await request.json()) as { through?: unknown };
      inboxTriageStory.writes.push({
        through: body.through,
        key: request.headers.get('idempotency-key'),
        body,
      });
      return inboxTriageStory.writes.length === 1
        ? {
            status: 503,
            code: 'deadline_exceeded',
            retryable: true,
            request_id: 'story-inbox-triage-marker-unknown',
          }
        : { status: 204 };
    }
    if (!fixture?.startsWith('seen-')) return { status: 204 };
    const body = (await request.json()) as { through?: unknown };
    inboxSeenRecoveryStory.commands.push({ through: body.through, key: request.headers.get('idempotency-key') });
    if (fixture === 'seen-access-recovery')
      return {
        status: inboxSeenRecoveryStory.commands.length === 1 ? 403 : 429,
        code: inboxSeenRecoveryStory.commands.length === 1 ? 'forbidden' : 'rate_limited',
        retryable: inboxSeenRecoveryStory.commands.length !== 1,
        headers: { 'Retry-After': '2' },
        request_id: 'story-inbox-seen-access',
      };
    if (fixture === 'seen-wait' && inboxSeenRecoveryStory.commands.length > 1) return { status: 204 };
    const status = fixture === 'seen-wait' ? 429 : fixture === 'seen-closed' || fixture === 'seen-denied' ? 403 : 503;
    const code =
      fixture === 'seen-closed'
        ? 'platform_closed'
        : fixture === 'seen-denied'
          ? 'forbidden'
          : status === 429
            ? 'rate_limited'
            : 'deadline_exceeded';
    return {
      status,
      code,
      retryable: status !== 403,
      request_id: 'story-inbox-seen',
      ...(fixture === 'seen-wait' ? { headers: { 'Retry-After': '2' } } : {}),
    };
  },
  fixture: () => ({ status: 204 }),
};

const noticeSeen: FakeRoute = {
  method: 'POST',
  path: /^\/v1\/accounts\/[^/]+\/notifications\/[^/]+(?:\$markSeen|:markSeen)$/,
  story: async ({ request }) => {
    const fixture = storyFixture(request);
    if (
      fixture === 'large-inbox' ||
      fixture === 'reply-desk' ||
      fixture === 'mixed' ||
      fixture === 'discussion-alerts' ||
      fixture?.startsWith('report-') ||
      fixture === 'triage-journey' ||
      fixture === 'thread-watch' ||
      fixture === 'watch-recovery' ||
      fixture === 'observation-recovery'
    ) {
      const path = new URL(request.url).pathname;
      const rows =
        fixture === 'large-inbox' || fixture === 'reply-desk'
          ? currentInboxRows(fixture)
          : fixture === 'discussion-alerts'
            ? fixtureRows[fixture]
            : fixture === 'mixed' || fixture?.startsWith('report-') || fixture === 'triage-journey'
              ? fixtureRows.mixed
              : fixtureRows['thread-watch'];
      const item = rows.find((row) => path.endsWith(`/${row.id}:markSeen`));
      if (!item) return { status: 404 };
      inboxTriageStory.writes.push({ through: path, key: request.headers.get('idempotency-key'), body: null });
      if (inboxTriageStory.writes.length === 1 && (fixture === 'triage-journey' || fixture === 'watch-recovery'))
        return { status: 503, code: 'deadline_exceeded', retryable: true, request_id: 'story-inbox-notice-unknown' };
      item.unread = false;
      return { status: 204 };
    }
    if (fixture === 'seen-wait') {
      inboxSeenRecoveryStory.commands.push({
        through: new URL(request.url).pathname,
        key: request.headers.get('idempotency-key'),
      });
      return inboxSeenRecoveryStory.commands.length > 1
        ? { status: 204 }
        : {
            status: 429,
            code: 'rate_limited',
            retryable: true,
            request_id: 'story-inbox-notice-seen',
            headers: { 'Retry-After': '2' },
          };
    }
    return { status: 204 };
  },
  fixture: () => ({ status: 204 }),
};

// Muting takes effect but loses its receipt. Checking reads back the actual choice.
const mutePath = /^\/v1\/accounts\/[^/]+\/notification-mutes\/([^/]+)$/;
let muteId: string | null = null;
let muteSequence = 60_000;
const inventoryPath = `/v1/accounts/${inboxStoryRecipient}/notification-mutes`;

function ownsInventory(request: Request) {
  return inboxVisit && request.headers.has('authorization');
}

const notificationSettings: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/accounts/${inboxStoryRecipient}/watches`,
    story: ({ request }) => {
      if (!ownsInventory(request)) return { status: 403, code: 'forbidden' };
      return {
        status: 200,
        viewer: { state: 'current', accountId: inboxStoryRecipient },
        items: [],
        actions: { remove: 'available' },
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: inventoryPath,
    story: ({ request }) => {
      if (!ownsInventory(request)) return { status: 403, code: 'forbidden' };
      const target = { state: 'available', threadId: recordedReply.threadId, title: recordedThread.thread.title };
      return {
        status: 200,
        viewer: { accountId: inboxStoryRecipient },
        items: muteId ? [{ id: muteId, target }] : [],
        next: null,
      };
    },
  },
  {
    method: 'POST',
    path: `${inventoryPath}:clear`,
    story: async ({ request }) => {
      if (!ownsInventory(request)) return { status: 403, code: 'forbidden' };
      const body = (await request.json()) as { muteId: string };
      if (muteId && muteId === body.muteId) muteId = null;
      return { status: 204 };
    },
  },
];

const discussionMute: FakeRoute[] = ['GET', 'PUT'].map((method) => ({
  method,
  path: mutePath,
  story: async ({ request, match }) => {
    const fixture = storyFixture(request);
    if (
      (fixture !== 'mixed' &&
        fixture !== 'large-inbox' &&
        fixture !== 'reply-desk' &&
        fixture !== 'discussion-alerts') ||
      match?.[1] !== recordedReply.threadId
    )
      return;
    if (method === 'PUT') {
      const choice = (await request.json()) as { muted: boolean };
      muteId = choice.muted ? (muteId ?? storyId(++muteSequence)) : null;
      if (muteId) return { status: 503, code: 'deadline_exceeded', retryable: true, request_id: 'story-mute' };
    }
    return { status: 200, muted: muteId !== null };
  },
}));

export const routes = [
  list,
  noticeDetail,
  ...storyTargets,
  seen,
  noticeSeen,
  ...discussionMute,
  ...notificationSettings,
];
