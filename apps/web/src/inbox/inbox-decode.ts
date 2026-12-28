import type { KernelClient } from '@rezics/client';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { INBOX_PAGE_SIZE, MAX_INBOX_CURSOR_LENGTH } from './inbox-work';
import { subjectHref } from '../subject/subject-href';
import type { InboxContentPort } from './ports/content';

export const INBOX_SELECTIONS = ['all', 'unread'] as const;
export type InboxSelection = (typeof INBOX_SELECTIONS)[number];
export const DEFAULT_INBOX_SELECTION: InboxSelection = 'all';

export type InboxPageMarkSeen = { method: 'POST'; path: string; through: string };
export type InboxPageActions = { markSeen: InboxPageMarkSeen | null };
export type InboxPageViewer = { accountId: string };

type NoticeRead = Awaited<ReturnType<ReturnType<KernelClient['accounts']>['notifications']['get']>>;
type NativeNoticePage = NonNullable<NoticeRead['data']>;
type NativeNotice = NativeNoticePage['items'][number];
export type InboxKindFilter = NonNullable<NativeNoticePage['kind']>;
export type NativeActor = NativeNotice['actor'];
export type NativeTarget = NativeNotice['target'];
export type NativeActions = NativeNotice['actions'];

/** Optional composed fields keep presentational test seams small; native decoding requires every field. */
export type InboxNotice = {
  id: string;
  kind: string;
  createdAt: string;
  unread: boolean;
  actorId: string | null;
  threadId: string | null;
  postId: string | null;
  decisionId: string | null;
  reportId: string | null;
  actor?: NativeActor;
  target?: NativeTarget;
  summary?: string;
  actions?: NativeActions;
  /** Retained for older presentation fixtures; the native wire uses thread_watch/publication_activity. */
  watch?: 'thread' | 'board';
};

export type NoticePage = {
  items: InboxNotice[];
  next: string | null;
  viewer: InboxPageViewer;
  selection: InboxSelection;
  kind?: InboxKindFilter;
  actions: InboxPageActions;
};

export type ResolvedNotice = InboxNotice & {
  href?: string;
  text: string;
  unavailable: boolean;
  actorName?: string;
  context?: string;
};

export type ResolvedInboxPage = {
  items: ResolvedNotice[];
  next: string | null;
  viewer: InboxPageViewer;
  selection: InboxSelection;
  kind?: InboxKindFilter;
  actions: InboxPageActions;
};

export type NativeInboxFailure = {
  status: number | null;
  code?: string;
  retryable?: boolean;
  requestId?: string;
  retryAfter?: string;
};

export class InboxReadError extends Error {
  constructor(readonly failure: NativeInboxFailure) {
    super('Native inbox read failed');
  }
}

export type UnreadCountWitness = { kind: 'current-disclosure'; at: string };
export type UnreadCountReady = {
  count: number;
  capped: boolean;
  basis: 'current-visible-unread' | 'current-visible-lower-bound';
  witness: UnreadCountWitness;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function nativeFailure(value: unknown, status?: number, headers?: HeadersInit): NativeInboxFailure {
  const root = isRecord(value) ? value : undefined;
  const problem = root && isRecord(root.value) ? root.value : root && isRecord(root.problem) ? root.problem : root;
  const retryAfter = headers === undefined ? undefined : new Headers(headers).get('retry-after');
  return {
    status:
      status ??
      (root && typeof root.status === 'number'
        ? root.status
        : problem && typeof problem.status === 'number'
          ? problem.status
          : null),
    ...(problem && typeof problem.code === 'string' ? { code: problem.code } : {}),
    ...(problem && typeof problem.retryable === 'boolean' ? { retryable: problem.retryable } : {}),
    ...(problem && typeof problem.request_id === 'string'
      ? { requestId: problem.request_id }
      : problem && typeof problem.requestId === 'string'
        ? { requestId: problem.requestId }
        : {}),
    ...(retryAfter ? { retryAfter } : {}),
  };
}

/** The native DTO declares string IDs; require a nonempty, unambiguous route segment. */
export function noticeId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !/[\s/\\?#%]/.test(value) && value !== '.' && value !== '..';
}

export function detailNoticeId(value: unknown): value is string {
  return noticeId(value) && value.length <= 128 && !/[\u0000-\u001f\u007f]/.test(value);
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function unreadCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]) {
  const actual = Object.keys(value).sort();
  return actual.length === expected.length && actual.every((key, index) => key === [...expected].sort()[index]);
}

