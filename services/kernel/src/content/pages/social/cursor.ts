import type { PageQueryFor } from '@rezics/blog';
import { routeOf } from '../../../route/route.ts';
import { invalidCursor, nextCursor, readCursor, type PageSession } from '../operation.ts';

type Range = PageQueryFor<'comments' | 'moderation' | 'following'>;

export async function seek(ctx: PageSession, input: Range) {
  const key = await readCursor(ctx, input, input.op);
  if (key === null) return { before: null, position: null, priority: true };
  const [before, position, priority] = key.split('|');
  if (!before || !Number.isFinite(Date.parse(before)) || !position || routeOf(position) === null) invalidCursor();
  if (input.op === 'following' && priority !== '1' && priority !== '0') invalidCursor();
  return { before, position, priority: priority === '1' };
}

export function after(ctx: PageSession, input: Range, at: Date | string, id: string, priority?: boolean) {
  const suffix = priority === undefined ? '' : priority ? '|1' : '|0';
  return nextCursor(ctx, input, input.op, (typeof at === 'string' ? at : at.toISOString()) + '|' + id + suffix);
}
