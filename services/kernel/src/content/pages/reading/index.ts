import { createHash } from 'node:crypto';
import type { PageQueryFor, PageResultFor, PublishedArticle } from '@rezics/blog';
import { visibleSet, type Sources } from '../../benchmark-shared/disclosure.ts';
import { readCanonicalBody } from '../../document.ts';
import { missing, query, type PageRead } from '../operation.ts';
import discussionQuery from './discussion.sql';
import entryQuery from './entry.sql';
import { selection, summary, type Release } from './selection.ts';
import transitionQuery from './transition.sql';
import { entries } from './window.ts';

export { latestBatch } from './window.ts';

type Detail = Release & { canonical_bytes: Buffer; body_sha256: Buffer; licence: string; subject_ids: string[] };

async function entry(ctx: PageRead, input: PageQueryFor<'entry'>): Promise<PublishedArticle> {
  const { rows } = await query<Detail>(ctx.tx)(entryQuery, {
    ...selection(ctx),
    slug: input.slug,
    direct: input.export !== 'yes',
  });
  const row = rows[0];
  if (!row) missing();
  const body = readCanonicalBody(row.canonical_bytes, row.body_sha256.toString('hex'));
  if (!body) missing();
  return { ...summary(ctx, row), body, licence: row.licence, subjectIds: row.subject_ids };
}

export async function discussion(ctx: PageRead, articleId: string): Promise<{ commentsEnabled: boolean }> {
  const { rows } = await query<{ comments_enabled: boolean }>(ctx.tx)(discussionQuery, {
    ...selection(ctx),
    article_id: articleId,
  });
  if (!rows[0]) missing();
  return { commentsEnabled: rows[0].comments_enabled };
}

async function stamp(ctx: PageRead) {
  const { rows } = await query<{ starts_at: Date; article_id: string }>(ctx.tx)(transitionQuery, selection(ctx));
  const transition = rows[0];
  // Keep the unlisted article identity out of the public export token.
  return createHash('sha256')
    .update(
      JSON.stringify([ctx.page.versionId, ctx.publicationVersionId, transition?.starts_at, transition?.article_id]),
    )
    .digest('hex');
}

export async function read(
  ctx: PageRead,
  input: PageQueryFor<'entry' | 'entries'>,
): Promise<PageResultFor<'entry' | 'entries'>> {
  const { page } = ctx;
  if (input.export === 'yes' && (page.visibility !== 'public' || !page.blogEnabled)) missing();
  if (input.op === 'entry') {
    const article = await entry(ctx, input);
    return { op: input.op, page, article, stamp: await stamp(ctx) };
  }
  const result = await entries(ctx, input);
  return { op: input.op, page, ...result, stamp: await stamp(ctx) };
}

/** Run outside the Page checkout. A public article never grants Access to a linked Subject. */
export async function disclose(
  deps: Sources,
  result: PageResultFor<'entry'>,
  deadline: number,
): Promise<PageResultFor<'entry'>> {
  const { article } = result;
  if (!article.subjectIds.length) return result;
  const allowed = await visibleSet(deps, article.subjectIds, deadline);
  return { ...result, article: { ...article, subjectIds: article.subjectIds.filter((id) => allowed.has(id)) } };
}
