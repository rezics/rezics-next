import type { BindingPage } from '@rezics/library-contract';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';

type ResourcePage<T> = BindingPage<T> & { nextTeam?: boolean };
export type ResourceRead<T> = (cursor?: string, signal?: AbortSignal) => Promise<ResourcePage<T>>;

/** An in-flight IPC cannot be revoked. Check the visit again before using the result or its cursor. */
export async function readResourceWindow<T>(
  read: ResourceRead<T>,
  trail: readonly string[],
  signal: AbortSignal,
  consumed?: Set<string>,
) {
  const seen = new Set(trail);
  const deadline = AbortSignal.timeout(10_000);
  let cursor = trail.at(-1);
  for (let step = 1; ; step++) {
    signal.throwIfAborted();
    if (cursor && consumed) {
      if (consumed.has(cursor)) throw new Error('This search has moved on. Restart it to check again.');
      // One-use, randomly issued native handles. Retain only the latest 24 four-step windows.
      if (consumed.size >= 96) consumed.delete(consumed.values().next().value!);
      consumed.add(cursor);
    }
    const page = await read(cursor, signal);
    signal.throwIfAborted();
    const next = page.next;
    if (!next) return page;
    if (seen.has(next) || consumed?.has(next)) {
      if (!page.items.length) throw new Error('The search stopped because a page repeated.');
      return { ...page, next: null, incomplete: true };
    }
    if (page.items.length || page.incomplete || page.nextTeam || step >= 4 || deadline.aborted) return page;
    try {
      await nextVisibleRead(AbortSignal.any([signal, deadline]));
    } catch (error) {
      if (!signal.aborted && deadline.aborted) return page;
      throw error;
    }
    seen.add(next);
    cursor = next;
  }
}
