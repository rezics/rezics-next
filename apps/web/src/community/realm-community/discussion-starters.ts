import type { KernelClient } from '@rezics/client';
import { readPageAuthors, type PageAuthors } from '../../identity/read';
import { readWithin } from '../../kernel/read-deadline';
import type { ManagedPage } from './classification-labels';
import { classificationTypeLabels } from './linked-subject-type-labels';

export type DiscussionStarters = { authors: PageAuthors; now: string };

/** Only disclosed rows reach this optional lookup, with the same visitor as the directory read. */
async function discussionStarters(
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

/** Share display reads across all rows, fields and choices on this visit. */
export async function displayClassifications<Page extends ManagedPage>(
  client: KernelClient,
  page: Page,
  locale: string,
  signal: AbortSignal,
  openingId?: string,
) {
  const editing = 'thread' in page && page.thread?.canClassify && page.coverage === 'current';
  const [starters, typeLabels] = await Promise.all([
    discussionStarters(client, page.discussions, signal),
    classificationTypeLabels(page, locale, signal, editing ? 'editor' : 'compact', openingId),
  ]);
  return { kind: 'ready' as const, page: { ...page, typeLabels }, ...starters };
}
