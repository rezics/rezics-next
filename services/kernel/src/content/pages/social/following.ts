import type { FollowedPage, PageQueryFor, PageResultFor } from '@rezics/blog';
import { followedPages } from '../../../library/follows.ts';
import { deny, pageSize, visiblePages, type PageRead, type PageSession } from '../operation.ts';
import { latestBatch } from '../reading/index.ts';
import { after, seek } from './cursor.ts';

/** Following saves a Page. A subscription also prioritizes it and includes an article preview. */
export async function following(
  ctx: PageSession,
  input: PageQueryFor<'following'>,
): Promise<PageResultFor<'following'>> {
  const account = ctx.accountId ?? deny();
  if (ctx.actor.kind !== 'account' || !ctx.actor.scopes.includes('follow:list')) deny();
  // Each source loads its current settings and classification. An unavailable Page contributes only the saved ID.
  const limit = Math.min(pageSize(input.limit), 10);
  const rows = await followedPages(ctx.tx, account, await seek(ctx, input), limit + 1);
  const candidates = rows.slice(0, limit);
  const pages = await visiblePages(
    ctx,
    candidates.map((row) => row.pageId),
  );
  for (const [id, source] of pages) {
    if (source.page.visibility === 'private') pages.delete(id);
  }
  const subscriptions: PageRead[] = [];
  for (const row of candidates) {
    const source = pages.get(row.pageId);
    if (source && row.subscribed) subscriptions.push(source);
  }
  const previews = await latestBatch(subscriptions);
  const items: FollowedPage[] = [];
  for (const row of candidates) {
    const source = pages.get(row.pageId);
    if (!source) {
      items.push({ id: row.pageId, unavailable: true });
      continue;
    }
    const { classification, theme, versionId, ...card } = source.page;
    items.push({ ...card, subscribed: row.subscribed, latest: previews.get(row.pageId) ?? null });
  }
  const last = candidates.at(-1);
  let next: string | null = null;
  if (rows.length > limit && last) {
    if (!last.updatedAt) throw new Error('Missing Page follow continuation timestamp');
    next = await after(ctx, input, last.updatedAt, last.pageId, last.subscribed);
  }
  return { op: input.op, items, next };
}