function validAvatarSummary(value: unknown): boolean {
  if (value === null) return true;
  if (
    !isRecord(value) ||
    !exactKeys(value, ['media', 'width', 'height', 'placeholder', 'variants', 'focalPoint', 'credit']) ||
    !noticeId(value.media) ||
    !positiveInteger(value.width) ||
    !positiveInteger(value.height) ||
    value.credit !== null
  )
    return false;
  const placeholder = value.placeholder;
  if (
    !isRecord(placeholder) ||
    !exactKeys(placeholder, ['thumbhash', 'color']) ||
    typeof placeholder.thumbhash !== 'string' ||
    placeholder.thumbhash.length > 44 ||
    typeof placeholder.color !== 'string' ||
    !/^#[0-9a-f]{6}$/.test(placeholder.color)
  )
    return false;
  if (!Array.isArray(value.variants) || value.variants.length > 12) return false;
  for (const variant of value.variants) {
    if (
      !isRecord(variant) ||
      !exactKeys(variant, ['format', 'width']) ||
      (variant.format !== 'avif' && variant.format !== 'webp') ||
      !positiveInteger(variant.width)
    )
      return false;
  }
  if (value.focalPoint === null) return true;
  return (
    isRecord(value.focalPoint) &&
    exactKeys(value.focalPoint, ['x', 'y']) &&
    typeof value.focalPoint.x === 'number' &&
    value.focalPoint.x >= 0 &&
    value.focalPoint.x <= 1 &&
    typeof value.focalPoint.y === 'number' &&
    value.focalPoint.y >= 0 &&
    value.focalPoint.y <= 1
  );
}

function validClosedActorLabels(
  value: Record<string, unknown>,
  state: 'withheld' | 'system',
  displayName: 'Former or unavailable account' | 'Moderation team' | 'Geographic subscriptions',
): boolean {
  const installed = exactKeys(value, ['state', 'displayName', 'handle', 'avatar', 'avatarUrl']);
  const retained = exactKeys(value, ['state', 'displayName', 'handle', 'avatarUrl']);
  return (
    (installed || retained) &&
    value.state === state &&
    value.displayName === displayName &&
    value.handle === null &&
    value.avatarUrl === null &&
    (!installed || value.avatar === null)
  );
}

function validActor(value: unknown): value is NativeActor {
  if (!isRecord(value)) return false;
  if (value.state === 'available') {
    const installed = exactKeys(value, [
      'state',
      'accountId',
      'displayName',
      'handle',
      'avatar',
      'avatarUrl',
      'automated',
    ]);
    const retained = exactKeys(value, ['state', 'accountId', 'displayName', 'handle', 'avatarUrl', 'automated']);
    return (
      (installed || retained) &&
      noticeId(value.accountId) &&
      typeof value.displayName === 'string' &&
      (value.handle === null || typeof value.handle === 'string') &&
      typeof value.automated === 'boolean' &&
      (installed
        ? validAvatarSummary(value.avatar) && value.avatarUrl === null
        : value.avatarUrl === null || typeof value.avatarUrl === 'string')
    );
  }
  if (value.state === 'withheld') return validClosedActorLabels(value, 'withheld', 'Former or unavailable account');
  return (
    validClosedActorLabels(value, 'system', 'Moderation team') ||
    validClosedActorLabels(value, 'system', 'Geographic subscriptions')
  );
}

