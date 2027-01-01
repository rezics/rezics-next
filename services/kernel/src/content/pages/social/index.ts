import type { PageCommandFor, PageQueryFor, PageReceipt, PageResultFor } from '@rezics/blog';
import { pageFollowCounts, pageRelationship } from '../../../library/follows.ts';
import { deny, query, requireRole, type PageRead, type PageWrite } from '../operation.ts';
import analytics from './analytics.sql';
import { comment, comments, moderate } from './comments.ts';

export { following } from './following.ts';

type Read = 'comments' | 'moderation' | 'relationship' | 'analytics';

function total(value: string) {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Invalid Page engagement total');
  return count;
}

export async function read(ctx: PageRead, input: PageQueryFor<Read>): Promise<PageResultFor<Read>> {
  if (input.op === 'analytics') {
    requireRole(ctx, 'owner', 'admin', 'analyst');
    const {
      rows: [row],
    } = await query<{ comments: string }>(ctx.tx)(analytics, { route: ctx.route, page: ctx.pageId });
    const counts = await pageFollowCounts(ctx.tx, ctx.pageId);
    if (!row || !counts) throw new Error('Missing Page engagement totals');
    return {
      op: input.op,
      followers: total(counts.followers),
      subscribers: total(counts.subscribers),
      comments: total(row.comments),
    };
  }
  if (input.op === 'relationship') {
    if (!ctx.accountId || ctx.actor.kind !== 'account' || !ctx.actor.scopes.includes('follow:read')) deny();
    const edge = await pageRelationship(ctx.tx, ctx.accountId, ctx.pageId);
    return { op: input.op, following: !!edge, subscribed: edge?.subscribed ?? false };
  }
  return comments(ctx, input);
}

export async function change(ctx: PageWrite, input: PageCommandFor<'comment' | 'moderate'>): Promise<PageReceipt> {
  return input.op === 'comment' ? comment(ctx, input) : moderate(ctx, input);
}
