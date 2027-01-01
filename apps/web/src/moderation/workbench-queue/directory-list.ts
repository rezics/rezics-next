import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { moderationDirectoryPage, type ModerationDirectoryItem, type ModerationDirectoryPage } from './directory';

export type ReadMore = (
  cursor: string | undefined,
  signal: AbortSignal,
) => Promise<ModerationDirectoryPage | undefined>;
type Ready = Extract<ModerationDirectoryPage, { state: 'ready' }>;
type Window = { page: Ready; cursor: string | undefined };
export const keyOf = (item: ModerationDirectoryItem) =>
  item.scope.kind === 'catalogue' ? 'catalogue' : 'publication:' + item.scope.id;

/** Every retained scope has its own return address. A later observation replaces, never unions, advice. */
export function rows(windows: Window[]) {
  const entries = new Map<string, { entry: ModerationDirectoryItem; cursor: string | undefined }>();
  for (const { page, cursor } of windows) for (const entry of page.items) entries.set(keyOf(entry), { entry, cursor });
  return entries;
}

type List = {
  windows: Window[];
  cursor: string | null;
  rejectedCursor?: string;
  failure: Exclude<ModerationDirectoryPage['state'], 'ready'> | 'repeated' | null;
  seen: Set<string>;
  until: number;
};

export function directoryList(page: ModerationDirectoryPage, cursor: string | undefined): List {
  return {
    windows: page.state === 'ready' ? [{ page, cursor }] : [],
    cursor: page.next,
    ...(cursor && page.rejectedCursor && { rejectedCursor: cursor }),
    failure: page.state === 'ready' ? null : page.state,
    seen: new Set(cursor ? [cursor] : []),
    until: page.state === 'ready' ? Date.parse(page.validUntil) : Infinity,
  };
}

export function replaceDirectory(
  page: ModerationDirectoryPage,
  rejectedCursor: string,
  source: string | undefined,
  until: number,
) {
  // Compare only replacements of the very same page. Never extend its exclusive horizon.
  const fresh = directoryList(page, undefined);
  fresh.until = Math.min(until, fresh.until);
  if (page.state === 'ready' && source && page.source !== source) fresh.failure = 'stale';
  if (fresh.cursor === rejectedCursor) fresh.failure = 'repeated';
  if (fresh.failure) fresh.windows = [];
  fresh.seen.add(rejectedCursor);
  return fresh;
}

// Native cursors independently recheck access. The digest describes one page, so different
// pages need not have equal digests. Never extend the earliest exclusive deadline.
export async function continueDirectory(
  list: List,
  read: ReadMore,
  signal: AbortSignal,
  current: () => boolean,
): Promise<List | undefined> {
  const existing = rows(list.windows);
  const seen = new Set(list.seen);
  let { cursor, until, windows } = list;
  const stop = (failure: List['failure']): List => ({ windows: [], cursor, until, seen, failure });
  try {
    for (let count = 0; cursor && count < 3; count++) {
      if (count > 0) await nextVisibleRead(signal);
      if (signal.aborted || !current()) return;
      if (seen.has(cursor)) return stop('repeated');
      if (Date.now() >= until) return stop('stale');
      const result = moderationDirectoryPage(await read(cursor, signal));
      if (signal.aborted || !current()) return;
      if (result.state !== 'ready') {
        if (result.rejectedCursor) return { ...stop('stale'), rejectedCursor: cursor };
        return stop(result.state);
      }
      seen.add(cursor);
      until = Math.min(until, Date.parse(result.validUntil));
      if (until <= Date.now()) return stop('stale');
      if (result.next && seen.has(result.next)) return stop('repeated');
      // Skip identical overlap. Publish changed advice immediately, including revoked access.
      const changed = result.items.some(
        (item) => JSON.stringify(existing.get(keyOf(item))?.entry) !== JSON.stringify(item),
      );
      if (changed) windows = [...windows, { page: result, cursor }].slice(-5);
      cursor = result.next;
      if (changed) break;
    }
    return { windows, cursor, until, seen: new Set([...seen].slice(-20)), failure: null };
  } catch {
    if (!signal.aborted && current()) return stop('unavailable');
  }
}