function validPlace(value: unknown) {
  if (!isRecord(value)) return false;
  if (value.kind === 'global') return exactKeys(value, ['kind']);
  return (
    value.kind === 'realm' &&
    exactKeys(value, ['kind', 'id', 'title', 'address']) &&
    noticeId(value.id) &&
    typeof value.title === 'string' &&
    (value.address === null || typeof value.address === 'string')
  );
}

function validTarget(value: unknown): value is NativeTarget {
  if (
    !isRecord(value) ||
    !exactKeys(value, [
      'state',
      'threadId',
      'postId',
      'boardId',
      'threadTitle',
      'boardTitle',
      ...('place' in value ? ['place'] : []),
      ...('subjectId' in value ? ['subjectId'] : []),
      ...('status' in value ? ['status'] : []),
      ...('publishedByDelegate' in value ? ['publishedByDelegate'] : []),
    ])
  )
    return false;
  if ('place' in value && (value.state !== 'available' || !validPlace(value.place))) return false;
  if ('subjectId' in value && !noticeId(value.subjectId)) return false;
  if (
    'status' in value &&
    (typeof value.status !== 'string' || !value.status.trim() || Array.from(value.status).length > 80)
  )
    return false;
  if (
    'publishedByDelegate' in value &&
    (value.publishedByDelegate !== true || value.state !== 'available' || !noticeId(value.threadId))
  )
    return false;
  if (value.state !== 'available' && value.state !== 'withheld') return false;
  for (const field of ['threadId', 'postId', 'boardId'] as const)
    if (value[field] !== null && !noticeId(value[field])) return false;
  for (const field of ['threadTitle', 'boardTitle'] as const)
    if (value[field] !== null && typeof value[field] !== 'string') return false;
  return true;
}

function validOpenAction(value: unknown): value is NativeActions['open'] {
  if (value === null) return true;
  if (!isRecord(value) || typeof value.kind !== 'string') return false;
  if (value.kind === 'thread') return exactKeys(value, ['kind', 'threadId']) && noticeId(value.threadId);
  if (value.kind === 'subject') return exactKeys(value, ['kind', 'subjectId']) && noticeId(value.subjectId);
  if (value.kind === 'thread_post')
    return exactKeys(value, ['kind', 'threadId', 'postId']) && noticeId(value.threadId) && noticeId(value.postId);
  if (value.kind === 'moderation_decision')
    return exactKeys(value, ['kind', 'decisionId']) && noticeId(value.decisionId);
  if (value.kind === 'report_outcome') return exactKeys(value, ['kind', 'reportId']) && noticeId(value.reportId);
  return false;
}

// A moderation receipt can survive the target. Its action opens only the private case.
function matchesModerationAction(open: NativeActions['open'], decisionId: unknown, reportId: unknown) {
  if (decisionId !== null && reportId !== null) return false;
  if (open === null) return true;
  if (open.kind === 'moderation_decision') return decisionId === open.decisionId;
  return open.kind === 'report_outcome' && reportId === open.reportId;
}

function openMatchesNotice(open: NativeActions['open'], item: Record<string, unknown>) {
  if (open === null) return true;
  const target = item.target as NativeTarget;
  if (open.kind === 'thread') return target.state === 'available' && target.threadId === open.threadId;
  if (open.kind === 'subject')
    return item.kind === 'geo_subscription' && target.state === 'available' && target.subjectId === open.subjectId;
  if (open.kind === 'thread_post')
    return target.state === 'available' && target.threadId === open.threadId && target.postId === open.postId;
  return false;
}

