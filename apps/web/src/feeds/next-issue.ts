import { advanceCheckpoint, type CursorCheckpoint } from '../search/visited-pages';
import type { readAuthorUpdates } from './social';
import type { loadAuthorUpdates } from './actions';

type Selection = Parameters<typeof readAuthorUpdates>[3];
type Page = Awaited<ReturnType<typeof loadAuthorUpdates>>;
export type Issue = Exclude<Page, 'expired' | null>['items'][number];
export type Scan = {
  cursor: string;
  checkpoint?: CursorCheckpoint | undefined;
  recent: string[];
  candidate: string | undefined;
};
type Result =
  | { state: 'unavailable' | 'expired' | 'missing' }
  | { state: 'continue'; scan: Scan; place: Issue | undefined }
  | { state: 'ready'; next: Issue | undefined; place: Issue | undefined };

// The native list is already ordered, including ties. On a newest-first walk the last visible
// opening before the marker is the first one to read. Empty pages must not erase that neighbour.
export async function nextIssue(
  read: (selection: Selection) => Promise<Page>,
  threadId: string | undefined,
  scan: Scan | undefined,
): Promise<Result> {
  async function exact(id: string) {
    const result = await read({ threadId: id });
    return result && result !== 'expired' ? result.items[0] : undefined;
  }
  let cursor = scan?.cursor ?? null;
  const recent = [...(scan?.recent ?? [])];
  let checkpoint = scan?.checkpoint;
  let candidate: Issue | undefined;
  for (let page = 0; page < 3; page++) {
    if (cursor) {
      recent.push(cursor);
      checkpoint = advanceCheckpoint(checkpoint, cursor);
    }
    const result = await read({ order: threadId ? 'newest' : 'oldest', cursor });
    if (!result) return { state: 'unavailable' };
    if (result === 'expired') return { state: 'expired' };
    for (const item of result.items) {
      if (!threadId) return { state: 'ready', next: item, place: undefined };
      if (item.threadId === threadId) {
        if (!candidate && scan?.candidate) {
          candidate = await exact(scan.candidate);
          if (!candidate) return { state: 'expired' };
        }
        return { state: 'ready', next: candidate, place: item };
      }
      candidate = item;
    }
    cursor = result.next;
    if (!cursor) return threadId ? { state: 'missing' } : { state: 'ready', next: undefined, place: undefined };
    if (recent.includes(cursor) || checkpoint?.anchor === cursor) return { state: 'expired' };
    if (typeof document !== 'undefined' && (document.hidden || navigator.onLine === false))
      return {
        state: 'continue',
        place: undefined,
        scan: { cursor, checkpoint, recent: recent.slice(-8), candidate: candidate?.threadId ?? scan?.candidate },
      };
  }
  const place = threadId ? await exact(threadId) : undefined;
  if (threadId && !place) return { state: 'missing' };
  return {
    state: 'continue',
    place,
    scan: { cursor: cursor!, checkpoint, recent: recent.slice(-8), candidate: candidate?.threadId ?? scan?.candidate },
  };
}
