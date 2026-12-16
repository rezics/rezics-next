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
  /** Each column continues downwards while a later sibling still needs that rail. */
  rails: boolean[];
  hidden: boolean;
  hasChildren: boolean;
};

export function conversationTree(
  model: ConversationPageModel,
  opening: ConversationRow | undefined,
  posts: ReadonlyMap<string, ThreadPost> | undefined,
  order: PageOrder,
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
    scores.set(row.index, (votes?.upvote ?? 0) - (votes?.downvote ?? 0));
    dates.set(row.index, post && 'createdAt' in post ? (post.createdAt ?? null) : null);
  }

  // Sort siblings only. Keep the producer's row keys, positions and bounded collapse sets.
  const result: Branch[] = [];
  const pending: Branch[] = [];
  function enqueue(parent: number | undefined, rails: boolean[] | null) {
    const group = children.get(parent);
    if (!group) return false;
    group.sort((a, b) =>
      order === 'best'
        ? scores.get(b.index)! - scores.get(a.index)!
        : compareDates(dates.get(a.index)!, dates.get(b.index)!, order),
    );
    let later = false;
    for (let i = group.length - 1; i >= 0; i--) {
      const row = group[i]!;
      const hidden = conversationRowHidden(row, collapsed);
      pending.push({ row, hidden, rails: rails ? [...rails, later] : [], hasChildren: false });
      if (!hidden) later = true;
    }
    return later;
  }
  if (opening) result.push({ row: opening, rails: [], hidden: false, hasChildren: false });
  enqueue(undefined, null);
  while (pending.length) {
    const branch = pending.pop()!;
    result.push(branch);
    // A continuation beyond the visual bound starts a fresh column group. Never connect to a hidden parent.
    const restart = branch.hidden || branch.rails.length === conversationDepth;
    branch.hasChildren = enqueue(branch.row.index, restart ? null : branch.rails) && !restart;
  }
  return result;
}