function validNotice(value: unknown, accountId?: string): value is NativeNotice {
  if (
    !isRecord(value) ||
    !exactKeys(value, [
      'id',
      'kind',
      'createdAt',
      'actorId',
      'threadId',
      'postId',
      'decisionId',
      'reportId',
      'actor',
      'target',
      'summary',
      'actions',
      'unread',
    ]) ||
    !noticeId(value.id) ||
    ![
      'reply',
      'mention',
      'moderation_decision',
      'thread_watch',
      'publication_activity',
      'geo_subscription',
      'answer_change',
      'status_change',
      'discussion_view',
    ].includes(String(value.kind)) ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    new Date(value.createdAt).toISOString() !== value.createdAt ||
    typeof value.unread !== 'boolean' ||
    typeof value.summary !== 'string' ||
    !validActor(value.actor) ||
    !validTarget(value.target) ||
    !isRecord(value.actions) ||
    !exactKeys(value.actions, ['open', 'markSeen']) ||
    !validOpenAction(value.actions.open) ||
    !isRecord(value.actions.markSeen) ||
    !exactKeys(value.actions.markSeen, ['method', 'path']) ||
    value.actions.markSeen.method !== 'POST' ||
    typeof value.actions.markSeen.path !== 'string'
  )
    return false;
  for (const field of ['actorId', 'threadId', 'postId', 'decisionId', 'reportId'] as const)
    if (value[field] !== null && !noticeId(value[field])) return false;
  if (value.postId !== null && value.threadId === null) return false;
  if (
    value.actor.state === 'system' &&
    value.kind !== (value.actor.displayName === 'Geographic subscriptions' ? 'geo_subscription' : 'moderation_decision')
  )
    return false;
  if (value.actor.state === 'available' && value.actorId !== value.actor.accountId) return false;
  const expectedPath = accountId
    ? `/v1/accounts/${encodeURIComponent(accountId)}/notifications/${encodeURIComponent(value.id)}:markSeen`
    : /^\/v1\/accounts\/[^/]+\/notifications\/[^/]+:markSeen$/.test(value.actions.markSeen.path)
      ? value.actions.markSeen.path
      : '';
  if (!expectedPath || value.actions.markSeen.path !== expectedPath) return false;
  const target = value.target;
  const open = value.actions.open as NativeActions['open'];
  const discussion =
    value.kind === 'answer_change' || value.kind === 'status_change' || value.kind === 'discussion_view';
  if (
    value.kind === 'answer_change' &&
    value.summary !== 'accepted an answer' &&
    value.summary !== 'cleared the accepted answer'
  )
    return false;
  if (value.kind === 'status_change') {
    if (
      value.summary !==
      (target.status === undefined ? 'cleared the discussion status' : 'changed the discussion status')
    )
      return false;
  } else if (target.status !== undefined) return false;
  if (value.kind === 'discussion_view' && value.summary !== 'new match for a saved view') return false;
  if (target.place && value.kind !== 'reply' && value.kind !== 'thread_watch' && !discussion) return false;
  if (discussion && open?.kind !== 'thread_post') return false;
  if (value.kind === 'reply' && open !== null && open.kind !== 'thread_post') return false;
  if (value.threadId !== target.threadId || value.postId !== target.postId) {
    // An author's decision keeps its original references even when Content withholds the live target.
    return (
      value.kind === 'moderation_decision' &&
      value.actor.state === 'system' &&
      value.actorId === null &&
      value.threadId !== null &&
      value.reportId === null &&
      open?.kind === 'moderation_decision' &&
      open.decisionId === value.decisionId &&
      target.state === 'withheld' &&
      target.threadId === null &&
      target.postId === null &&
      target.boardId === null &&
      target.threadTitle === null &&
      target.boardTitle === null &&
      target.subjectId === undefined
    );
  }
  if (value.kind === 'geo_subscription') {
    if (
      value.actor.state !== 'system' ||
      value.actorId !== null ||
      target.state !== 'available' ||
      target.postId !== null ||
      target.boardId !== null ||
      target.threadTitle !== null ||
      target.boardTitle !== null ||
      value.decisionId !== null ||
      value.reportId !== null
    )
      return false;
    if (open?.kind === 'subject') return target.threadId === null && openMatchesNotice(open, value);
    return open?.kind === 'thread' && target.subjectId === undefined && openMatchesNotice(open, value);
  }
  if (target.subjectId !== undefined) return false;
  if (discussion || value.kind === 'reply' || value.kind === 'mention')
    return (
      target.state === 'available' &&
      target.threadId !== null &&
      target.postId !== null &&
      value.decisionId === null &&
      value.reportId === null &&
      openMatchesNotice(open, value)
    );
  if (value.kind === 'thread_watch')
    return (
      target.state === 'available' &&
      target.threadId !== null &&
      value.decisionId === null &&
      value.reportId === null &&
      openMatchesNotice(open, value)
    );
  if (value.kind === 'publication_activity')
    return (
      target.state === 'available' &&
      target.boardId !== null &&
      value.decisionId === null &&
      value.reportId === null &&
      openMatchesNotice(open, value)
    );
  if (value.kind === 'moderation_decision') return matchesModerationAction(open, value.decisionId, value.reportId);
  return false;
}

