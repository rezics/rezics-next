import type { KernelClient } from '@rezics/client';
import { readPageAuthors, type PageAuthors } from '../../identity/read';
import { readWithin } from '../../kernel/read-deadline';

export type DiscussionStarters = { authors: PageAuthors; now: string };

/** Only disclosed rows reach this optional lookup, with the same visitor as the directory read. */
export async function discussionStarters(
  client: KernelClient,
  discussions: readonly { authorId: string }[],
  signal: AbortSignal,
): Promise<DiscussionStarters> {
  const ids = discussions.map((row) => row.authorId);
  let authors: PageAuthors = {};
  if (ids.length) {
    try {
      authors = await readWithin((active) => readPageAuthors(client, ids, active), signal, 500);
    } catch {
      signal.throwIfAborted();
      authors = null;
    }
  }
  signal.throwIfAborted();
  return { authors, now: new Date().toISOString() };
}
