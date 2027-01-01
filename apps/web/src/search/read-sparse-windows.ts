import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import {
  RECENT_CURSOR_LIMIT,
  rememberCursor,
  seenCursor,
  advanceCheckpoint,
  type CursorHistory,
  type CursorPage,
} from './visited-pages';

type Request<T> = {
  cursor: string | null;
  signal: AbortSignal;
  read: (cursor: string | null, signal: AbortSignal) => Promise<T>;
  /** Offer another address only for an admitted window with no useful result. */
  next: (value: T) => string | null | undefined;
  current?: () => boolean;
  /** A collapsed branch keeps the requested page and stops before another read. */
  follow?: () => boolean;
  prior?: readonly (string | null | undefined)[];
  history?: CursorHistory | undefined;
  limit?: number;
  /** Some native directories use null alone to mark the end. */
  allowEmptyCursor?: boolean;
};

type Result<T> = {
  value: T;
  cursor: string | null;
  reads: number;
  reason: 'ready' | 'limit' | 'cycle';
  history: CursorHistory | undefined;
};

/**
 * One user-requested read and its empty continuations share a bounded turn.
 * Give Back only the previous visible positions. Commit the returned address,
 * including for a typed failure or limit. Discard a cyclic continuation.
 * Forward-only callers can carry history across turns in the same scope.
 */
export async function readSparseWindows<T>(request: Request<T>): Promise<Result<T>> {
  const { read, next, signal, current, prior, limit = 4 } = request;
  if (!Number.isInteger(limit) || limit < 1 || limit > RECENT_CURSOR_LIMIT)
    throw new RangeError('Invalid window read limit');
  let { cursor, history } = request;
  function check() {
    signal.throwIfAborted();
    if (current && !current()) throw new DOMException('Read retired', 'AbortError');
  }

  for (let reads = 1; ; reads++) {
    check();
    const value = await read(cursor, signal);
    check();
    if (cursor !== null) history = rememberCursor(history, cursor);
    const offered = next(value);
    if (offered == null || (!request.allowEmptyCursor && offered === ''))
      return { value, cursor, reads, reason: 'ready', history };
    if (seenCursor(history, offered) || prior?.includes(offered))
      return { value, cursor, reads, reason: 'cycle', history };
    if (reads === limit || request.follow?.() === false) return { value, cursor, reads, reason: 'limit', history };
    await nextVisibleRead(signal);
    if (request.follow?.() === false) {
      check();
      return { value, cursor, reads, reason: 'limit', history };
    }
    cursor = offered;
  }
}

/** A skipped address replaces the requested page, keeping its previous visible group. */
export function resolvedCursorPages(pages: CursorPage[], cursor: string | null | undefined): CursorPage[] {
  const requested = pages.at(-1);
  if (!cursor || requested?.cursor === cursor) return pages;
  const page = requested?.cursor ? requested.page : 1;
  return [
    ...pages.slice(0, -1),
    { cursor, ...(page === undefined ? {} : { page }), checkpoint: advanceCheckpoint(requested?.checkpoint, cursor) },
  ];
}