export function decodeInboxNotice(value: unknown, accountId: string, id: string): NativeNotice {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['viewer', 'notice']) ||
    !isRecord(value.viewer) ||
    !exactKeys(value.viewer, ['state']) ||
    value.viewer.state !== 'current' ||
    !validNotice(value.notice, accountId) ||
    value.notice.id !== id
  )
    throw new InboxReadError({ status: 200 });
  return projectNativeNotice(value.notice);
}

function projectNativeNotice(item: NativeNotice): NativeNotice {
  const target: NativeTarget =
    item.target.state === 'withheld'
      ? { state: 'withheld', threadId: null, postId: null, boardId: null, threadTitle: null, boardTitle: null }
      : item.target;
  return {
    id: item.id,
    kind: item.kind,
    createdAt: item.createdAt,
    unread: item.unread,
    actorId: item.actor.state === 'available' ? item.actor.accountId : null,
    threadId: target.threadId,
    postId: target.postId,
    decisionId: item.decisionId,
    reportId: item.reportId,
    actor: item.actor,
    target,
    summary: item.summary,
    actions: item.actions,
  };
}

export function isInboxSelection(value: unknown): value is InboxSelection {
  return value === 'all' || value === 'unread';
}

export function isInboxKindFilter(value: unknown): value is InboxKindFilter {
  return (
    value === 'reply' ||
    value === 'mention' ||
    value === 'thread_watch' ||
    value === 'moderation_decision' ||
    value === 'answer_change' ||
    value === 'status_change' ||
    value === 'discussion_view'
  );
}

/** The address selects a window. The native read still admits the cursor for the current viewer and filters. */
export function inboxPageSearch({ selection, kind, cursor }: Record<string, unknown>) {
  const selected = isInboxSelection(selection) ? selection : DEFAULT_INBOX_SELECTION;
  const validFilters =
    (selection === undefined || selected === selection) && (kind === undefined || isInboxKindFilter(kind));
  return {
    selection: selected,
    ...(isInboxKindFilter(kind) ? { kind } : {}),
    ...(validFilters && typeof cursor === 'string' && cursor.length > 0 && cursor.length <= MAX_INBOX_CURSOR_LENGTH
      ? { cursor }
      : {}),
  };
}

function validPageViewer(value: unknown, accountId?: string): value is InboxPageViewer {
  return (
    isRecord(value) &&
    exactKeys(value, ['accountId']) &&
    noticeId(value.accountId) &&
    (accountId === undefined || value.accountId === accountId)
  );
}

function bulkMarkSeenPath(accountId: string) {
  return `/v1/accounts/${encodeURIComponent(accountId)}/notifications:markSeen`;
}

function validPageActions(
  value: unknown,
  items: readonly InboxNotice[],
  next: string | null,
  selection: InboxSelection,
  accountId: string,
  kind?: InboxKindFilter,
): value is InboxPageActions {
  if (!isRecord(value) || !exactKeys(value, ['markSeen'])) return false;
  const admitted = value.markSeen;
  if (admitted === null) return true;
  if (
    kind !== undefined ||
    !isRecord(admitted) ||
    !exactKeys(admitted, ['method', 'path', 'through']) ||
    admitted.method !== 'POST' ||
    admitted.path !== bulkMarkSeenPath(accountId) ||
    !noticeId(admitted.through)
  )
    return false;
  const through = items.find((item) => item.id === admitted.through);
  if (!through || !items.some((item) => item.unread)) return false;
  if (selection === 'unread' && next !== null) return false;
  return through.id === items[0]?.id;
}

