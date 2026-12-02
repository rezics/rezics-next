import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import type { Message, Page, Result } from './model';
import { distinctById, type WindowPage } from './window';

type HistoryWindow = InfiniteData<WindowPage<Page<Message>>, string | null>;
type ReadAfter = (conversationId: string, after: string, signal: AbortSignal) => Promise<Result<Page<Message>>>;

const historyPageSize = 50;
const recoveryLimit = 512;
const recoveryPageLimit = Math.ceil(recoveryLimit / historyPageSize);

/** Expand the loaded window before ordinary backward reconciliation erases the reconnect boundary. */
export async function recoverActiveMessagingHistory(
  cache: QueryClient,
  key: QueryKey,
  shouldRecover: (conversationId: string) => boolean,
  readAfter: ReadAfter,
  signal: AbortSignal,
) {
  const active = cache.getQueriesData<HistoryWindow>({ queryKey: key, type: 'active' });
  for (const [historyKey, snapshot] of active) {
    const conversationId = historyKey.at(-2);
    const first = snapshot?.pages[0];
    if (
      typeof conversationId !== 'string' ||
      !shouldRecover(conversationId) ||
      !snapshot ||
      first?.result.kind !== 'ready'
    )
      continue;
    const anchor = first.result.data.items[0]?.id;
    if (!anchor) continue;

    const missed = await readMissingMessages(conversationId, anchor, readAfter, signal);
    if (!missed?.length || signal.aborted) continue;
    if (cache.getQueryData<HistoryWindow>(historyKey) !== snapshot) continue;
    await cache.cancelQueries({ queryKey: historyKey, exact: true }, { revert: false });
    if (signal.aborted) return;
    const messages = distinctById([...missed.reverse(), ...first.result.data.items]);
    const replacement: HistoryWindow['pages'] = [];
    let cursor: string | null = null;
    for (let offset = 0; offset < messages.length; offset += historyPageSize) {
      const items = messages.slice(offset, offset + historyPageSize);
      const next = offset + items.length < messages.length ? items.at(-1)!.id : first.result.data.next;
      replacement.push({ cursor, result: { kind: 'ready', data: { items, next } } });
      cursor = next;
    }
    cache.setQueryData<HistoryWindow>(historyKey, (current) =>
      current === snapshot
        ? {
            pages: [...replacement, ...snapshot.pages.slice(1)],
            pageParams: [...replacement.map((page) => page.cursor), ...snapshot.pageParams.slice(1)],
          }
        : current,
    );
  }
}

async function readMissingMessages(
  conversationId: string,
  anchor: string,
  readAfter: ReadAfter,
  signal: AbortSignal,
): Promise<Message[] | undefined> {
  const missed: Message[] = [];
  let after = anchor;
  for (let page = 0; page < recoveryPageLimit && !signal.aborted; page++) {
    const result = await readAfter(conversationId, after, signal);
    if (result.kind === 'unavailable') throw new Error('Messaging history recovery unavailable');
    if (result.kind !== 'ready') return;
    missed.push(...result.data.items);
    if (missed.length > recoveryLimit) return;
    if (result.data.next === null) return missed;
    if (result.data.next === after) return;
    after = result.data.next;
  }
}
