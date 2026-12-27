import { queryOptions, type QueryClient, type QueryFilters } from '@tanstack/react-query';
import { productionInboxShellPort } from './adapters/shell';
import { preferenceRetryDeadline } from '../settings/ports/ambient';
import type { InboxClock } from './ports/ambient';
import {
  DEFAULT_INBOX_SELECTION,
  InboxSeenError,
  inboxReadFailure,
  markInboxItemSeen,
  markInboxSeen,
  readInboxPage,
  readUnreadCount,
  type InboxKindFilter,
  type InboxNoticeSeenAttempt,
  type InboxPage,
  type InboxPageQuery,
  type InboxSeenAttempt,
  type InboxSeenResult,
  type InboxSelection,
  type UnreadCount,
} from './inbox-read';
import { inboxObservationRecovery, type InboxObservationRecovery } from './inbox-acknowledgement-recovery';
import { coalesceInboxViewerCount } from './inbox-work';
import { forInboxViewer, inboxViewerCsrfToken, type InboxViewer } from './inbox-viewer';

const inboxKey = productionInboxShellPort.readQueryKey(['notifications', 'inbox'], 'session');

export function inboxViewerQueryKey(viewer: InboxViewer) {
  return [...inboxKey, viewer.subject, viewer.epoch] as const;
}

export function inboxPageQueryKey(
  viewer: InboxViewer,
  episode: number,
  address: {
    selection: InboxSelection;
    kind?: InboxKindFilter | undefined;
    cursor: string | undefined;
    readId: number;
  },
  pageInstance: string,
) {
  return [
    ...inboxViewerQueryKey(viewer),
    episode,
    address.selection,
    address.kind ?? null,
    address.cursor ?? null,
    pageInstance,
    address.readId,
  ];
}

export type InboxPageLoader = (query: InboxPageQuery, signal?: AbortSignal) => Promise<InboxPage>;

const loadNativeInboxPage: InboxPageLoader = (query, signal) =>
  readInboxPage({ data: query, ...(signal ? { signal } : {}) });

export function inboxPageQuery(
  viewer: InboxViewer,
  cursor?: string,
  loadPage: InboxPageLoader = loadNativeInboxPage,
  selection: InboxSelection = DEFAULT_INBOX_SELECTION,
  episode = 1,
  ownerCurrent: () => boolean = () => viewer.isCurrent(),
  pageInstance = 'default',
  readId = 0,
  kind?: InboxKindFilter,
) {
  const query: InboxPageQuery = {
    selection,
    ...(kind === undefined ? {} : { kind }),
    ...(cursor ? { cursor } : {}),
  };
  return queryOptions({
    ...productionInboxShellPort.personalRead,
    // Each direction change and mounted return receives a fresh key. A prior cached payload
    // can never stand in for native admission of the same opaque address.
    queryKey: inboxPageQueryKey(viewer, episode, { selection, kind, cursor, readId }, pageInstance),
    queryFn: ({ signal }) =>
      forInboxViewer(
        viewer,
        async (): Promise<InboxPage> => {
          if (!ownerCurrent()) throw new DOMException('Inbox owner changed', 'AbortError');
          const result = await loadPage(query, signal);
          if (!ownerCurrent()) throw new DOMException('Inbox owner changed', 'AbortError');
          if (result.signedIn && result.state === 'ready' && result.viewer.accountId !== viewer.subject)
            return {
              signedIn: true,
              state: 'unavailable',
              failure: { status: 403, code: 'forbidden' },
            };
          return result;
        },
        signal,
      ),
    retry: false,
    gcTime: 0,
    enabled: typeof globalThis.window !== 'undefined' && ownerCurrent(),
  });
}

const unreadCountDefaults = {
  ...productionInboxShellPort.personalRead,
  staleTime: 60_000,
  retry: false,
} as const;

const unreadCountObservations = new WeakMap<InboxViewer, { retryAt: number; last: UnreadCount }>();

export function unreadCountRetryAt(viewer: InboxViewer): number {
  return unreadCountObservations.get(viewer)?.retryAt ?? 0;
}

export function unreadCountFetchBlocked(viewer: InboxViewer, now: number): boolean {
  return unreadCountRetryAt(viewer) > now;
}

function rememberUnreadCount(viewer: InboxViewer, result: UnreadCount, now: number) {
  unreadCountObservations.set(viewer, {
    retryAt:
      result.signedIn && result.state === 'unavailable' ? preferenceRetryDeadline(result.failure.retryAfter, now) : 0,
    last: result,
  });
  return result;
}

export async function fetchInboxUnreadCount(
  viewer: InboxViewer,
  now: InboxClock,
  signal?: AbortSignal,
): Promise<UnreadCount> {
  if (signal?.aborted || !viewer.isCurrent()) throw new DOMException('Inbox viewer changed', 'AbortError');
  if (unreadCountFetchBlocked(viewer, now())) {
    const last = unreadCountObservations.get(viewer)?.last;
    if (last) return last;
    throw new DOMException('Inbox viewer unavailable', 'AbortError');
  }
  return coalesceInboxViewerCount(viewer, () =>
    forInboxViewer(
      viewer,
      async () => rememberUnreadCount(viewer, await readUnreadCount(signal ? { signal } : {}), now()),
      signal,
    ),
  );
}

// Retain the fixed prefix for existing cache invalidation consumers.
export const unreadCountQuery = queryOptions({
  ...unreadCountDefaults,
  queryKey: productionInboxShellPort.readQueryKey(['notifications', 'count'], 'session'),
  queryFn: () => readUnreadCount(),
});

