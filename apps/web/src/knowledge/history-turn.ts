import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readWithin } from '../kernel/read-deadline';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor } from '../search/visited-pages';
import type { KnowledgeHistoryNavigation } from './history-navigation';

type Options<T> = {
  request: KnowledgeHistoryNavigation;
  signal: AbortSignal;
  current: () => boolean;
  read: (cursor: string | null, signal: AbortSignal) => Promise<T>;
  describe: (result: T) => 'stale' | 'stop' | { empty: boolean; next: string | null };
  unavailable: T;
};

/** One history disclosure. Renew an expired position once, charged to the same four-read allowance. */
export async function readHistoryWindow<T>({ request, signal, current, read, describe, unavailable }: Options<T>) {
  const group = (cursor: string | null, limit: number, trail: KnowledgeHistoryNavigation['trail']) =>
    readSparseWindows<T>({
      cursor,
      limit,
      current,
      signal,
      prior: trail.prior,
      follow: () => !request.backward,
      async read(address, active) {
        try {
          return await readWithin((guard) => read(address, guard), active, 15_000);
        } catch (error) {
          if (isPlatformClosedError(error)) throw error;
          return unavailable;
        }
      },
      next(value) {
        const page = describe(value);
        return typeof page === 'object' && page.empty ? page.next : null;
      },
    });
  try {
    const limit = 4;
    let trail = request.trail;
    let result = await group(request.cursor, limit, trail);
    // Check the failed position. Even a head request may have followed several empty windows.
    if (signal.aborted || !current()) return;
    if (describe(result.value) === 'stale' && result.cursor !== null && result.reads < limit) {
      await nextVisibleRead(signal);
      trail = { page: 1, prior: [] };
      result = await group(null, limit - result.reads, trail);
    }
    if (signal.aborted || !current()) return;
    const page = describe(result.value);
    const cycle =
      result.reason === 'cycle' ||
      (typeof page === 'object' &&
        page.next !== null &&
        (seenCursor(result.history, page.next) || trail.prior.includes(page.next)));
    return {
      value: cycle && typeof page === 'object' && page.empty ? unavailable : result.value,
      request: { ...request, cursor: result.cursor, trail },
      cycle,
    };
  } catch (error) {
    if (!signal.aborted && current()) throw error;
  }
}
