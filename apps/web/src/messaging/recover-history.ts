import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import type { Message, Page, Result } from './model';
import { messagingWindowPages, readMessagingWindowPage, type WindowPage } from './window';

type HistoryWindow = InfiniteData<WindowPage<Page<Message>>, string | null>;
type ReadAfter = (conversationId: string, after: string, signal: AbortSignal) => Promise<Result<Page<Message>>>;
type ReadBefore = (
  conversationId: string,
  before: string | null,
  signal: AbortSignal,
) => Promise<Result<Page<Message>>>;

export type MessagingHistoryPoint = Readonly<{
  conversationId: string;
  membershipId: string;
  messageId: string;
  pages: number;
}>;

const historyPageSize = 50;
const recoveryLimit = 512;
const recoveryPageLimit = Math.ceil(recoveryLimit / historyPageSize);

function historyPoint(
  prefix: QueryKey,
  key: QueryKey,
  window: HistoryWindow | undefined,
): MessagingHistoryPoint | undefined {
  const conversationId = key[prefix.length];
  const membershipId = key[prefix.length + 1];
  const first = window?.pages[0];
  if (
    !window ||
    typeof conversationId !== 'string' ||
    typeof membershipId !== 'string' ||
    first?.result.kind !== 'ready' ||
    first.cursor !== null
  )
    return;
  const messageId = first.result.data.items[0]?.id;
  if (messageId) return { conversationId, membershipId, messageId, pages: window.pages.length };
}

export function activeMessagingHistoryPoint(cache: QueryClient, key: QueryKey): MessagingHistoryPoint | undefined {
  for (const [historyKey, window] of cache.getQueriesData<HistoryWindow>({ queryKey: key, type: 'active' })) {
    const point = historyPoint(key, historyKey, window);
    if (point) return point;
  }
}

/** Size the current native window from the original reconnect anchor, even if a background read already moved its head. */
export async function recoverActiveMessagingHistory(
  cache: QueryClient,
  key: QueryKey,
  shouldRecover: (conversationId: string) => boolean,
  readAfter: ReadAfter,
  readBefore: ReadBefore,
  signal: AbortSignal,
  applied?: MessagingHistoryPoint,
): Promise<Set<string>> {
  const reconciled = new Set<string>();
  const active = cache.getQueriesData<HistoryWindow>({ queryKey: key, type: 'active' });
  for (const [historyKey, snapshot] of active) {
    const visible = historyPoint(key, historyKey, snapshot);
    if (!visible || !shouldRecover(visible.conversationId)) continue;
    const { conversationId, membershipId } = visible;
    const anchor =
      applied?.conversationId === conversationId && applied.membershipId === membershipId ? applied : visible;
    const missed = await countMissingMessages(conversationId, anchor.messageId, readAfter, signal);
    if (!missed || signal.aborted) continue;
    const activeQuery = cache.getQueryCache().find({ queryKey: historyKey, exact: true });
    const current = cache.getQueryData<HistoryWindow>(historyKey);
    // A reader that moved into older history needs a refresh at that position, never a replay to the head.
    if (!current || !historyPoint(key, historyKey, current) || !activeQuery?.isActive()) continue;

    const pages = Math.min(
      messagingWindowPages,
      Math.max(current.pages.length, anchor.pages + Math.ceil(missed / historyPageSize)),
    );
    await cache.cancelQueries({ queryKey: historyKey, exact: true }, { revert: false });
    if (signal.aborted) return reconciled;
    await cache.fetchInfiniteQuery({
      queryKey: historyKey,
      initialPageParam: null as string | null,
      pages,
      maxPages: messagingWindowPages,
      staleTime: 0,
      gcTime: 0,
      retry: false,
      queryFn: ({ pageParam, signal: readSignal }) =>
        readMessagingWindowPage(
          pageParam,
          (cursor, currentSignal) => readBefore(conversationId, cursor, currentSignal),
          AbortSignal.any([signal, readSignal]),
        ),
      getNextPageParam: (page) => (page.result.kind === 'ready' ? (page.result.data.next ?? undefined) : undefined),
    });
    reconciled.add(conversationId);
  }
  return reconciled;
}

async function countMissingMessages(
  conversationId: string,
  anchor: string,
  readAfter: ReadAfter,
  signal: AbortSignal,
): Promise<number | undefined> {
  let count = 0;
  let after = anchor;
  for (let page = 0; page < recoveryPageLimit && !signal.aborted; page++) {
    const result = await readAfter(conversationId, after, signal);
    if (result.kind === 'unavailable') throw new Error('Messaging history recovery unavailable');
    if (result.kind !== 'ready') return;
    count += result.data.items.length;
    if (count > recoveryLimit) return;
    if (result.data.next === null) return count;
    if (result.data.next === after) return;
    after = result.data.next;
  }
}