export function unreadCountQueryFor(viewer: InboxViewer | null, now: InboxClock, refreshOnReturn = false) {
  const admitFetch = () => viewer !== null && viewer.isCurrent() && !unreadCountFetchBlocked(viewer, now());
  return queryOptions({
    ...unreadCountDefaults,
    queryKey: [...unreadCountQuery.queryKey, viewer?.subject ?? null, viewer?.epoch ?? null],
    queryFn: ({ signal }) => {
      if (!viewer) throw new DOMException('Inbox viewer unavailable', 'AbortError');
      return fetchInboxUnreadCount(viewer, now, signal);
    },
    enabled: typeof globalThis.window !== 'undefined' && viewer !== null && viewer.isCurrent(),
    gcTime: 0,
    refetchOnWindowFocus: admitFetch,
    refetchOnReconnect: admitFetch,
    refetchOnMount: (query) => {
      if (!admitFetch()) return false;
      // A new reply or a withdrawal can change the total while this tab reads the source.
      // Refresh the shared observation alongside the page. Leave failed reads on their normal retry policy.
      const previous = query.state.data;
      if (refreshOnReturn && query.state.status === 'success' && previous?.signedIn && previous.state === 'ready')
        return 'always' as const;
      return true;
    },
  });
}

type SeenTransport = (request: { data: InboxSeenAttempt; headers: HeadersInit }) => Promise<InboxSeenResult>;
type NoticeSeenTransport = (request: {
  data: InboxNoticeSeenAttempt;
  headers: HeadersInit;
}) => Promise<InboxSeenResult>;

async function forInboxCredential<T>(
  client: QueryClient,
  viewer: InboxViewer,
  csrfToken: string,
  action: () => Promise<T>,
): Promise<T> {
  const current = () => viewer.isCurrent() && inboxViewerCsrfToken(client, viewer) === csrfToken;
  const assertCurrent = () => {
    if (!current()) throw new DOMException('Inbox viewer changed', 'AbortError');
  };
  assertCurrent();
  try {
    return await action();
  } finally {
    assertCurrent();
  }
}

function inboxCredentialRetired(client: QueryClient, viewer: InboxViewer, csrfToken: string) {
  return !viewer.isCurrent() || inboxViewerCsrfToken(client, viewer) !== csrfToken;
}

async function followInboxAcknowledgementRead(
  client: QueryClient,
  viewer: InboxViewer,
  csrfToken: string,
  filters: QueryFilters,
  now: InboxClock,
): Promise<InboxObservationRecovery | null> {
  try {
    return await forInboxCredential(client, viewer, csrfToken, async () => {
      await client.invalidateQueries(filters, { throwOnError: true });
      // A native unavailable/closed result is query data, not a rejected request.
      for (const [, result] of client.getQueriesData<InboxPage | UnreadCount>({ ...filters, type: 'active' })) {
        if (result?.signedIn && result.state !== 'ready') return inboxObservationRecovery(result.failure, {}, now());
      }
      return null;
    });
  } catch (error) {
    if (inboxCredentialRetired(client, viewer, csrfToken))
      throw error instanceof DOMException && error.name === 'AbortError'
        ? error
        : new DOMException('Inbox viewer changed', 'AbortError');
    return inboxObservationRecovery(inboxReadFailure(error).failure, {}, now());
  }
}

async function acknowledgeInboxViewer(
  client: QueryClient,
  viewer: InboxViewer,
  csrfToken: string,
  send: () => Promise<InboxSeenResult>,
  now: InboxClock,
  ownerCurrent: () => boolean = () => true,
): Promise<InboxObservationRecovery | null> {
  return forInboxCredential(client, viewer, csrfToken, async () => {
    if (!ownerCurrent()) throw new DOMException('Inbox route changed', 'AbortError');
    const result = await forInboxViewer(viewer, send);
    if (!ownerCurrent()) throw new DOMException('Inbox route changed', 'AbortError');
    if ('failure' in result) throw new InboxSeenError(result.failure);
    if (!result.signedIn) throw new InboxSeenError({ status: 401, code: 'unauthorized' });
    const [countObservation, pageObservation] = await Promise.all([
      followInboxAcknowledgementRead(
        client,
        viewer,
        csrfToken,
        { queryKey: unreadCountQueryFor(viewer, now).queryKey, exact: true },
        now,
      ),
      followInboxAcknowledgementRead(client, viewer, csrfToken, { queryKey: inboxViewerQueryKey(viewer) }, now),
    ]);
    if (!countObservation && !pageObservation) return null;
    return inboxObservationRecovery(
      (pageObservation ?? countObservation)!.failure,
      {
        page: pageObservation !== null,
        count: countObservation !== null,
      },
      now(),
    );
  });
}

export async function markInboxViewerNoticeSeen(
  client: QueryClient,
  viewer: InboxViewer,
  attempt: InboxNoticeSeenAttempt,
  csrfToken: string,
  now: InboxClock,
  send: NoticeSeenTransport = markInboxItemSeen,
  ownerCurrent?: () => boolean,
): Promise<InboxObservationRecovery | null> {
  if (attempt.accountId !== viewer.subject) throw new InboxSeenError({ status: 403, code: 'forbidden' });
  return acknowledgeInboxViewer(
    client,
    viewer,
    csrfToken,
    () => send({ data: attempt, headers: { 'X-CSRF-Token': csrfToken } }),
    now,
    ownerCurrent,
  );
}

export async function markInboxViewerSeen(
  client: QueryClient,
  viewer: InboxViewer,
  attempt: InboxSeenAttempt,
  csrfToken: string,
  now: InboxClock,
  send: SeenTransport = markInboxSeen,
): Promise<InboxObservationRecovery | null> {
  return acknowledgeInboxViewer(
    client,
    viewer,
    csrfToken,
    () => send({ data: attempt, headers: { 'X-CSRF-Token': csrfToken } }),
    now,
  );
}
