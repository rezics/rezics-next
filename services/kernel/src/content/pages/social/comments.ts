import type { BlogComment, PageCommandFor, PageQueryFor, PageReceipt, PageResultFor } from '@rezics/blog';
import { newId } from '../../../route/route.ts';
import { readPublicIdentityObservations } from '../../access-port.ts';
import { deny, invalid, missing, pageSize, query, requireRole, type PageRead, type PageWrite } from '../operation.ts';
import { discussion } from '../reading/index.ts';
import lockArticle from './article-lock.sql';
import insert from './comment.sql';
import visible from './comments.sql';
import { after, seek } from './cursor.ts';
import moderation from './moderation.sql';
import lockParent from './parent-lock.sql';
import remove from './remove.sql';
import visibility from './visibility.sql';

type Row = {
  comment_id: string;
  author_id: string;
  article_id: string;
  article_slug?: string | null;
  article_title?: string;
  created_at: Date;
  body: string;
  hidden: boolean;
  parent_id: string | null;
  parent_author_id: string | null;
  parent_body: string | null;
};

function moderator(ctx: PageRead) {
  return ctx.role === 'admin' || ctx.role === 'owner' || ctx.role === 'editor';
}

async function authors(ctx: PageRead, ids: string[]) {
  const names = new Map<string, string | null>();
  for (const account of await readPublicIdentityObservations(ctx.tx, ids)) {
    if (account.state !== 'active' || account.nativeState !== 'active' || account.authnFenced) continue;
    const label = account.displayName?.trim() || (account.handle ? '@' + account.handle : null);
    names.set(account.id, label ? [...label].slice(0, 256).join('') : null);
  }
  return names;
}

/** At most two current identities per comment. Never retain a copy of a profile in a reply. */
async function project(ctx: PageRead, rows: Row[]): Promise<BlogComment[]> {
  if (!rows.length) return [];
  const ids = new Set<string>();
  for (const row of rows) {
    ids.add(row.author_id);
    if (row.parent_author_id) ids.add(row.parent_author_id);
  }
  const names = await authors(ctx, [...ids]);
  const items: BlogComment[] = [];
  const canModerate = moderator(ctx);
  for (const row of rows) {
    if (!names.has(row.author_id)) continue;
    const parent =
      row.parent_id && row.parent_author_id && names.has(row.parent_author_id) && row.parent_body !== null
        ? { authorName: names.get(row.parent_author_id) ?? null, body: row.parent_body }
        : null;
    items.push({
      id: row.comment_id,
      articleId: row.article_id,
      authorId: row.author_id,
      authorName: names.get(row.author_id) ?? null,
      body: row.body,
      parentId: parent ? row.parent_id : null,
      ...(parent ? { parentPreview: parent } : {}),
      ...(row.article_title ? { articleTitle: row.article_title } : {}),
      ...(row.article_slug ? { articleSlug: row.article_slug } : {}),
      createdAt: row.created_at.toISOString(),
      state: row.hidden ? 'hidden' : 'visible',
      canRemove: canModerate || ctx.accountId === row.author_id,
      canModerate,
    });
  }
  return items;
}

export async function comments(
  ctx: PageRead,
  input: PageQueryFor<'comments' | 'moderation'>,
): Promise<PageResultFor<'comments' | 'moderation'>> {
  let canComment = false;
  if (input.op === 'moderation') {
    requireRole(ctx, 'owner', 'admin', 'editor');
  } else {
    const current = await discussion(ctx, input.articleId);
    canComment = ctx.accountId !== null && ctx.page.commentsEnabled && current.commentsEnabled;
  }

  const limit = pageSize(input.limit);
  const { before, position } = await seek(ctx, input);
  const key = { route: ctx.route, page: ctx.pageId, before, position, size: limit + 1 };
  const db = query<Row>(ctx.tx);
  // A sign-in return can name a public comment. Never reuse another viewer's list cursor.
  const start = input.op === 'comments' && !input.cursor ? (input.startAt ?? null) : null;
  const { rows } =
    input.op === 'moderation'
      ? await db(moderation, { ...key, instant: ctx.now.toISOString() })
      : await db(visible, { ...key, article: input.articleId, start_at: start });
  const items = await project(ctx, rows.slice(0, limit));
  if (start && items[0]?.id !== start) missing();
  const last = rows[limit - 1];
  const next = rows.length > limit && last ? await after(ctx, input, last.created_at, last.comment_id) : null;
  return input.op === 'moderation' ? { op: input.op, items, next } : { op: input.op, items, next, canComment };
}

export async function comment(ctx: PageWrite, input: PageCommandFor<'comment'>): Promise<PageReceipt> {
  const body = input.body.trim();
  if (!body || [...body].length > 4000 || body.includes('\0')) invalid();
  const article = { route: ctx.route, page: ctx.pageId, article: input.articleId };
  if (!(await query(ctx.tx)(lockArticle, article)).rowCount) missing();
  const current = await discussion(ctx, input.articleId);
  if (!ctx.page.commentsEnabled || !current.commentsEnabled) deny();

  if (input.parentId) {
    const {
      rows: [parent],
    } = await query<{ author_id: string }>(ctx.tx)(lockParent, {
      ...article,
      parent: input.parentId,
    });
    if (!parent || !(await authors(ctx, [parent.author_id])).has(parent.author_id)) missing();
  }
  const commentId = newId(ctx.route);
  await query(ctx.tx)(insert, {
    ...article,
    author: ctx.accountId,
    parent: input.parentId ?? null,
    comment: commentId,
    instant: ctx.now.toISOString(),
    body,
  });
  return { pageId: ctx.pageId, commentId };
}

export async function moderate(ctx: PageWrite, input: PageCommandFor<'moderate'>): Promise<PageReceipt> {
  const key = { route: ctx.route, page: ctx.pageId, article: input.articleId, comment: input.commentId };
  const db = query(ctx.tx);
  if (input.action === 'remove') {
    const privileged = moderator(ctx);
    if (!privileged) await discussion(ctx, input.articleId);
    if (!(await db(remove, { ...key, account: ctx.accountId, moderator: privileged })).rowCount) missing();
  } else {
    requireRole(ctx, 'owner', 'admin', 'editor');
    if (!(await db(visibility, { ...key, hidden: input.action === 'hide' })).rowCount) missing();
  }
  return { pageId: ctx.pageId, commentId: input.commentId };
}
