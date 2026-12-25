import { compareDates, type PageOrder } from '../features/feed/page-sort';
import {
  conversationDepth,
  conversationRowHidden,
  type ConversationPageModel,
  type ConversationRow,
} from './conversation-page-model';
import type { ThreadPost } from './thread-page';

type Branch = {
  row: ConversationRow;
  depth: number;
  hidden: boolean;
};

export function conversationTree(
  model: ConversationPageModel,
  opening: ConversationRow | undefined,
  posts: ReadonlyMap<string, ThreadPost> | undefined,
  order: PageOrder | null,
  collapsed: ReadonlySet<number>,
) {
  const children = new Map<number | undefined, ConversationRow[]>();
  const scores = new Map<number, number>();
  const dates = new Map<number, string | null>();
  for (const row of model.rows) {
    if (row === opening) continue;
    const parent = row.ancestors[0];
    const key = parent === opening?.index ? undefined : parent;
    const group = children.get(key);
    if (group) group.push(row);
    else children.set(key, [row]);
    const post = row.readable ? posts?.get(row.id) : undefined;
    const votes = post && 'reactions' in post ? post.reactions : undefined;
    const counts = votes && typeof votes === 'object' ? votes : {};
    const up = 'upvote' in counts && typeof counts.upvote === 'number' ? counts.upvote : 0;
    const down = 'downvote' in counts && typeof counts.downvote === 'number' ? counts.downvote : 0;
    scores.set(row.index, up - down);
    dates.set(row.index, post && 'createdAt' in post ? (post.createdAt ?? null) : null);
  }

  // Sort siblings only. Keep the producer's row keys, positions and bounded collapse sets.
  const result: Branch[] = [];
  const pending: Branch[] = [];
  function enqueue(parent: number | undefined, depth: number) {
    const group = children.get(parent);
    if (!group) return;
    if (order)
      group.sort((a, b) =>
        order === 'best'
          ? scores.get(b.index)! - scores.get(a.index)!
          : compareDates(dates.get(a.index)!, dates.get(b.index)!, order),
      );
    for (let i = group.length - 1; i >= 0; i--) {
      const row = group[i]!;
      pending.push({ row, depth, hidden: conversationRowHidden(row, collapsed) });
    }
  }
  if (opening) result.push({ row: opening, depth: 0, hidden: false });
  enqueue(undefined, 0);
  while (pending.length) {
    const branch = pending.pop()!;
    result.push(branch);
    // A visible continuation below the eight-link collapse bound starts a new visual group.
    const restart = branch.hidden || branch.depth === conversationDepth;
    enqueue(branch.row.index, restart ? 0 : branch.depth + 1);
  }
  return result;
}