export function inboxPageActions(
  items: readonly { id: string; unread: boolean }[],
  next: string | null,
  selection: InboxSelection,
  accountId: string,
  kind?: InboxKindFilter,
): InboxPageActions {
  const newest = items[0];
  if (kind !== undefined || !newest || !items.some((item) => item.unread) || (selection === 'unread' && next !== null))
    return { markSeen: null };
  return { markSeen: { method: 'POST', path: bulkMarkSeenPath(accountId), through: newest.id } };
}

export function nativeInboxEnvelope<T extends { id: string; unread: boolean }>(
  items: readonly T[],
  next: string | null,
  accountId: string,
  selection: InboxSelection = DEFAULT_INBOX_SELECTION,
  kind?: InboxKindFilter,
) {
  return {
    items: [...items],
    next,
    viewer: { accountId },
    selection,
    ...(kind === undefined ? {} : { kind }),
    actions: inboxPageActions(items, next, selection, accountId, kind),
  };
}

export function readyInboxPage<T extends { id: string; unread: boolean }>(
  items: readonly T[],
  next: string | null,
  accountId: string,
  selection: InboxSelection = DEFAULT_INBOX_SELECTION,
  kind?: InboxKindFilter,
) {
  return {
    signedIn: true as const,
    state: 'ready' as const,
    ...nativeInboxEnvelope(items, next, accountId, selection, kind),
  };
}

/** A malformed or unknown row fails the complete page; the native page already owns disclosure and destinations. */
export function decodeInboxPage(value: unknown, accountId?: string): NoticePage {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['items', 'next', 'viewer', 'selection', 'actions', ...('kind' in value ? ['kind'] : [])]) ||
    ('kind' in value && !isInboxKindFilter(value.kind)) ||
    !Array.isArray(value.items) ||
    value.items.length > INBOX_PAGE_SIZE ||
    !(
      value.next === null ||
      (typeof value.next === 'string' && value.next.length > 0 && value.next.length <= MAX_INBOX_CURSOR_LENGTH)
    ) ||
    !isInboxSelection(value.selection)
  )
    throw new InboxReadError({ status: 200 });
  const viewer = value.viewer;
  if (!validPageViewer(viewer, accountId)) throw new InboxReadError({ status: 200 });
  const kind = isInboxKindFilter(value.kind) ? value.kind : undefined;
  const items = value.items.map((item) => {
    if (
      !validNotice(item, accountId ?? viewer.accountId) ||
      (kind !== undefined && item.kind !== kind) ||
      (kind === 'thread_watch' && item.actions.open?.kind !== 'thread_post')
    )
      throw new InboxReadError({ status: 200 });
    return projectNativeNotice(item);
  });
  const next = value.next as string | null;
  const selection = value.selection;
  const actions = value.actions;
  if (!validPageActions(actions, items, next, selection, viewer.accountId, kind))
    throw new InboxReadError({ status: 200 });
  return { items, next, viewer, selection, ...(kind === undefined ? {} : { kind }), actions };
}

/** Convert only native action identities to existing localized routes; never consume a supplied URL. */
export function inboxOpenHref(item: InboxNotice, threadHref: InboxContentPort['threadHref']): string | undefined {
  const open = item.actions?.open;
  if (
    !open ||
    !item.target ||
    (item.kind === 'moderation_decision' && !matchesModerationAction(open, item.decisionId, item.reportId)) ||
    (item.target.state !== 'available' && open.kind !== 'report_outcome' && open.kind !== 'moderation_decision')
  )
    return undefined;
  if (open.kind === 'thread' && item.target.threadId === open.threadId)
    return threadHref(getLocale(), { id: open.threadId, title: item.target.threadTitle });
  if (open.kind === 'subject' && item.kind === 'geo_subscription' && item.target.subjectId === open.subjectId)
    return subjectHref({ id: open.subjectId, label: '' }, getLocale()).href;
  if (open.kind === 'thread_post' && item.target.threadId === open.threadId && item.target.postId === open.postId)
    return threadHref(getLocale(), { id: open.threadId, title: item.target.threadTitle, postId: open.postId });
  if (open.kind === 'moderation_decision' && item.kind === 'moderation_decision' && item.decisionId === open.decisionId)
    return localizeHref(`/moderation/decisions/${encodeURIComponent(open.decisionId)}`);
  if (open.kind === 'report_outcome' && item.kind === 'moderation_decision' && item.reportId === open.reportId)
    return localizeHref(`/moderation/reports/${encodeURIComponent(open.reportId)}`);
  return undefined;
}

