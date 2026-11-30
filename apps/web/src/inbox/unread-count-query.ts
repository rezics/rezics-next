import { queryOptions } from '@tanstack/react-query';
import { preferenceRetryDeadline } from '../settings/ports/ambient';
import { productionInboxShellPort } from './adapters/shell';
import type { UnreadCount } from './inbox-read';
import { forInboxViewer, type InboxViewer } from './inbox-viewer';
import { coalesceInboxViewerCount } from './inbox-work';
import type { InboxClock } from './ports/ambient';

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
  return coalesceInboxViewerCount(viewer, async () => {
    const { readUnreadCount } = await import('./inbox-read');
    const result = await forInboxViewer(viewer, () => readUnreadCount(signal ? { signal } : {}), signal);
    return rememberUnreadCount(viewer, result, now());
  });
}

// Retain the fixed prefix for existing cache invalidation consumers.
export const unreadCountQuery = queryOptions({
  ...unreadCountDefaults,
  queryKey: productionInboxShellPort.readQueryKey(['notifications', 'count'], 'session'),
  queryFn: async () => (await import('./inbox-read')).readUnreadCount(),
});

export function unreadCountQueryFor(viewer: InboxViewer | null, now: InboxClock) {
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
    refetchOnMount: admitFetch,
  });
}