export function inboxTargetContext(target: NativeTarget | undefined): string | undefined {
  if (!target || target.state !== 'available') return undefined;
  const titles = [target.threadTitle, target.boardTitle].filter(
    (title): title is string => typeof title === 'string' && title.trim().length > 0,
  );
  return titles.length ? titles.join(' · ') : undefined;
}

/** The composed response supplies owner summary, current actor and target disclosure without point reads. */
export async function resolveInboxItems(
  page: NoticePage,
  threadHref: InboxContentPort['threadHref'],
): Promise<ResolvedInboxPage> {
  return {
    viewer: page.viewer,
    selection: page.selection,
    ...(page.kind === undefined ? {} : { kind: page.kind }),
    actions: page.actions,
    items: page.items.map((notice) => {
      const native = notice.actor && notice.target && notice.actions;
      const actorName = notice.actor?.state === 'available' ? notice.actor.displayName.trim() : undefined;
      const context = inboxTargetContext(notice.target);
      const href = inboxOpenHref(notice, threadHref);
      return {
        ...notice,
        ...(href ? { href } : {}),
        text: notice.summary ?? '',
        unavailable: !native || notice.target?.state === 'withheld',
        ...(actorName ? { actorName } : {}),
        ...(context ? { context } : {}),
      };
    }),
    next: page.next,
  };
}

export function decodeUnreadCount(value: unknown, status?: number): UnreadCountReady {
  if (!isRecord(value) || !unreadCount(value.count) || typeof value.capped !== 'boolean')
    throw new InboxReadError({ status: status ?? 200 });
  const count = value.count;
  const capped = value.capped;
  const basis = value.basis;
  const witness = value.witness;
  if (
    (capped && basis === 'current-visible-unread' && count !== 100) ||
    (!capped && basis === 'current-visible-lower-bound') ||
    (basis !== 'current-visible-unread' && basis !== 'current-visible-lower-bound') ||
    !isRecord(witness) ||
    !exactKeys(witness, ['kind', 'at']) ||
    witness.kind !== 'current-disclosure' ||
    typeof witness.at !== 'string' ||
    !Number.isFinite(Date.parse(witness.at)) ||
    new Date(witness.at).toISOString() !== witness.at
  )
    throw new InboxReadError({ status: status ?? 200 });
  return {
    count,
    capped,
    basis,
    witness: { kind: 'current-disclosure', at: witness.at },
  };
}

export function inboxKindLabel(item: Pick<InboxNotice, 'kind' | 'watch' | 'reportId'>): string {
  if (item.kind === 'thread_watch' || item.watch === 'thread') return m.inbox_kind_thread_activity();
  if (item.kind === 'publication_activity' || item.watch === 'board') return m.inbox_kind_publication_activity();
  if (item.kind === 'answer_change') return m.inbox_kind_answer_change();
  if (item.kind === 'status_change') return m.inbox_kind_status_change();
  if (item.kind === 'discussion_view') return m.inbox_kind_discussion_view();
  if (item.kind === 'geo_subscription') return m.inbox_kind_geo_subscription();
  if (item.reportId || item.kind === 'moderation_decision') return m.inbox_kind_moderation();
  if (item.kind === 'mention') return m.inbox_kind_mention();
  if (item.kind === 'reply') return m.inbox_kind_reply();
  return m.inbox_kind_unknown();
}
